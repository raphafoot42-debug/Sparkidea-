"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoPoint } from "@/lib/market-types";

// Vraie carte de la ville (Plan IGN, carte officielle gratuite) avec les
// concurrents en épingles et le futur local en point bleu. Leaflet est
// chargé à la demande (aucune dépendance ajoutée au site). On peut la faire
// glisser et zoomer (doigts sur téléphone), dans une zone limitée autour du
// projet. En thème Noir, la carte est assombrie.

/* eslint-disable @typescript-eslint/no-explicit-any */
type L = any;

let leafletPromise: Promise<L | null> | null = null;
function loadLeaflet(): Promise<L | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const w = window as unknown as { L?: L };
  if (w.L) return Promise.resolve(w.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
    css.crossOrigin = "";
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    js.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
    js.crossOrigin = "";
    js.async = true;
    js.onload = () => resolve((window as unknown as { L?: L }).L ?? null);
    js.onerror = () => {
      leafletPromise = null;
      resolve(null);
    };
    document.head.appendChild(js);
  });
  return leafletPromise;
}

const IGN =
  "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";

export type MapPoint = { siret: string; name: string; lat: number; lng: number };

const PIN =
  '<svg viewBox="0 0 22 30" width="22" height="30" aria-hidden="true"><path d="M11 29s10-9.5 10-17.5A10 10 0 0 0 1 11.5C1 19.5 11 29 11 29z" fill="var(--cm-pin)" stroke="var(--cm-pinb)" stroke-width="1.5"/><circle cx="11" cy="11.5" r="3.8" fill="var(--cm-pinb)"/></svg>';

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c] ?? c);
}

