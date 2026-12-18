// Commute routing (Google Routes API computeRoutes). The key stays on the server.
// POST { lat, lng, anchor: "pga"|"fs", day: "Mon".."Thu" }
// Runs one anchor-day: 5 morning + 5 evening departures x BEST_GUESS & PESSIMISTIC
// = 20 calls, 8 at a time, each retried up to 3 times. All-or-nothing: if any call
// still fails, the batch errors and the browser saves nothing for that home.
import { ANCHORS, AM, PM, MODELS } from "../../../lib/commute";
import { chooseWeek, departureIso } from "../../../lib/commuteTime";

export const runtime = "nodejs";
export const maxDuration = 60;

const ROUTES_URL = process.env.GOOGLE_ROUTES_URL || "https://routes.googleapis.com/directions/v2:computeRoutes";
const FIELD_MASK = "routes.duration,routes.staticDuration,routes.distanceMeters,routes.description,routes.polyline.encodedPolyline";
const secs = (s) => Number(String(s || "").replace(/s$/, ""));

async function computeRoute(key, origin, dest, departureTime, trafficModel) {
  const body = {
    origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
    destination: { location: { latLng: { latitude: dest.lat, longitude: dest.lng } } },
    travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE_OPTIMAL", trafficModel, departureTime,
    routeModifiers: { avoidTolls: true },
  };
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(ROUTES_URL, { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELD_MASK }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error?.message || `HTTP ${r.status}`);
      const rt = d.routes && d.routes[0];
      if (!rt) throw new Error("no route returned");
      return { min: secs(rt.duration) / 60, free: secs(rt.staticDuration) / 60, mi: rt.distanceMeters / 1609.34, via: rt.description || "", poly: rt.polyline?.encodedPolyline || "" };
    } catch (e) {
      lastErr = e;
      await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function pool(jobs, n, fn) {
  const out = new Array(jobs.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => {
    while (i < jobs.length) { const j = i++; out[j] = await fn(jobs[j]); }
  }));
  return out;
}

export async function POST(req) {
  const key = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!key) return Response.json({ error: "GOOGLE_MAPS_SERVER_KEY is not set on the server." }, { status: 500 });
  let b;
  try { b = await req.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400 }); }
  const lat = Number(b?.lat), lng = Number(b?.lng), anchor = ANCHORS[b?.anchor], day = b?.day;
  // Georgia-ish bounds: the site is public, so don't let it route arbitrary places.
  if (!(lat > 30 && lat < 35.5 && lng > -86 && lng < -80.5)) return Response.json({ error: "Coordinates are outside Georgia." }, { status: 400 });
  if (!anchor || !anchor.days.includes(day)) return Response.json({ error: "Not a commute day for that anchor." }, { status: 400 });

  const week = chooseWeek();
  const home = { lat, lng };
  const jobs = [];
  for (const [leg, slots] of [["in", AM], ["out", PM]])
    for (const hm of slots) for (const model of MODELS) jobs.push({ leg, hm, model });
  try {
    const results = await pool(jobs, 8, async (j) => {
      const r = j.leg === "in"
        ? await computeRoute(key, home, anchor, departureIso(week, day, j.hm), j.model)
        : await computeRoute(key, anchor, home, departureIso(week, day, j.hm), j.model);
      return { anchor: anchor.key, day, leg: j.leg, hm: j.hm, model: j.model, ...r };
    });
    return Response.json({ week, results });
  } catch (e) {
    return Response.json({ error: `Routes API: ${e.message || e}` }, { status: 502 });
  }
}
