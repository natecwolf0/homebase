"use client";
// Interactive Google map (Maps JavaScript API) for the commute screens.
// Uses the browser key NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY (restrict it to the
// HOMEBASE domains in Google Cloud). Drawn in a muted light style to sit inside
// HOMEBASE; routes keep their exact colors with a dark casing so the light blue reads.
import React, { useEffect, useRef, useState } from "react";
import { ANCHORS, ANCHOR_KEYS, ROUTE_COLORS, decodePolyline } from "../lib/commute";
import { C } from "../lib/theme";

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
let loader = null;
// Google calls window.gm_authFailure when it rejects the key (wrong website
// restriction, API not enabled, billing off). Surface that instead of a grey box.
const authListeners = new Set();
let authFailed = false;
if (typeof window !== "undefined") {
  window.gm_authFailure = () => { authFailed = true; authListeners.forEach((f) => f()); };
}
function loadMaps() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (!KEY) return Promise.reject(new Error("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is not set"));
  if (!loader) {
    loader = new Promise((res, rej) => {
      const cb = "__hbMapsReady";
      window[cb] = () => res(window.google.maps);
      const s = document.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&v=weekly&callback=${cb}`;
      s.async = true;
      s.onerror = () => { loader = null; rej(new Error("Google Maps didn't load")); };
      document.head.appendChild(s);
    });
  }
  return loader;
}

const MUTED = [
  { elementType: "geometry", stylers: [{ color: "#f1efe9" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#6b7671" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#faf8f3" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#e4ddcf" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#d3cab8" }] },
  { featureType: "road.local", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#cfdde0" }] },
  { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#e9eee4" }] },
  { featureType: "administrative.neighborhood", stylers: [{ visibility: "off" }] },
];

// routes: [{ poly, color, weight, dashed }]
// pins:   [{ id, lat, lng, fill, label, selected }]
export default function CommuteMap({ pins = [], routes = [], onSelect, height = 380, showAnchors = true }) {
  const el = useRef(null);
  const st = useRef({ map: null, overlays: [], fitted: false });
  const [err, setErr] = useState(null);

  useEffect(() => {
    const onAuth = () => setErr(`Google rejected the map key for ${window.location.host}. In Google Cloud, add https://${window.location.host}/* to the browser key's website restrictions, and check that the Maps JavaScript API is enabled.`);
    if (authFailed) onAuth();
    authListeners.add(onAuth);
    return () => authListeners.delete(onAuth);
  }, []);

  useEffect(() => {
    let alive = true;
    loadMaps().then((g) => {
      if (!alive || !el.current || st.current.map) return;
      st.current.map = new g.Map(el.current, {
        center: { lat: 33.93, lng: -84.42 }, zoom: 10, styles: MUTED,
        disableDefaultUI: true, zoomControl: true, gestureHandling: "cooperative", clickableIcons: false,
      });
      draw();
    }).catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, []);

  useEffect(() => { draw(); }, [JSON.stringify(pins), JSON.stringify(routes.map((r) => [r.color, r.weight, r.dashed, (r.poly || "").length]))]);

  function draw() {
    const g = window.google?.maps, map = st.current.map;
    if (!g || !map) return;
    st.current.overlays.forEach((o) => o.setMap(null));
    st.current.overlays = [];
    const add = (o) => st.current.overlays.push(o);
    const bounds = new g.LatLngBounds();

    routes.forEach((r) => {
      if (!r.poly) return;
      const path = decodePolyline(r.poly);
      path.forEach((p) => bounds.extend(p));
      add(new g.Polyline({ map, path, strokeColor: "#1a2b26", strokeOpacity: r.dashed ? 0 : 0.45, strokeWeight: r.weight + 3, zIndex: r.dashed ? 1 : 3, clickable: false }));
      add(new g.Polyline(r.dashed
        ? { map, path, strokeOpacity: 0, zIndex: 2, clickable: false, icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 1, strokeColor: r.color, strokeWeight: r.weight, scale: 3 }, offset: "0", repeat: "11px" }] }
        : { map, path, strokeColor: r.color, strokeOpacity: 1, strokeWeight: r.weight, zIndex: 4, clickable: false }));
    });

    if (showAnchors) ANCHOR_KEYS.forEach((k) => {
      const a = ANCHORS[k];
      bounds.extend(a);
      add(new g.Marker({ map, position: a, zIndex: 50, title: a.name,
        icon: { path: "M -7,-7 7,-7 7,7 -7,7 z", fillColor: ROUTE_COLORS[k].am, fillOpacity: 1, strokeColor: "#1a2b26", strokeWeight: 2.5, scale: 1 },
        label: { text: a.short, color: C.ink, fontSize: "11px", fontWeight: "700", className: "hb-anchor-label" } }));
    });

    pins.forEach((p) => {
      if (p.lat == null || p.lng == null) return;
      bounds.extend(p);
      const m = new g.Marker({ map, position: { lat: p.lat, lng: p.lng }, zIndex: p.selected ? 60 : 40, title: p.title || "",
        icon: { path: g.SymbolPath.CIRCLE, scale: p.selected ? 10 : p.label ? 11 : 6.5, fillColor: p.fill || C.moss, fillOpacity: 1, strokeColor: p.selected ? "#fff" : C.ink, strokeWeight: p.selected ? 3 : 2 },
        label: p.label ? { text: p.label, color: C.ink, fontSize: "12px", fontWeight: "700" } : undefined });
      if (onSelect) m.addListener("click", () => onSelect(p.id));
      add(m);
    });

    if (!bounds.isEmpty() && (!st.current.fitted || routes.length)) {
      map.fitBounds(bounds, 36);
      st.current.fitted = true;
    }
  }

  if (err) return (
    <div style={{ height, borderRadius: 12, border: `1px dashed ${C.line}`, display: "flex", alignItems: "center", justifyContent: "center", color: C.sub, fontSize: 12.5, padding: 16, textAlign: "center", background: C.paper }}>
      Map unavailable: {err}
    </div>
  );
  return <div ref={el} style={{ height, borderRadius: 12, overflow: "hidden", border: `1px solid ${C.line}`, background: "#f1efe9" }} />;
}
