"use client";
// Commute features for HOMEBASE: the Commute tab, the header-card line, the
// Compare rows + map, the per-property Location card (coordinates), and the
// one-time Commute setup panel. Data lives in its own storage record ("commute").
import React, { createContext, useContext, useMemo, useState } from "react";
import { C, TIER } from "../lib/theme";
import { ANCHORS, ANCHOR_KEYS, ROUTE_COLORS, METRICS, AM, PM, CALLS_PER_HOME, REFERENCE, makeTiers, household, fmtMin, feetBetween } from "../lib/commute";
import { parseCoords, validGA } from "../lib/commuteClient";
import CommuteMap from "./CommuteMap";

export const CommuteCtx = createContext(null);
export const useCommute = () => useContext(CommuteCtx);

// ---------- helpers ----------
export function propCoords(p) {
  const ca = p?.compAnalysis || {};
  const lat = parseFloat(ca.lat), lng = parseFloat(ca.lng);
  if (p?.coord?.status === "check" || !validGA(lat, lng)) return null;
  return { lat, lng };
}
// A saved score counts only if it was made for the property's current coordinates.
export function currentScore(p, commute) {
  const e = commute?.homes?.[p?.id];
  const c = propCoords(p);
  if (!e || !e.score || !c) return null;
  return Math.abs(e.lat - c.lat) < 1e-6 && Math.abs(e.lng - c.lng) < 1e-6 ? e : null;
}
const short = (p) => String(p?.address || "Untitled").split(",")[0];
const streetKey = (a) => String(a || "").split(",")[0].toLowerCase().replace(/\b(street|st|drive|dr|lane|ln|road|rd|court|ct|circle|cir|trace|trce|place|pl|way|close|ne|nw|se|sw|n|s|e|w)\b/g, "").replace(/[^a-z0-9]/g, "");

export function useTiers() {
  const { props, commute } = useCommute();
  return useMemo(() => {
    const scored = props.map((p) => currentScore(p, commute)).filter(Boolean).map((e) => e.score);
    return makeTiers(scored);
  }, [props, commute]);
}

function Chip({ tier, value, unit = "min", big, label }) {
  const t = TIER[tier] || TIER.a;
  return (
    <div style={{ background: t.bg, color: t.fg, borderRadius: 8, textAlign: "center", padding: big ? "6px 4px" : "5px 2px", fontVariantNumeric: "tabular-nums", fontWeight: 700, lineHeight: 1.1, minWidth: 0 }}>
      {label && <div className="cm-k" style={{ fontSize: 9.5, fontWeight: 600, opacity: 0.85, marginBottom: 2 }}>{label}</div>}
      <span style={{ fontSize: big ? 19 : 13.5, fontFamily: big ? "'Fraunces', serif" : "inherit" }}>{Math.round(value)}</span>
      <div style={{ fontSize: 9.5, fontWeight: 500, opacity: 0.85 }}>{unit}</div>
    </div>
  );
}

function Legend({ routesOnly }) {
  const dot = (bg) => <i style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: bg, marginRight: 5, verticalAlign: "middle" }} />;
  const ln = (col, dashed, thick) => <i style={{ display: "inline-block", width: 22, height: thick ? 5 : 3, borderRadius: 2, marginRight: 5, verticalAlign: "middle", background: dashed ? `repeating-linear-gradient(90deg, ${col} 0 5px, transparent 5px 8px)` : col, boxShadow: dashed ? "none" : "0 0 0 1px rgba(26,43,38,.35)" }} />;
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11.5, color: C.sub, margin: "8px 0 2px", alignItems: "center" }}>
      {!routesOnly && <><span>{dot(TIER.g.fg)}Best third</span><span>{dot(TIER.a.fg)}Middle</span><span>{dot(TIER.r.fg)}Worst third</span></>}
      <span>{ln(ROUTE_COLORS.pga.am, false, true)}PGA morning</span><span>{ln(ROUTE_COLORS.pga.pm, true)}PGA evening</span>
      <span>{ln(ROUTE_COLORS.fs.am, false, true)}Four Seasons morning</span><span>{ln(ROUTE_COLORS.fs.pm, true)}Four Seasons evening</span>
    </div>
  );
}

const bothRoutes = (s) => [
  ...ANCHOR_KEYS.map((k) => ({ poly: s[k].routes.out.poly, color: ROUTE_COLORS[k].pm, weight: 3, dashed: true })),
  ...ANCHOR_KEYS.map((k) => ({ poly: s[k].routes.in.poly, color: ROUTE_COLORS[k].am, weight: 5.5 })),
];

// ---------- Commute tab ----------
const SORTS = { week: "Weekly total", worst: "Worst-case days", pga: "PGA round trip", fs: "Four Seasons round trip" };

