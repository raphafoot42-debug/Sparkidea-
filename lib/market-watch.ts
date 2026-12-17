// Droits « Concurrence » d'un abonné. Fichier PUR (aucun accès base ni
// réseau) : utilisable côté serveur ET dans l'affichage.
//
// Échelle décidée avec Raphaël le 14/12 : la veille tourne TOUTE SEULE (le
// client n'a rien à cliquer) et plus le forfait monte, plus elle est rapide
// et complète.
// - Essai gratuit : la liste de la première recherche, sans veille ;
// - Starter (19 €) : la liste se met à jour toute seule chaque mois, sans
//   alerte (le client la voit en ouvrant Concurrence) — décidé le 17/12 ;
// - Pro (49 €) : veille automatique chaque mois, nouveaux concurrents
//   signalés sur le tableau de bord ;
// - Élite (97 € et plus) : veille automatique toutes les 2 semaines, alerte
//   sur le tableau de bord (tout, sauf l'e-mail) ;
// - Sur mesure dès 150 € : chaque semaine + alerte par e-mail ;
// - VIP dès 250 € : chaque semaine + e-mail + tout le département + l'IA
//   personnelle connaît chaque concurrent par son nom.

import type { MarketScan } from "./market-types";
import { tierLevelFor } from "./plan-rights";

export const WATCH_EMAIL_MIN_EUROS = 150;
// Ancien nom gardé pour les imports existants.
export const WATCH_MONTHLY_MIN_EUROS = WATCH_EMAIL_MIN_EUROS;
export const VIP_MIN_EUROS = 250;

export type MarketRights = {
  // 0 = liste seule · 1 = Pro · 2 = Élite · 3 = Veille (150 €) · 4 = VIP (250 €)
  level: 0 | 1 | 2 | 3 | 4;
  refreshEveryDays: number | null;
  wideZone: boolean;
  chatKnowsCompetitors: boolean;
  emailAlerts: boolean;
  alerts: boolean; // nouveaux concurrents signalés sur le tableau de bord
  label: string | null; // ce qu'on affiche au client
};

type RightsUser = {
  plan?: string | null;
  customMonthlyAmount?: number | null;
  subscriptionStatus?: string | null;
  isAdmin?: boolean | null;
};

const NO_WATCH: MarketRights = {
  level: 0,
  refreshEveryDays: null,
  wideZone: false,
  chatKnowsCompetitors: false,
  emailAlerts: false,
  alerts: false,
  label: null,
};

const STARTER_WATCH: MarketRights = {
  level: 0,
  refreshEveryDays: 30,
  wideZone: false,
  chatKnowsCompetitors: false,
  emailAlerts: false,
  alerts: false,
  label: "Liste mise à jour toute seule chaque mois",
};

export function marketRightsFor(user: RightsUser): MarketRights {
  // Essai gratuit : pas de veille (économie), quel que soit l'historique.
  if (!user.isAdmin && user.subscriptionStatus === "TRIAL") return NO_WATCH;
  const cents = typeof user.customMonthlyAmount === "number" ? user.customMonthlyAmount : 0;
  const euros = Math.floor(cents / 100);
  if (user.isAdmin || euros >= VIP_MIN_EUROS) {
    return {
      level: 4,
      refreshEveryDays: 7,
      wideZone: true,
      chatKnowsCompetitors: true,
      emailAlerts: true,
      alerts: true,
      label: "Veille VIP chaque semaine, dans tout ton département · alerte sur ton tableau de bord et par e-mail",
    };
  }
  if (euros >= WATCH_EMAIL_MIN_EUROS) {
    return {
      level: 3,
      refreshEveryDays: 7,
      wideZone: false,
      chatKnowsCompetitors: false,
      emailAlerts: true,
      alerts: true,
      label: "Veille automatique chaque semaine · alerte sur ton tableau de bord et par e-mail",
    };
  }
  const tier = tierLevelFor(user);
  if (tier >= 2) {
    return {
      level: 2,
      refreshEveryDays: 14,
      wideZone: false,
      chatKnowsCompetitors: false,
      emailAlerts: false,
      alerts: true,
      label: "Veille automatique toutes les 2 semaines · alerte sur ton tableau de bord",
    };
  }
  if (tier === 1) {
    return {
      level: 1,
      refreshEveryDays: 30,
      wideZone: false,
      chatKnowsCompetitors: false,
      emailAlerts: false,
      alerts: true,
      label: "Veille automatique chaque mois · alerte sur ton tableau de bord",
    };
  }
  return user.subscriptionStatus === "ACTIVE" ? STARTER_WATCH : NO_WATCH;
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

// Date de la prochaine vérification automatique (affichage).
export function nextCheckDate(market: MarketScan | null | undefined, rights: MarketRights): Date | null {
  if (!market || rights.refreshEveryDays === null) return null;
  const last = new Date(market.fetchedAt).getTime();
  if (!Number.isFinite(last)) return null;
  return new Date(last + rights.refreshEveryDays * 24 * 60 * 60 * 1000);
}

// La veille doit-elle tourner maintenant ? Seulement si une première
// recherche existe déjà. Gratuit dans tous les cas : annuaire public, sans IA
// (les anciens projets sans requête enregistrée la retrouvent au passage).
export function isWatchDue(market: MarketScan | null | undefined, rights: MarketRights): boolean {
  if (!market || rights.refreshEveryDays === null) return false;
  return nextRefreshAt(market, rights) === null;
}

// Nouveaux concurrents pas encore vus par le client (alerte du tableau de bord).
export function unseenNewcomers(market: MarketScan | null | undefined) {
  if (!market || market.newSeen || !market.newSirets || market.newSirets.length === 0) return [];
  const wanted = new Set(market.newSirets);
  const seen = new Set<string>();
  const out: { name: string; address: string; siret: string }[] = [];
  for (const g of market.groups) {
    for (const b of g.items) {
      if (wanted.has(b.siret) && !seen.has(b.siret)) {
        seen.add(b.siret);
        out.push({ name: b.name, address: b.address, siret: b.siret });
      }
    }
  }
  return out;
}

// Ouvertures récentes (moins d'un an) : affichées en tête de l'espace.
export function isRecent(created: string | null, now = new Date()): boolean {
  if (!created) return false;
  const d = new Date(created);
  if (!Number.isFinite(d.getTime())) return false;
  return now.getTime() - d.getTime() < 365 * 24 * 60 * 60 * 1000;
}
