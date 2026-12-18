// Commute scoring — shared constants and the metric math.
// Ported from the Commute scorecard's compute.py so the numbers match it.
// Fixed in code on purpose (no settings UI).

export const ANCHORS = {
  pga: { key: "pga", short: "PGA", name: "PGA TOUR Superstore", address: "1005 Holcomb Woods Pkwy, Roswell, GA 30076", lat: 34.0206578, lng: -84.3149748, days: ["Mon", "Tue", "Thu"] },
  fs: { key: "fs", short: "FS", name: "Four Seasons Atlanta", address: "75 14th St NE, Atlanta, GA 30309", lat: 33.7861871, lng: -84.385264, days: ["Tue", "Wed", "Thu"] },
};
export const ANCHOR_KEYS = ["pga", "fs"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu"];
export const AM = ["07:30", "07:45", "08:00", "08:15", "08:30"]; // home -> anchor
export const PM = ["16:00", "16:15", "16:30", "16:45", "17:00"]; // anchor -> home
export const MODELS = ["BEST_GUESS", "PESSIMISTIC"];
export const ROUTE_COLORS = { pga: { am: "#8fd3ff", pm: "#1d4ed8" }, fs: { am: "#ff5c8a", pm: "#9f1239" } };
export const CALLS_PER_HOME = ANCHOR_KEYS.reduce((n, k) => n + ANCHORS[k].days.length, 0) * (AM.length + PM.length) * MODELS.length; // 120

// One batch = one anchor on one commute day = 20 calls. The browser sends the
// six batches one after another so no single server call runs past Vercel's limit.
export function batchesFor() {
  const out = [];
  ANCHOR_KEYS.forEach((k) => ANCHORS[k].days.forEach((day) => out.push({ anchor: k, day })));
  return out;
}

const r1 = (x) => Math.round(x * 10) / 10;
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

// results: [{anchor, day, leg:"in"|"out", hm, model, min, free, mi, via, poly}] — all 120.
// Returns the score object the UI reads (same shape as the scorecard's).
export function computeScore(results) {
  if (!Array.isArray(results) || results.length !== CALLS_PER_HOME) throw new Error(`Expected ${CALLS_PER_HOME} route results, got ${results?.length ?? 0}`);
  const out = {};
  for (const k of ANCHOR_KEYS) {
    const a = ANCHORS[k];
    const rows = results.filter((r) => r.anchor === k);
    const days = {};
    for (const day of a.days) {
      days[day] = {};
      for (const [leg, slots] of [["in", AM], ["out", PM]]) {
        const typ = {}, pess = {};
        for (const hm of slots) {
          const t = rows.find((r) => r.day === day && r.leg === leg && r.hm === hm && r.model === "BEST_GUESS");
          const p = rows.find((r) => r.day === day && r.leg === leg && r.hm === hm && r.model === "PESSIMISTIC");
          if (!t || !p) throw new Error(`Missing ${k} ${day} ${leg} ${hm}`);
          typ[hm] = r1(t.min); pess[hm] = r1(p.min);
        }
        days[day][leg] = { avg: r1(mean(Object.values(typ))), slots: typ, pess, peak: r1(Math.max(...Object.values(pess))) };
      }
    }
    const routes = {};
    for (const leg of ["in", "out"]) {
      const typ = rows.filter((r) => r.leg === leg && r.model === "BEST_GUESS");
      const counts = new Map();
      typ.forEach((r) => counts.set(r.via || "", (counts.get(r.via || "") || 0) + 1));
      const ranked = [...counts.entries()].sort((x, y) => y[1] - x[1]);
      const top = ranked[0][0];
      const rep = typ.find((r) => (r.via || "") === top);
      routes[leg] = { via: top, share: r1(ranked[0][1] / typ.length), alts: ranked.slice(1).map(([v]) => v).filter(Boolean), mi: r1(rep.mi), free: r1(rep.free), poly: rep.poly };
    }
    const avg_in = mean(a.days.map((d) => days[d].in.avg));
    const avg_out = mean(a.days.map((d) => days[d].out.avg));
    const wi = a.days.reduce((b, d) => (days[d].in.peak > days[b].in.peak ? d : b), a.days[0]);
    const wo = a.days.reduce((b, d) => (days[d].out.peak > days[b].out.peak ? d : b), a.days[0]);
    out[k] = {
      days, routes, avg_in: r1(avg_in), avg_out: r1(avg_out), avg_rt: r1(avg_in + avg_out),
      week: r1(a.days.reduce((s, d) => s + days[d].in.avg + days[d].out.avg, 0)),
      worst_in: { min: days[wi].in.peak, day: wi }, worst_out: { min: days[wo].out.peak, day: wo },
      worst_rt: r1(days[wi].in.peak + days[wo].out.peak),
    };
  }
  out.week_total = r1(out.pga.week + out.fs.week);
  out.worst_total = r1(out.pga.worst_rt + out.fs.worst_rt);
  return out;
}

// Household minutes by weekday: Mon = PGA, Tue = both, Wed = FS, Thu = both.
export function household(s) {
  const rt = (k, d) => (s[k].days[d] ? s[k].days[d].in.avg + s[k].days[d].out.avg : 0);
  return WEEKDAYS.map((d) => ({ d, pga: rt("pga", d), fs: rt("fs", d) }));
}

// Metrics used for stoplight tiers and sorting.
export const METRICS = {
  week: { label: "Weekly total", short: "Weekly", get: (s) => s.week_total },
  worst: { label: "Worst-case days", short: "Worst", get: (s) => s.worst_total },
  pga: { label: "PGA avg round trip", short: "PGA RT", get: (s) => s.pga.avg_rt },
  fs: { label: "FS avg round trip", short: "FS RT", get: (s) => s.fs.avg_rt },
  pgaw: { label: "PGA worst day", short: "PGA worst", get: (s) => s.pga.worst_rt },
  fsw: { label: "FS worst day", short: "FS worst", get: (s) => s.fs.worst_rt },
};

// Thirds across every scored home in HOMEBASE: "g" best, "a" middle, "r" worst.
export function makeTiers(scores) {
  const t = {};
  for (const k of Object.keys(METRICS)) {
    const vals = scores.map((s) => METRICS[k].get(s)).sort((a, b) => a - b);
    t[k] = (x) => {
      if (vals.length < 2) return "a";
      const r = vals.indexOf(x) / (vals.length - 1);
      return r < 1 / 3 ? "g" : r < 2 / 3 ? "a" : "r";
    };
  }
  return t;
}

export function fmtMin(m) {
  if (m == null || !isFinite(m)) return "—";
  m = Math.round(m);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m} min`;
}

// Google encoded polyline -> [{lat, lng}]
export function decodePolyline(str) {
  let i = 0, lat = 0, lng = 0;
  const out = [];
  while (i < (str || "").length) {
    for (const which of [0, 1]) {
      let r = 0, s = 0, b;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32);
      const d = r & 1 ? ~(r >> 1) : r >> 1;
      if (which) lng += d; else lat += d;
    }
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

export function feetBetween(lat1, lng1, lat2, lng2) {
  const R = 20902231; // earth radius, feet
  const toR = (x) => (x * Math.PI) / 180;
  const dLat = toR(lat2 - lat1), dLng = toR(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Listing ZIP from an address like "253 Lamplighter Ln SE, Marietta, GA 30067".
export function zipFromAddress(address) {
  const m = String(address || "").match(/\b(\d{5})(?:-\d{4})?\s*$/) || String(address || "").match(/\bGA\s+(\d{5})\b/i);
  return m ? m[1] : null;
}

// Reference values from the earlier commute tool, for the one-time check.
// week_total | PGA avg RT | FS avg RT | PGA worst | FS worst
export const REFERENCE = [
  ["1033 Spalding Club Ct", 290, 27, 70, 43, 112],
  ["26 Ridgemere Trce", 302, 42, 58, 62, 84],
  ["455 Legends Pl", 313, 64, 41, 102, 68],
  ["7127 Riverside Dr", 316, 38, 68, 61, 103],
  ["7170 Riverside Dr", 316, 37, 68, 60, 104],
  ["85 Bonnie Ln", 319, 44, 62, 70, 91],
  ["7140 Duncourtney Dr", 322, 36, 72, 59, 107],
  ["172 N Mill Rd", 330, 44, 66, 69, 100],
  ["3475 Sheridan Chase SE", 360, 58, 62, 85, 108],
  ["253 Lamplighter Ln SE", 364, 59, 62, 86, 105],
  ["3774 Cherokee Pl SE", 365, 57, 64, 84, 109],
  ["1200 Mitsy Forest Dr NE", 368, 51, 71, 88, 127],
  ["712 Bayliss Dr", 372, 45, 79, 62, 126],
  ["480 Surrey Pl", 372, 58, 66, 94, 111],
  ["663 Foxcroft Cir SE", 374, 69, 55, 110, 96],
  ["392 Greenfield Ct", 382, 60, 68, 95, 114],
  ["293 Grand Manor Dr", 383, 66, 62, 98, 108],
  ["2457 Cedar Wood Ct", 383, 64, 63, 101, 109],
  ["2661 Sheila Ln", 388, 60, 70, 100, 123],
  ["2290 Old Orchard Dr", 405, 70, 65, 113, 110],
  ["1093 Soaring Way", 423, 72, 69, 117, 118],
];