export function CommuteView({ onOpen }) {
  const { props, commute, scoring, scoreProperty } = useCommute();
  const tiers = useTiers();
  const [sort, setSort] = useState("week");
  const [sel, setSel] = useState(null);
  const [showHow, setShowHow] = useState(false);

  const scored = props.map((p) => ({ p, e: currentScore(p, commute) })).filter((x) => x.e);
  const unscored = props.filter((p) => !currentScore(p, commute));
  scored.sort((a, b) => METRICS[sort].get(a.e.score) - METRICS[sort].get(b.e.score));
  const selItem = scored.find((x) => x.p.id === sel);
  const pins = scored.map(({ p, e }) => ({ id: p.id, lat: e.lat, lng: e.lng, fill: TIER[tiers.week(e.score.week_total)].fg, selected: sel === p.id, title: `${short(p)} · ${Math.round(e.score.week_total)} min/wk` }));

  return (
    <div className="fade">
      <style>{`
        .cm-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
        @media(min-width:960px){.cm-grid{grid-template-columns:minmax(0,5fr) minmax(0,6fr)}.cm-mapcol{position:sticky;top:12px;align-self:start}}
        .cm-row{display:grid;grid-template-columns:26px minmax(0,1fr) 78px;gap:8px;align-items:center}
        .cm-mini{grid-column:1/-1;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
        .cm-head{display:none}
        @media(min-width:700px){
          .cm-row{grid-template-columns:28px minmax(0,1fr) 84px repeat(4,62px)}
          .cm-mini{display:contents}.cm-k{display:none}
          .cm-head{display:grid;font-size:10.5px;color:${C.sub};padding:0 12px 4px;line-height:1.2}
          .cm-head span:nth-child(n+3){text-align:center}
        }
      `}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
        <h2 style={{ fontFamily: "'Fraunces', serif", fontSize: 20, fontWeight: 600, margin: 0 }}>Commute</h2>
        <button onClick={() => setShowHow((s) => !s)} style={linkBtn}>{showHow ? "Hide" : "How it's scored"}</button>
      </div>
      {showHow && <HowScored />}
      <div className="cm-grid">
        <div className="cm-mapcol">
          <CommuteMap pins={pins} routes={selItem ? bothRoutes(selItem.e.score) : []} onSelect={(id) => setSel((s) => (s === id ? null : id))} height={typeof window !== "undefined" && window.innerWidth < 700 ? 300 : 420} />
          <Legend />
          <div style={{ fontSize: 11.5, color: C.sub, marginTop: 4, lineHeight: 1.45 }}>
            {selItem ? `${short(selItem.p)}: thick lines are morning trips to work, thin dashed lines are evening trips home.` : "Tap a home on the map or in the list to draw its routes."}
          </div>
        </div>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{scored.length ? `Ranked by ${SORTS[sort].toLowerCase()}` : "No scored homes yet"}</div>
            <select value={sort} onChange={(e) => setSort(e.target.value)} style={selectStyle}>
              {Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>Sort: {l}</option>)}
            </select>
          </div>
          {scored.length > 0 && (
            <div className="cm-head cm-row"><span>#</span><span>Home</span><span>Weekly<br />min/wk</span><span>PGA<br />avg RT</span><span>FS<br />avg RT</span><span>PGA<br />worst day</span><span>FS<br />worst day</span></div>
          )}
          {scored.map(({ p, e }, i) => {
            const s = e.score, open = sel === p.id;
            return (
              <div key={p.id} style={{ background: C.panel, border: `1px solid ${open ? C.moss : C.line}`, borderRadius: 10, marginBottom: 7 }}>
                <div className="cm-row" onClick={() => setSel(open ? null : p.id)} style={{ padding: "9px 12px", cursor: "pointer", rowGap: 7 }}>
                  <span style={{ fontFamily: "'Fraunces', serif", fontSize: 17, color: C.sub }}>{i + 1}</span>
                  <span style={{ minWidth: 0 }}>
                    <b style={{ display: "block", fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{short(p)}</b>
                    <small style={{ color: C.sub, fontSize: 11.5 }}>{[String(p.address || "").split(",").slice(1, 2).join("").trim(), Number(p.asking) ? `$${Math.round(Number(p.asking) / 1000)}k` : ""].filter(Boolean).join(" · ")}</small>
                  </span>
                  <Chip big tier={tiers.week(s.week_total)} value={s.week_total} unit="min/wk" />
                  <span className="cm-mini">
                    <Chip tier={tiers.pga(s.pga.avg_rt)} value={s.pga.avg_rt} label="PGA RT" />
                    <Chip tier={tiers.fs(s.fs.avg_rt)} value={s.fs.avg_rt} label="FS RT" />
                    <Chip tier={tiers.pgaw(s.pga.worst_rt)} value={s.pga.worst_rt} label="PGA worst" />
                    <Chip tier={tiers.fsw(s.fs.worst_rt)} value={s.fs.worst_rt} label="FS worst" />
                  </span>
                </div>
                {open && <CommuteDetail p={p} e={e} onOpen={onOpen} />}
              </div>
            );
          })}
          {unscored.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: C.sub, marginBottom: 6 }}>Not scored ({unscored.length})</div>
              {unscored.map((p) => {
                const sc = scoring[p.id];
                const coords = propCoords(p);
                const status = sc && !sc.error ? `Scoring… ${sc.done || 0}/${CALLS_PER_HOME}` : sc?.error ? `Failed: ${sc.error}` : !coords ? (p.coord?.status === "check" ? "Coordinates need a check" : "Needs coordinates") : "Not scored yet";
                return (
                  <div key={p.id} style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", borderTop: `1px solid ${C.line}`, padding: "7px 2px", fontSize: 12.5 }}>
                    <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><b>{short(p)}</b> <span style={{ color: sc?.error ? C.bad : C.sub }}>· {status}</span></span>
                    {coords && !(sc && !sc.error) ? <button onClick={() => scoreProperty(p.id)} style={smallBtn}>Score now</button>
                      : !coords ? <button onClick={() => onOpen(p.id, "companalysis")} style={smallBtn}>Set location</button> : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CommuteDetail({ p, e, onOpen }) {
  const s = e.score;
  const hh = household(s), hmax = Math.max(...hh.map((x) => x.pga + x.fs), 1);
  return (
    <div style={{ padding: "4px 12px 14px", borderTop: `1px solid ${C.line}` }}>
      <SectionTitle>Household car time by weekday <span style={{ color: C.sub, fontWeight: 400 }}>· {fmtMin(s.week_total)} a week</span></SectionTitle>
      {hh.map((x) => (
        <div key={x.d} style={{ display: "grid", gridTemplateColumns: "34px minmax(0,1fr) 58px", gap: 8, alignItems: "center", margin: "4px 0", fontSize: 12 }}>
          <span style={{ color: C.sub }}>{x.d}</span>
          <div style={{ display: "flex", height: 13, borderRadius: 4, overflow: "hidden", background: C.paper }}>
            <i style={{ width: `${(x.pga / hmax) * 100}%`, background: ROUTE_COLORS.pga.am }} />
            <i style={{ width: `${(x.fs / hmax) * 100}%`, background: ROUTE_COLORS.fs.am }} />
          </div>
          <b style={{ textAlign: "right" }}>{fmtMin(x.pga + x.fs)}</b>
        </div>
      ))}
      {ANCHOR_KEYS.map((k) => <AnchorTable key={k} k={k} a={s[k]} />)}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button onClick={() => onOpen(p.id)} style={smallBtn}>Open property</button>
      </div>
      <div style={{ fontSize: 10.5, color: C.sub, marginTop: 8 }}>Scored {new Date(e.scoredAt).toLocaleDateString()} · Google typical weekday traffic</div>
    </div>
  );
}

function AnchorTable({ k, a }) {
  const A = ANCHORS[k], r = a.routes, col = ROUTE_COLORS[k].am;
  const alts = [...new Set([...(r.in.alts || []), ...(r.out.alts || [])])].filter(Boolean).slice(0, 2);
  const max = Math.max(...Object.values(a.days).flatMap((d) => [...Object.values(d.in.pess), ...Object.values(d.out.pess)]), 1);
  const th = { color: C.sub, fontWeight: 500, fontSize: 10.5, padding: "5px 4px", textAlign: "right", borderBottom: `1px solid ${C.line}` };
  const td = { padding: "5px 4px", textAlign: "right", borderBottom: `1px solid ${C.line}`, fontVariantNumeric: "tabular-nums" };
  const bad = { ...td, color: C.bad };
  return (
    <div style={{ marginTop: 14 }}>
      <SectionTitle><i style={{ display: "inline-block", width: 16, height: 5, borderRadius: 2, background: col, marginRight: 6, verticalAlign: "middle", boxShadow: "0 0 0 1px rgba(26,43,38,.35)" }} />{A.name} <span style={{ color: C.sub, fontWeight: 400 }}>· {A.days.join(" / ")}</span></SectionTitle>
      <div style={{ fontSize: 11.5, color: C.sub, lineHeight: 1.45, marginBottom: 4 }}>
        To work via {r.in.via || "local roads"} · {r.in.mi} mi · {Math.round(r.in.free)} min with no traffic. Home via {r.out.via || "local roads"} · {r.out.mi} mi · {Math.round(r.out.free)} min with no traffic.{alts.length ? ` Google sometimes picks ${alts.join(" or ")}.` : ""}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }}>Day</th><th style={th}>AM avg</th><th style={th}>AM bad day</th><th style={th}>PM avg</th><th style={th}>PM bad day</th><th style={th}>Round trip</th></tr></thead>
          <tbody>
            {Object.entries(a.days).map(([d, v]) => (
              <tr key={d}><td style={{ ...td, textAlign: "left" }}>{d}</td><td style={td}>{Math.round(v.in.avg)}</td><td style={bad}>{Math.round(v.in.peak)}</td><td style={td}>{Math.round(v.out.avg)}</td><td style={bad}>{Math.round(v.out.peak)}</td><td style={{ ...td, fontWeight: 700 }}>{Math.round(v.in.avg + v.out.avg)}</td></tr>
            ))}
            <tr style={{ fontWeight: 700 }}><td style={{ ...td, textAlign: "left" }}>Average</td><td style={td}>{Math.round(a.avg_in)}</td><td style={bad}>{Math.round(a.worst_in.min)} <small style={{ fontWeight: 400 }}>{a.worst_in.day}</small></td><td style={td}>{Math.round(a.avg_out)}</td><td style={bad}>{Math.round(a.worst_out.min)} <small style={{ fontWeight: 400 }}>{a.worst_out.day}</small></td><td style={td}>{Math.round(a.avg_rt)}</td></tr>
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11, color: C.sub, marginTop: 4 }}>Worst-case round trip {fmtMin(a.worst_rt)} (worst morning {a.worst_in.day} + worst evening {a.worst_out.day}).</div>
      <details style={{ marginTop: 6 }}>
        <summary style={{ fontSize: 11.5, color: C.moss, cursor: "pointer", fontWeight: 600 }}>Every departure time (bar = typical, line = bad day)</summary>
        {Object.entries(a.days).map(([d, v]) => (
          <div key={d} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 10, marginTop: 8 }}>
            <SlotBars title={`${d} morning`} day={v.in} col={col} max={max} />
            <SlotBars title={`${d} evening`} day={v.out} col={ROUTE_COLORS[k].pm} max={max} />
          </div>
        ))}
      </details>
    </div>
  );
}

function SlotBars({ title, day, col, max }) {
  return (
    <div>
      <div style={{ fontSize: 10.5, color: C.sub }}>{title}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5,minmax(0,1fr))", gap: 3, marginTop: 3 }}>
        {Object.keys(day.slots).map((hm) => (
          <div key={hm} style={{ fontSize: 9.5, color: C.sub, textAlign: "center" }}>
            <i style={{ display: "block", height: 30, position: "relative", background: C.paper, borderRadius: 4, overflow: "hidden" }}>
              <b style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: `${(day.slots[hm] / max) * 100}%`, background: col, opacity: 0.85 }} />
              <em style={{ position: "absolute", left: 0, right: 0, bottom: `${(day.pess[hm] / max) * 100}%`, borderTop: `2px solid ${C.bad}` }} />
            </i>
            {hm.replace(/^0/, "")}<br />{Math.round(day.slots[hm])}
          </div>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ children }) {
  return <div style={{ fontSize: 12.5, fontWeight: 700, margin: "12px 0 4px" }}>{children}</div>;
}

export function HowScored() {
  const li = { marginBottom: 4 };
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: "12px 16px", fontSize: 12.5, lineHeight: 1.55, marginBottom: 12 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>How it's scored</div>
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        <li style={li}>Google traffic-aware driving with tolls avoided. Times are Google's typical pattern for each weekday and departure time, not a specific week.</li>
        <li style={li}><b>PGA TOUR Superstore</b> (1005 Holcomb Woods Pkwy): Mon, Tue, Thu. <b>Four Seasons</b> (75 14th St NE): Tue, Wed, Thu. No Fridays.</li>
        <li style={li}>Mornings leave home at 7:30, 7:45, 8:00, 8:15 and 8:30. Evenings leave work at 4:00–5:00 in 15-minute steps. Each departure is checked twice: typical and pessimistic.</li>
        <li style={li}><b>Commute score</b> = weekly total: every commute day's average morning plus average evening trip, both anchors added. Lower is better.</li>
        <li style={li}><b>Avg round trip</b> = average morning + average evening trip across that anchor's days.</li>
        <li style={li}><b>Worst day</b> = worst pessimistic morning + worst pessimistic evening for that anchor (they can fall on different days). <b>Worst-case days</b> adds both anchors.</li>
        <li style={li}>Stoplight colors split every scored home in HOMEBASE into best, middle and worst thirds per column, so they shift as homes are added or removed. The number is always shown.</li>
        <li style={li}>Bad-day figures are Google's pessimistic estimate of a routinely bad day, not a record of real crash days. A wreck that closes I-285 or GA-400 can run past them.</li>
      </ul>
    </div>
  );
}