export function CompetitorMap({
  points,
  reference,
  referenceLabel,
  selected,
  onSelect,
  interactive,
  height,
  focus,
}: {
  points: MapPoint[];
  reference: GeoPoint | null;
  referenceLabel: string;
  selected?: string | null;
  onSelect?: (siret: string) => void;
  interactive: boolean; // false = aperçu (un clic ouvre la grande carte)
  height: number | string;
  focus?: { lat: number; lng: number } | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L>(null);
  const markers = useRef<Map<string, L>>(new Map());
  const [failed, setFailed] = useState(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // Création de la carte (une fois), puis mise à jour des épingles.
  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((Lf) => {
      if (cancelled || !box.current) return;
      if (!Lf) {
        setFailed(true);
        return;
      }
      if (!mapRef.current) {
        const map = Lf.map(box.current, {
          zoomControl: interactive,
          attributionControl: true,
          dragging: interactive,
          touchZoom: interactive,
          scrollWheelZoom: interactive,
          doubleClickZoom: interactive,
          boxZoom: false,
          keyboard: interactive,
          tap: interactive,
        });
        Lf.tileLayer(IGN, { maxZoom: 18, minZoom: 6, attribution: "© IGN – Plan IGN" }).addTo(map);
        mapRef.current = map;
      }
      const map = mapRef.current;
      markers.current.forEach((m) => m.remove());
      markers.current.clear();

      const all: [number, number][] = points.map((p) => [p.lat, p.lng]);
      if (reference) all.push([reference.lat, reference.lng]);

      for (const p of points) {
        const icon = Lf.divIcon({
          className: "cm-pin",
          html: `${PIN}<span class="cm-name">${esc(p.name)}</span>`,
          iconSize: [22, 30],
          iconAnchor: [11, 30],
        });
        const m = Lf.marker([p.lat, p.lng], { icon, keyboard: false, riseOnHover: true }).addTo(map);
        m.on("click", () => onSelectRef.current?.(p.siret));
        markers.current.set(p.siret, m);
      }
      if (reference) {
        const me = Lf.divIcon({
          className: "cm-me",
          html: `<i></i><span>${esc(referenceLabel)}</span>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });
        const m = Lf.marker([reference.lat, reference.lng], { icon: me, keyboard: false, zIndexOffset: 1000, interactive: false }).addTo(map);
        markers.current.set("__me", m);
      }

      // Limites remises à zéro avant de recadrer (nouvelle adresse du local…).
      map.setMaxBounds(null);
      map.setMinZoom(6);
      if (all.length > 0) {
        const bounds = Lf.latLngBounds(all);
        map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
        // Zone limitée : on peut se déplacer autour, pas partir à l'autre bout du pays.
        const padded = bounds.pad(0.6);
        if (!padded.getNorthEast().equals(padded.getSouthWest())) map.setMaxBounds(padded);
        map.setMinZoom(Math.max(6, map.getZoom() - 2));
      } else {
        map.setView([46.6, 2.4], 6);
      }
      markers.current.forEach((m, k) => {
        const el = m.getElement?.();
        if (el) el.classList.toggle("on", k === selectedRef.current);
      });
      setTimeout(() => map.invalidateSize(), 50);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, reference?.lat, reference?.lng, referenceLabel, interactive]);

  useEffect(
    () => () => {
      mapRef.current?.remove();
      mapRef.current = null;
    },
    []
  );

  // Épingle choisie : mise en avant et carte recentrée dessus.
  useEffect(() => {
    markers.current.forEach((m, k) => {
      const el = m.getElement?.();
      if (el) el.classList.toggle("on", k === selected);
    });
  }, [selected, points]);

  useEffect(() => {
    if (focus && mapRef.current) mapRef.current.panTo([focus.lat, focus.lng], { animate: true });
  }, [focus?.lat, focus?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="cm-wrap" style={{ height }}>
      <div ref={box} className="cm-map" />
      {failed && <div className="cm-fail">La carte n&apos;a pas pu se charger. Vérifie ta connexion puis recharge la page.</div>}
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.cm-wrap{position:relative;width:100%;border-radius:12px;overflow:hidden;border:1px solid var(--border);background:var(--surface-subtle)}
.cm-map{position:absolute;inset:0;--cm-pin:#3c4043;--cm-pinb:#ffffff}
[data-theme="dark"] .cm-map{--cm-pin:#e8eaed;--cm-pinb:#1f2329}
[data-theme="dark"] .cm-map .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.88) saturate(.75)}
.cm-map .leaflet-container,.cm-map.leaflet-container{background:var(--surface-subtle);font:inherit}
.cm-pin{background:none;border:none}
.cm-pin svg{display:block;filter:drop-shadow(0 2px 2px rgba(0,0,0,.35));transition:transform .15s;transform-origin:50% 100%}
.cm-pin:hover svg,.cm-pin.on svg{transform:scale(1.3)}
.cm-pin .cm-name{position:absolute;left:24px;top:6px;white-space:nowrap;font-size:12px;font-weight:600;color:var(--text);text-shadow:0 0 3px var(--panel),0 0 3px var(--panel),0 0 3px var(--panel);opacity:0;pointer-events:none;transition:opacity .12s}
.cm-pin:hover .cm-name,.cm-pin.on .cm-name{opacity:1}
.cm-me{background:none;border:none}
.cm-me i{display:block;width:18px;height:18px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-shadow:0 0 0 9px rgba(26,115,232,.22),0 1px 4px rgba(0,0,0,.4)}
.cm-me span{position:absolute;left:50%;top:-28px;transform:translateX(-50%);white-space:nowrap;font-size:11.5px;font-weight:600;padding:3px 8px;border-radius:7px;background:#1a73e8;color:#fff}
.cm-map .leaflet-control-zoom a{background:var(--panel);color:var(--text);border-color:var(--border)}
.cm-map .leaflet-control-attribution{font-size:10px;background:rgba(var(--panel-rgb),.75);color:var(--muted)}
.cm-map .leaflet-control-attribution a{color:var(--muted)}
.cm-fail{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:20px;text-align:center;font-size:13px;color:var(--muted)}
`;
