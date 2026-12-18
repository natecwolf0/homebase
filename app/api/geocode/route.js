// Server-side geocoding (Google Geocoding API). The key stays on the server.
// POST { address } -> { autoAccept, reasons[], lat, lng, locationType, matchedAddress, ... }
// Auto-accept only when: exactly one result, ROOFTOP, no partial_match,
// and the returned ZIP matches the listing ZIP.
import { zipFromAddress } from "../../../lib/commute";

export const runtime = "nodejs";
export const maxDuration = 30;

const URL_BASE = process.env.GOOGLE_GEOCODE_URL || "https://maps.googleapis.com/maps/api/geocode/json";

export async function POST(req) {
  const key = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!key) return Response.json({ error: "GOOGLE_MAPS_SERVER_KEY is not set on the server." }, { status: 500 });
  let body;
  try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400 }); }
  const address = String(body?.address || "").trim().slice(0, 300);
  if (!address) return Response.json({ error: "No address." }, { status: 400 });

  const q = new URLSearchParams({ address, components: "country:US|administrative_area:GA", key });
  let d;
  try {
    const r = await fetch(`${URL_BASE}?${q}`);
    d = await r.json();
  } catch (e) {
    return Response.json({ error: "Couldn't reach Google." }, { status: 502 });
  }
  if (d.status === "ZERO_RESULTS") return Response.json({ autoAccept: false, reasons: ["Google found no match"], resultCount: 0 });
  if (d.status !== "OK") return Response.json({ error: `Google: ${d.status}${d.error_message ? " — " + d.error_message : ""}` }, { status: 502 });

  const results = d.results || [];
  const top = results[0];
  const zipComp = (top.address_components || []).find((c) => (c.types || []).includes("postal_code"));
  const gotZip = zipComp ? zipComp.short_name : null;
  const wantZip = zipFromAddress(address);
  const reasons = [];
  if (results.length !== 1) reasons.push(`${results.length} possible matches`);
  if (top.geometry?.location_type !== "ROOFTOP") reasons.push(`location type ${top.geometry?.location_type || "unknown"} (not ROOFTOP)`);
  if (top.partial_match) reasons.push("partial match");
  if (!wantZip) reasons.push("listing has no ZIP to check");
  else if (gotZip !== wantZip) reasons.push(`ZIP ${gotZip || "?"} doesn't match listing ZIP ${wantZip}`);

  return Response.json({
    autoAccept: reasons.length === 0, reasons,
    lat: top.geometry.location.lat, lng: top.geometry.location.lng,
    locationType: top.geometry?.location_type || null, matchedAddress: top.formatted_address,
    partialMatch: !!top.partial_match, resultCount: results.length, zip: gotZip, listingZip: wantZip,
  });
}