// ---------- Header card line ----------
export function CommuteHeaderLine({ prop }) {
  const { commute, scoring } = useCommute();
  const tiers = useTiers();
  const e = currentScore(prop, commute);
  const sc = scoring[prop.id];
  let body;
  if (e) {
    const t = TIER[tiers.week(e.score.week_total)];
    body = <span style={{ display: "inline-block", padding: "4px 11px", borderRadius: 20, background: t.fg, fontSize: 12, fontWeight: 700 }}>{Math.round(e.score.week_total)} min/wk</span>;
  } else if (sc && !sc.error) body = <span style={{ fontSize: 12, opacity: 0.8 }}>Scoring… {sc.done || 0}/{CALLS_PER_HOME}</span>;
  else if (!propCoords(prop)) body = <span style={{ fontSize: 12, opacity: 0.8 }}>Needs coordinates</span>;
  else body = <span style={{ fontSize: 12, opacity: 0.8 }}>{sc?.error ? "Scoring failed" : "Scoring…"}</span>;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
      <span style={{ fontSize: 11, letterSpacing: 1, opacity: 0.7, textTransform: "uppercase" }}>Commute score</span>
      {body}
    </div>
  );
}

// ---------- Compare ----------
export function useCompareCommute(pA, pB) {
  const { commute } = useCommute();
  const a = pA && currentScore(pA, commute), b = pB && currentScore(pB, commute);
  return a && b ? { a: a.score, b: b.score, ea: a, eb: b } : null;
}
const CMP_ROWS = [
  ["Commute: weekly total", (s) => s.week_total],
  ["Commute: worst-case days", (s) => s.worst_total],
  ["PGA avg round trip", (s) => s.pga.avg_rt],
  ["FS avg round trip", (s) => s.fs.avg_rt],
  ["PGA worst day", (s) => s.pga.worst_rt],
  ["FS worst day", (s) => s.fs.worst_rt],
];
// Rows to splice into the existing compare table (4 columns: label, A, B, gap).
export function CompareCommuteRows({ pA, pB }) {
  const { commute } = useCommute();
  const cc = useCompareCommute(pA, pB);
  const cell = { padding: "9px 8px", borderBottom: `1px solid ${C.line}` };
  if (!cc) return (
    <tr><td colSpan={4} style={{ ...cell, color: C.sub, fontSize: 12 }}>Commute: {[pA, pB].filter((p) => !currentScore(p, commute)).map(short).join(" and ")} not scored yet.</td></tr>
  );
  return (
    <>
      <tr><td colSpan={4} style={{ padding: "14px 8px 4px", fontSize: 11, fontWeight: 700, color: C.moss, textTransform: "uppercase", letterSpacing: 0.5 }}>Commute (minutes)</td></tr>
      {CMP_ROWS.map(([label, get]) => {
        const x = get(cc.a), y = get(cc.b), diff = x - y, rel = Math.abs(diff) / Math.max(x, y, 1);
        const ta = rel < 0.03 ? "a" : diff < 0 ? "g" : "r", tb = rel < 0.03 ? "a" : diff > 0 ? "g" : "r";
        const pill = (t, v) => <span style={{ display: "inline-block", minWidth: 44, textAlign: "center", padding: "3px 8px", borderRadius: 7, background: TIER[t].bg, color: TIER[t].fg, fontWeight: 700 }}>{Math.round(v)}</span>;
        return (
          <tr key={label}>
            <td style={{ ...cell, color: C.sub, fontSize: 12 }}>{label}</td>
            <td style={{ ...cell, textAlign: "right" }}>{pill(ta, x)}</td>
            <td style={{ ...cell, textAlign: "right" }}>{pill(tb, y)}</td>
            <td style={{ ...cell, textAlign: "right", color: C.sub, fontSize: 11.5, whiteSpace: "nowrap" }}>{Math.round(Math.abs(diff)) < 1 ? "even" : `${diff < 0 ? "A" : "B"} ${Math.round(Math.abs(diff))} less`}</td>
          </tr>
        );
      })}
    </>
  );
}

