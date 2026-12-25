// Niveau de menace d'un concurrent, calculé sans IA et sans rien inventer :
// la distance au futur local (ou au centre de la ville), l'ouverture récente
// et les annonces officielles (BODACC). Fichier PUR : serveur et affichage.

import type { CompetitorEvent, GeoPoint, MarketBusiness, MarketScan } from "./market-types";
import { isRecent } from "./market-watch";

export type Threat = 1 | 2 | 3; // 1 faible · 2 moyenne · 3 forte

export const THREAT_LABEL: Record<Threat, string> = { 3: "Forte", 2: "Moyenne", 1: "Faible" };
export const THREAT_LABEL_EN: Record<Threat, string> = { 3: "High", 2: "Medium", 1: "Low" };

// Distance à vol d'oiseau, en km.
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function referencePoint(market: MarketScan | null | undefined): GeoPoint | null {
  if (!market) return null;
  if (market.home) return { lat: market.home.lat, lng: market.home.lng };
  return market.center ?? null;
}

export type RankedBusiness = MarketBusiness & {
  dist: number | null; // km
  threat: Threat;
  isNew: boolean; // apparue depuis la dernière veille
  recent: boolean; // ouverte il y a moins d'un an
  event: CompetitorEvent | null; // dernière annonce officielle
};

// Toutes les entreprises de la recherche (sans doublon), avec distance,
// menace et annonce, triées de la plus menaçante à la moins menaçante.
export function rankCompetitors(market: MarketScan | null | undefined): RankedBusiness[] {
  if (!market) return [];
  const ref = referencePoint(market);
  const newSet = new Set(market.newSirets ?? []);
  const lastEvent = new Map<string, CompetitorEvent>();
  for (const e of market.events ?? []) {
    const prev = lastEvent.get(e.siret);
    if (!prev || e.date > prev.date) lastEvent.set(e.siret, e);
  }
  const seen = new Set<string>();
  const out: RankedBusiness[] = [];
  for (const g of market.groups) {
    for (const b of g.items) {
      if (seen.has(b.siret)) continue;
      seen.add(b.siret);
      const dist =
        ref && typeof b.lat === "number" && typeof b.lng === "number" ? distanceKm(ref, { lat: b.lat, lng: b.lng }) : null;
      const recent = isRecent(b.created);
      const isNew = newSet.has(b.siret);
      const event = lastEvent.get(b.siret) ?? null;
      let score: number;
      if (dist === null) score = g.wide ? 1 : 2;
      else if (dist < 0.6) score = 3;
      else if (dist < 1.5) score = 2;
      else score = 1;
      if ((recent || isNew) && score < 3) score += 1;
      // Une entreprise en procédure collective ou radiée pèse moins.
      if (event && (event.kind === "collective" || event.kind === "radiation") && score > 1) score -= 1;
      out.push({ ...b, dist, threat: score as Threat, isNew, recent, event });
    }
  }
  return out.sort((a, b) => b.threat - a.threat || (a.dist ?? 99) - (b.dist ?? 99) || a.name.localeCompare(b.name));
}

export function kmLabel(d: number | null, en?: boolean): string {
  if (d === null) return "—";
  return `${(Math.round(d * 10) / 10).toLocaleString(en ? "en-GB" : "fr-FR")} km`;
}

// Temps à pied (environ 5 km/h, et les rues ne sont pas droites : ×1,25).
export function walkLabel(d: number | null, en?: boolean): string | null {
  if (d === null) return null;
  const min = Math.max(1, Math.round((d * 1.25 * 60) / 5));
  return min < 60 ? (en ? `${min} min on foot` : `${min} min à pied`) : null;
}

// « 12 RUE DE STRASBOURG 44000 NANTES » → « 12 rue de Strasbourg ».
const SMALL = new Set(["de", "du", "des", "la", "le", "les", "d", "l", "et", "aux", "au", "sur", "en"]);
const STREET = new Set(["rue", "boulevard", "bd", "avenue", "av", "place", "quai", "cours", "allee", "allée", "impasse", "chemin", "route", "square", "passage", "rond-point", "mail", "esplanade"]);
export function streetOf(address: string): string {
  const cut = address.replace(/\s\d{5}\s.*$/, "").trim().toLowerCase();
  return cut
    .split(" ")
    .map((w) => {
      if (SMALL.has(w) || STREET.has(w) || /^\d/.test(w)) return w;
      return w
        .split(/([-'])/)
        .map((p) => (p.length > 1 && !SMALL.has(p) ? p[0].toUpperCase() + p.slice(1) : p))
        .join("");
    })
    .join(" ");
}

export function initialsOf(name: string): string {
  const words = name
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !/^(la|le|les|de|du|des|et|aux?|sarl|sas|eurl)$/i.test(w));
  const a = words[0]?.[0] ?? name[0] ?? "?";
  const b = words[1]?.[0] ?? "";
  return (a + b).toUpperCase();
}
