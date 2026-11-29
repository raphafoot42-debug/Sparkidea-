// Droits « Concurrence » d'un abonné. Fichier PUR (aucun accès base ni
// réseau) : utilisable côté serveur ET dans l'affichage.
//
// Décidé le 29/11 (Raphaël veut un vrai « VIP » au sommet de l'échelle, pas
// un appel visio) :
// - tout abonné (et l'essai) : l'espace Concurrence avec la liste complète
//   de sa première recherche ;
// - Sur mesure à partir de 150 € (« Veille ») : actualisation chaque mois,
//   nouvelles ouvertures signalées en tête ;
// - Sur mesure à partir de 250 € (« VIP ») : actualisation chaque semaine,
//   zone élargie à tout le département, et l'IA personnelle connaît la liste
//   détaillée des concurrents.

import type { MarketScan } from "./market-types";

export const WATCH_MONTHLY_MIN_EUROS = 150;
export const VIP_MIN_EUROS = 250;

export type MarketRights = {
  level: 0 | 1 | 2; // 0 = liste seule, 1 = Veille (mensuelle), 2 = VIP (hebdomadaire)
  refreshEveryDays: number | null;
  wideZone: boolean;
  chatKnowsCompetitors: boolean;
};

type RightsUser = { customMonthlyAmount?: number | null; isAdmin?: boolean | null };

export function marketRightsFor(user: RightsUser): MarketRights {
  const cents = typeof user.customMonthlyAmount === "number" ? user.customMonthlyAmount : 0;
  const euros = Math.floor(cents / 100);
  if (user.isAdmin || euros >= VIP_MIN_EUROS) {
    return { level: 2, refreshEveryDays: 7, wideZone: true, chatKnowsCompetitors: true };
  }
  if (euros >= WATCH_MONTHLY_MIN_EUROS) {
    return { level: 1, refreshEveryDays: 30, wideZone: false, chatKnowsCompetitors: false };
  }
  return { level: 0, refreshEveryDays: null, wideZone: false, chatKnowsCompetitors: false };
}

// Date à partir de laquelle une nouvelle actualisation est permise (null =
// tout de suite, ou jamais si le forfait n'inclut pas la veille).
export function nextRefreshAt(market: MarketScan | null | undefined, rights: MarketRights): Date | null {
  if (!market || rights.refreshEveryDays === null) return null;
  const last = new Date(market.fetchedAt).getTime();
  if (!Number.isFinite(last)) return null;
  const next = new Date(last + rights.refreshEveryDays * 24 * 60 * 60 * 1000);
  return next.getTime() > Date.now() ? next : null;
}

// Ouvertures récentes (moins d'un an) : affichées en tête de l'espace.
export function isRecent(created: string | null, now = new Date()): boolean {
  if (!created) return false;
  const d = new Date(created);
  if (!Number.isFinite(d.getTime())) return false;
  return now.getTime() - d.getTime() < 365 * 24 * 60 * 60 * 1000;
}