export function CompareCommuteMap({ pA, pB }) {
  const cc = useCompareCommute(pA, pB);
  const [leg, setLeg] = useState("in");
  if (!cc) return null;
  const routes = ANCHOR_KEYS.flatMap((k) => [
    { poly: cc.a[k].routes[leg].poly, color: ROUTE_COLORS[k][leg === "in" ? "am" : "pm"], weight: 4.5 },
    { poly: cc.b[k].routes[leg].poly, color: ROUTE_COLORS[k][leg === "in" ? "am" : "pm"], weight: 4.5, dashed: true },
  ]);
  const pins = [{ id: "A", lat: cc.ea.lat, lng: cc.ea.lng, label: "A", fill: "#fff" }, { id: "B", lat: cc.eb.lat, lng: cc.eb.lng, label: "B", fill: "#fff" }];
  const seg = (k, l) => <button onClick={() => setLeg(k)} style={{ padding: "7px 14px", fontSize: 12.5, fontWeight: 600, border: "none", cursor: "pointer", fontFamily: "inherit", background: leg === k ? C.moss : C.panel, color: leg === k ? "#fff" : C.ink }}>{l}</button>;
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>Commute routes</div>
        <div style={{ display: "inline-flex", border: `1px solid ${C.line}`, borderRadius: 8, overflow: "hidden" }}>{seg("in", "Morning")}{seg("out", "Evening")}</div>
      </div>
      <CommuteMap pins={pins} routes={routes} height={360} />
      <div style={{ fontSize: 11.5, color: C.sub, marginTop: 6 }}>Home A solid, home B dashed. Light blue / dark blue = PGA, pink / dark pink = Four Seasons.</div>
    </div>
  );
}

