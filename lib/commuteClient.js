// Browser side of geocoding + commute scoring. Talks only to HOMEBASE's own
// /api/geocode and /api/commute routes; the Google server key never reaches here.
import { batchesFor, computeScore, CALLS_PER_HOME } from "./commute";

export async function geocodeAddress(address) {
  const r = await fetch("/api/geocode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `Geocode failed (${r.status})`);
  return d;
}

// Scores one home: six anchor-day batches (20 calls each), sent one after another.
// All-or-nothing — throws if any batch fails, so a partial score is never saved.
export async function scoreHome(lat, lng, onProgress) {
  const all = [];
  let week = null;
  const batches = batchesFor();
  for (let i = 0; i < batches.length; i++) {
    const b = batches[i];
    let d, lastErr;
    for (let attempt = 0; attempt < 2; attempt++) { // the server already retries each call 3x; one more pass for a dropped request
      try {
        const r = await fetch("/api/commute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat, lng, anchor: b.anchor, day: b.day }) });
        d = await r.json().catch(() => ({}));
        if (!r.ok || d.error) throw new Error(d.error || `Commute scoring failed (${r.status})`);
        lastErr = null; break;
      } catch (e) { lastErr = e; }
    }
    if (lastErr) throw lastErr;
    week = d.week;
    all.push(...d.results);
    onProgress && onProgress({ done: all.length, total: CALLS_PER_HOME });
  }
  const score = computeScore(all);
  // keep the raw per-slot results (minus duplicate polylines) for later detail views
  const r1 = (x) => Math.round(x * 10) / 10;
  const raw = all.map(({ poly, min, free, mi, ...rest }) => ({ ...rest, min: r1(min), free: r1(free), mi: r1(mi) }));
  return { lat, lng, week, score, raw, scoredAt: new Date().toISOString() };
}

// Parse "33.943734, -84.392080" (Google right-click) or {"lat":..,"lng":..}.
export function parseCoords(text) {
  const t = String(text || "").trim();
  try { const j = JSON.parse(t); if (j && isFinite(+j.lat) && isFinite(+j.lng)) return { lat: +j.lat, lng: +j.lng }; } catch {}
  const m = t.match(/(-?\d{1,3}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)/);
  return m ? { lat: +m[1], lng: +m[2] } : null;
}

export const validGA = (lat, lng) => isFinite(lat) && isFinite(lng) && lat > 30 && lat < 35.5 && lng > -86 && lng < -80.5;
