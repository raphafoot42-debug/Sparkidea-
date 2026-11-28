// Abonnement « Choisis ton prix » (sur mesure).
// Fichier PUR (aucun accès base ni réseau) : utilisable côté serveur ET dans
// la page /sur-mesure, pour que le client voie exactement ce que le serveur
// appliquera. Le serveur recalcule toujours tout à partir du montant : on ne
// fait jamais confiance à un prix ou à une limite envoyés par le navigateur.
//
// Règles décidées le 23/11/2026 (voir PLAN-SAMEDI.md, décisions D1 et D2) :
// - montant M entier, entre 19 € et 500 € par mois ;
// - niveau : M ≥ 97 → Élite, M ≥ 49 → Pro, sinon Starter ;
// - messages IA/mois = le plus grand entre le palier du niveau et M × 70 / 3
//   (coût IA ≈ 1,5 centime/message gardé sous ~35 % du prix), arrondi à la
//   cinquantaine inférieure, plafonné à 10 000 ;
// - projets = palier du niveau + 1 par tranche de 20 € au-dessus de 97 €,
//   plafonné à 30 ;
// - annuel : on paie 9 mois pour 12 (3 mois offerts), mêmes droits.

import {
  HAS_PDF_EXPORT,
  HAS_TRACKING,
  MAX_IDEAS,
  PLAN_CATALOG,
  QUEST_CHAT_MESSAGE_LIMITS,
  type BillingInterval,
  type PlanKey,
} from "./plan-limits";

export const CUSTOM_MIN_EUROS = 19;
export const CUSTOM_MAX_EUROS = 500;
export const CUSTOM_DEFAULT_EUROS = 39;
export const CUSTOM_ANNUAL_PAID_MONTHS = 9;
export const CUSTOM_ANNUAL_FREE_MONTHS = 12 - CUSTOM_ANNUAL_PAID_MONTHS;
export const CUSTOM_MAX_MESSAGES = 10000;
export const CUSTOM_MAX_IDEAS = 30;

const TIER_THRESHOLDS: { key: PlanKey; minEuros: number }[] = [
  { key: "STARTER", minEuros: 19 },
  { key: "PRO", minEuros: 49 },
  { key: "STUDIO", minEuros: 97 },
];

export function isValidCustomAmount(euros: number): boolean {
  return Number.isInteger(euros) && euros >= CUSTOM_MIN_EUROS && euros <= CUSTOM_MAX_EUROS;
}

export function clampCustomAmount(euros: number): number {
  if (!Number.isFinite(euros)) return CUSTOM_DEFAULT_EUROS;
  return Math.min(CUSTOM_MAX_EUROS, Math.max(CUSTOM_MIN_EUROS, Math.round(euros)));
}

export function customLevel(euros: number): PlanKey {
  if (euros >= 97) return "STUDIO";
  if (euros >= 49) return "PRO";
  return "STARTER";
}

export function customMessagesPerMonth(euros: number): number {
  const tier = QUEST_CHAT_MESSAGE_LIMITS[customLevel(euros)];
  // Calcul en entiers (M × 0,35 / 0,015 = M × 70 / 3) pour éviter les
  // arrondis flottants (30 € doit donner exactement 700).
  const byBudget = Math.floor(Math.floor((euros * 70) / 3) / 50) * 50;
  return Math.min(CUSTOM_MAX_MESSAGES, Math.max(tier, byBudget));
}

export function customMaxIdeas(euros: number): number {
  const tier = MAX_IDEAS[customLevel(euros)];
  const extra = euros > 97 ? Math.floor((euros - 97) / 20) : 0;
  return Math.min(CUSTOM_MAX_IDEAS, tier + extra);
}

export function customChargeCents(euros: number, interval: BillingInterval): number {
  return interval === "yearly" ? euros * 100 * CUSTOM_ANNUAL_PAID_MONTHS : euros * 100;
}

export type CustomPlanSummary = {
  euros: number;
  interval: BillingInterval;
  level: PlanKey;
  levelName: string;
  messagesPerMonth: number;
  maxIdeas: number;
  pdfExport: boolean;
  tracking: boolean;
  chargeCents: number;
  fullYearCents: number;
};

export function summarizeCustomPlan(euros: number, interval: BillingInterval): CustomPlanSummary {
  const level = customLevel(euros);
  return {
    euros,
    interval,
    level,
    levelName: PLAN_CATALOG[level].name,
    messagesPerMonth: customMessagesPerMonth(euros),
    maxIdeas: customMaxIdeas(euros),
    pdfExport: HAS_PDF_EXPORT[level],
    tracking: HAS_TRACKING[level],
    chargeCents: customChargeCents(euros, interval),
    fullYearCents: euros * 100 * 12,
  };
}

// Conseil honnête : si le palier suivant est à 15 € ou moins, on le signale.
export function nextTierHint(euros: number): { targetEuros: number; deltaEuros: number; levelName: string } | null {
  const next = TIER_THRESHOLDS.find((t) => t.minEuros > euros);
  if (!next) return null;
  const delta = next.minEuros - euros;
  if (delta > 15) return null;
  return { targetEuros: next.minEuros, deltaEuros: delta, levelName: PLAN_CATALOG[next.key].name };
}

// Aux montants exacts des forfaits fixes, le forfait fixe annuel est plus
// avantageux que le sur-mesure annuel : on le dit au client.
export function matchingFixedPlan(euros: number): PlanKey | null {
  const match = TIER_THRESHOLDS.find((t) => t.minEuros === euros);
  return match ? match.key : null;
}