// ---------- Location card (coordinates) ----------
export function LocationCard({ prop, update }) {
  const { geocodeFor, scoring } = useCommute();
  const [txt, setTxt] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const co = prop.coord || {};
  const coords = propCoords(prop);
  const sug = co.suggestion;
  const status = co.status === "check" ? "check" : coords ? (co.source === "auto" ? "auto" : "manual") : "none";
  const badge = { auto: ["Auto (Google)", TIER.g], manual: ["Manual", TIER.a], check: ["Needs check", TIER.r], none: ["No coordinates", TIER.r] }[status];

  const saveManual = () => {
    const c = parseCoords(txt);
    if (!c || !validGA(c.lat, c.lng)) { setMsg({ err: 'Paste "lat, lng" (e.g. 33.943734, -84.392080) or {"lat":..,"lng":..}' }); return; }
    update({ compAnalysis: { ...(prop.compAnalysis || {}), lat: String(c.lat), lng: String(c.lng) }, coord: { status: "ok", source: "manual", at: new Date().toISOString() } });
    setTxt(""); setMsg({ ok: "Coordinates saved." });
  };
  const confirm = () => {
    update({ compAnalysis: { ...(prop.compAnalysis || {}), lat: String(sug.lat), lng: String(sug.lng) }, coord: { status: "ok", source: "auto", locationType: sug.locationType, matchedAddress: sug.matchedAddress, confirmed: true, at: new Date().toISOString() } });
    setMsg({ ok: "Confirmed." });
  };
  const lookUp = async () => {
    setBusy(true); setMsg(null);
    try { const r = await geocodeFor(prop.id, { force: true }); setMsg(r?.message ? { ok: r.message } : null); }
    catch (e) { setMsg({ err: e.message }); }
    finally { setBusy(false); }
  };
  const sc = scoring[prop.id];

  return (
    <div style={{ border: `1px solid ${status === "check" ? C.bad : C.line}`, borderRadius: 10, padding: 12, marginBottom: 14, background: status === "check" ? C.clayLt : C.paper }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 12.5, fontWeight: 700 }}>Location</div>
        <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: badge[1].bg, color: badge[1].fg }}>{badge[0]}</span>
      </div>
      {coords && <div style={{ fontSize: 12, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}{co.source === "auto" && co.locationType ? <span style={{ color: C.sub }}> · {co.locationType}</span> : null}</div>}
      {coords && co.matchedAddress && <div style={{ fontSize: 11, color: C.sub }}>Google matched: {co.matchedAddress}</div>}
      {sc && !sc.error && <div style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>Scoring commute… {sc.done || 0}/{CALLS_PER_HOME}</div>}
      {sc?.error && <div style={{ fontSize: 11, color: C.bad, marginTop: 2 }}>Commute scoring failed: {sc.error}</div>}

      {status === "check" && sug && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, lineHeight: 1.45 }}>
            Google matched <b>{sug.matchedAddress}</b> ({sug.locationType}). Not auto-accepted: {(sug.reasons || []).join("; ")}.
          </div>
          <div style={{ marginTop: 8 }}><CommuteMap pins={[{ id: "s", lat: sug.lat, lng: sug.lng, fill: C.clay }]} showAnchors={false} height={170} /></div>
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button onClick={confirm} style={{ ...smallBtn, background: C.moss, color: "#fff", borderColor: C.moss }}>Confirm this location</button>
            <span style={{ fontSize: 11.5, color: C.sub, alignSelf: "center" }}>or enter coordinates below</span>
          </div>
        </div>
      )}
      {status === "check" && !sug && <div style={{ fontSize: 12, marginTop: 6 }}>Google couldn't place this address{co.reasons?.length ? ` (${co.reasons.join("; ")})` : ""}. Enter coordinates below.</div>}

      <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
        <input value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="33.943734, -84.392080" style={{ flex: 1, minWidth: 0, padding: "7px 9px", border: `1px solid ${C.line}`, borderRadius: 6, fontSize: 12.5, fontFamily: "inherit", background: C.panel }} />
        <button onClick={saveManual} disabled={!txt.trim()} style={smallBtn}>{coords ? "Replace" : "Save"}</button>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 10.5, color: C.sub }}>Manual entry always wins. Paste from a Google Maps right-click.</span>
        <button onClick={lookUp} disabled={busy || !prop.address} style={linkBtn}>{busy ? "Looking up…" : "Look up with Google"}</button>
      </div>
      {msg && <div style={{ fontSize: 11.5, marginTop: 6, color: msg.err ? C.bad : C.good }}>{msg.err || msg.ok}</div>}
    </div>
  );
}

export function NeedsCheckBanner({ prop, onGo }) {
  if (prop.coord?.status !== "check") return null;
  return (
    <div style={{ background: C.clayLt, border: `1px solid ${C.bad}`, borderRadius: 8, padding: "8px 10px", fontSize: 12, marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
      <span>Coordinates need a check before comps and commute can use them.</span>
      <button onClick={onGo} style={smallBtn}>Review</button>
    </div>
  );
}

// ---------- One-time setup panel (Backup page) ----------
export function CommuteSetupPanel() {
  const { props, commute, commitCommute, scoring, scoreProperty, geocodeOnly, autoCoords, setAutoCoords } = useCommute();
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoProg, setGeoProg] = useState("");
  const [scoreBusy, setScoreBusy] = useState(false);
  const [scoreProg, setScoreProg] = useState("");
  const report = commute?.meta?.geoReport;

  const runGeo = async () => {
    setGeoBusy(true);
    const rows = [];
    const list = props.filter((p) => p.address);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      setGeoProg(`${i + 1} / ${list.length}`);
      const mine = propCoords(p);
      try {
        const g = await geocodeOnly(p.address);
        const ft = mine && g.lat != null ? Math.round(feetBetween(mine.lat, mine.lng, g.lat, g.lng)) : null;
        const reasons = [...(g.reasons || [])];
        if (ft != null && ft > 150) reasons.push(`${ft} ft from your pin`);
        if (!mine) reasons.push("no manual coordinates to compare");
        rows.push({ id: p.id, address: p.address, mine, geo: g.lat != null ? { lat: g.lat, lng: g.lng } : null, ft, locationType: g.locationType || null, matched: g.matchedAddress || null, pass: !!g.autoAccept && ft != null && ft <= 150, reasons });
      } catch (e) {
        rows.push({ id: p.id, address: p.address, mine, geo: null, ft: null, locationType: null, pass: false, reasons: [e.message] });
      }
    }
    commitCommute((c) => ({ ...c, meta: { ...(c.meta || {}), geoReport: { at: new Date().toISOString(), rows } } }));
    setGeoBusy(false); setGeoProg("");
  };

  const runScore = async (onlyMissing) => {
    setScoreBusy(true);
    const list = props.filter((p) => propCoords(p) && (!onlyMissing || !currentScore(p, commute)));
    let ok = 0, bad = 0;
    for (let i = 0; i < list.length; i++) {
      setScoreProg(`${i + 1} / ${list.length}: ${short(list[i])}`);
      const r = await scoreProperty(list[i].id, { force: !onlyMissing });
      if (r) ok++; else bad++;
    }
    setScoreBusy(false); setScoreProg(`Done: ${ok} scored${bad ? `, ${bad} failed (see Commute tab)` : ""}.`);
  };

  // reference check
  const refRows = REFERENCE.map(([addr, wk, pga, fs, pgaw, fsw]) => {
    const p = props.find((x) => streetKey(x.address) === streetKey(addr));
    const e = p && currentScore(p, commute);
    if (!p) return { addr, missing: "not in HOMEBASE" };
    if (!e) return { addr, missing: "not scored yet" };
    const s = e.score;
    const got = [s.week_total, s.pga.avg_rt, s.fs.avg_rt, s.pga.worst_rt, s.fs.worst_rt];
    const ref = [wk, pga, fs, pgaw, fsw];
    const diffs = got.map((g, i) => Math.round(g - ref[i]));
    return { addr, got, ref, diffs, off: diffs.some((d) => Math.abs(d) > 3) };
  });
  const th = { textAlign: "right", padding: "5px 4px", fontSize: 10.5, color: C.sub, fontWeight: 600, borderBottom: `1px solid ${C.ink}`, whiteSpace: "nowrap" };
  const td = { textAlign: "right", padding: "5px 4px", borderBottom: `1px solid ${C.line}`, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  const nScored = props.filter((p) => currentScore(p, commute)).length;

  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: 16, marginTop: 16 }}>
      <h3 style={{ fontFamily: "'Fraunces', serif", fontSize: 17, fontWeight: 600, margin: "0 0 4px" }}>Commute setup</h3>
      <p style={{ fontSize: 12, color: C.sub, margin: "0 0 12px", lineHeight: 1.5 }}>One-time load. Step 1 checks Google's geocoding against your own coordinates without changing them. Step 2 scores every property on its current coordinates ({CALLS_PER_HOME} Google calls per home). Step 3 turns on automatic coordinates for new properties.</p>

      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>1 · Geocoding check</div>
      <button onClick={runGeo} disabled={geoBusy} style={primaryBtn(geoBusy)}>{geoBusy ? `Checking ${geoProg}…` : report ? "Re-run geocoding check" : "Run geocoding check"}</button>
      {report && (
        <div style={{ overflowX: "auto", marginTop: 10 }}>
          <div style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>{report.rows.filter((r) => r.pass).length} of {report.rows.length} pass · run {new Date(report.at).toLocaleString()}</div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
            <thead><tr><th style={{ ...th, textAlign: "left" }}>Property</th><th style={th}>My coords</th><th style={th}>Geocoded</th><th style={th}>Feet</th><th style={th}>Type</th><th style={th}>Result</th></tr></thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.id}>
                  <td style={{ ...td, textAlign: "left", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis" }} title={r.address}>{short(r)}</td>
                  <td style={td}>{r.mine ? `${r.mine.lat.toFixed(5)}, ${r.mine.lng.toFixed(5)}` : "—"}</td>
                  <td style={td}>{r.geo ? `${r.geo.lat.toFixed(5)}, ${r.geo.lng.toFixed(5)}` : "—"}</td>
                  <td style={td}>{r.ft ?? "—"}</td>
                  <td style={td}>{r.locationType || "—"}</td>
                  <td style={{ ...td, color: r.pass ? C.good : C.bad, fontWeight: 700 }} title={(r.reasons || []).join("; ")}>{r.pass ? "Pass" : "Fail"}{!r.pass && r.reasons?.length ? <span style={{ fontWeight: 400, color: C.sub }}> · {r.reasons[0]}</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ fontWeight: 600, fontSize: 13, margin: "16px 0 6px" }}>2 · Score commutes <span style={{ fontWeight: 400, color: C.sub }}>({nScored} of {props.length} scored)</span></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button onClick={() => runScore(true)} disabled={scoreBusy} style={primaryBtn(scoreBusy)}>{scoreBusy ? "Scoring…" : "Score unscored homes"}</button>
        <button onClick={() => runScore(false)} disabled={scoreBusy} style={smallBtn}>Re-score all</button>
      </div>
      {scoreProg && <div style={{ fontSize: 11.5, color: C.sub, marginTop: 6 }}>{scoreProg}</div>}

      <div style={{ fontWeight: 600, fontSize: 13, margin: "16px 0 6px" }}>Check against your earlier commute tool (±3 min)</div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
          <thead><tr><th style={{ ...th, textAlign: "left" }}>Address</th><th style={th}>Weekly</th><th style={th}>PGA RT</th><th style={th}>FS RT</th><th style={th}>PGA worst</th><th style={th}>FS worst</th></tr></thead>
          <tbody>
            {refRows.map((r) => (
              <tr key={r.addr}>
                <td style={{ ...td, textAlign: "left" }}>{r.addr}{r.off && <b style={{ color: C.bad }}> ⚑</b>}</td>
                {r.missing ? <td colSpan={5} style={{ ...td, textAlign: "left", color: C.sub }}>{r.missing}</td>
                  : r.got.map((g, i) => <td key={i} style={{ ...td, color: Math.abs(r.diffs[i]) > 3 ? C.bad : C.ink }} title={`reference ${r.ref[i]}`}>{Math.round(g)} <span style={{ color: C.sub, fontSize: 10 }}>({r.diffs[i] >= 0 ? "+" : ""}{r.diffs[i]})</span></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 10.5, color: C.sub, marginTop: 4 }}>Numbers in brackets are the difference from the reference. Red = more than 3 min off.</div>

      <div style={{ fontWeight: 600, fontSize: 13, margin: "16px 0 6px" }}>3 · Automatic coordinates for new properties</div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, cursor: "pointer" }}>
        <input type="checkbox" checked={!!autoCoords} onChange={(e) => setAutoCoords(e.target.checked)} />
        Geocode new properties after "Read &amp; fill with AI" (auto-accept only exact rooftop matches)
      </label>
    </div>
  );
}

// ---------- shared styles ----------
const smallBtn = { padding: "6px 11px", fontSize: 12, fontWeight: 600, cursor: "pointer", border: `1px solid ${C.line}`, borderRadius: 7, background: C.panel, color: C.ink, fontFamily: "inherit", whiteSpace: "nowrap" };
const linkBtn = { background: "none", border: "none", color: C.moss, cursor: "pointer", fontSize: 12, fontWeight: 600, padding: 0, fontFamily: "inherit" };
const selectStyle = { padding: "7px 9px", border: `1px solid ${C.line}`, borderRadius: 7, fontSize: 12.5, fontFamily: "inherit", background: C.panel };
const primaryBtn = (busy) => ({ padding: "8px 14px", fontSize: 12.5, fontWeight: 600, cursor: busy ? "wait" : "pointer", border: "none", borderRadius: 7, background: C.moss, color: "#fff", opacity: busy ? 0.7 : 1, fontFamily: "inherit" });
