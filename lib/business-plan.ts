import crypto from "crypto";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import type { DeepPlan } from "@/lib/deep-plan-types";

// ---------------------------------------------------------------------------
// BUSINESS PLAN (ex-Plan approfondi), décidé le 23/12 avec Raphaël :
//  - plus rien de verrouillé : chaque forfait a du vrai contenu ;
//  - les gros forfaits en ont plus (meilleurs prix, aides locales…) ;
//  - mise à jour seulement si la carte ou les chiffres ont changé, et au plus
//    une fois tous les N jours (payé par Spark, pas compté au client) ;
//  - « Et si… », les scénarios et « Prévu et réel » sont des calculs faits
//    dans le navigateur : gratuits.
// Niveaux : 0 Starter, 1 Pro, 2 Élite, 3 Veille, 4 VIP (comme l'Analyse).
// ---------------------------------------------------------------------------

export type BpRights = {
  model: string;
  everyDays: number;
  forecast: boolean; // prévisionnel 12 mois
  compare: boolean; // comparaison des statuts
  scenarios: boolean; // prudent / normal / ambitieux
  bestPrice: boolean; // meilleur prix sur chaque achat (recherche web)
  localAids: boolean; // aides de la région et de la ville
  realVsPlan: boolean; // prévu et réel
  searches: number; // recherches web par génération (≈ 0,01 € chacune)
  maxAids: number;
  maxTokens: number;
};

export const BP_RIGHTS: Record<number, BpRights> = {
  0: { model: "claude-sonnet-4-6", everyDays: 30, forecast: false, compare: false, scenarios: false, bestPrice: false, localAids: false, realVsPlan: false, searches: 0, maxAids: 3, maxTokens: 9000 },
  1: { model: "claude-sonnet-4-6", everyDays: 14, forecast: true, compare: true, scenarios: false, bestPrice: false, localAids: false, realVsPlan: false, searches: 0, maxAids: 4, maxTokens: 12000 },
  2: { model: "claude-opus-5-5", everyDays: 7, forecast: true, compare: true, scenarios: true, bestPrice: true, localAids: false, realVsPlan: false, searches: 3, maxAids: 6, maxTokens: 16000 },
  3: { model: "claude-opus-5-5", everyDays: 7, forecast: true, compare: true, scenarios: true, bestPrice: true, localAids: true, realVsPlan: true, searches: 5, maxAids: 8, maxTokens: 16000 },
  4: { model: "claude-opus-5-5", everyDays: 7, forecast: true, compare: true, scenarios: true, bestPrice: true, localAids: true, realVsPlan: true, searches: 5, maxAids: 8, maxTokens: 16000 },
};

export const BP_NAMES = ["Starter", "Pro", "Élite", "Veille", "VIP"];

export function bpRights(level: number): BpRights {
  return BP_RIGHTS[Math.max(0, Math.min(4, level))];
}

// Empreinte de ce qui sert à écrire le plan : la description, les étapes de
// la carte (sans celles ajoutées automatiquement ni les cases cochées) et
// les vrais chiffres déclarés. Sans changement, aucune mise à jour.
export function bpInputHash(schema: SchemaResult, rawInput: string, checkins: { clients: number; revenue: number }[]): string {
  const nodes = (schema.nodes ?? [])
    .filter((n) => !(n as { auto?: boolean }).auto)
    .map((n) => `${n.type}|${n.label}|${n.comment}`)
    .join("\n");
  const figures = checkins.map((c) => `${c.clients}:${Math.round(c.revenue)}`).join(",");
  return crypto.createHash("sha1").update(`${rawInput}\n${nodes}\n${figures}`).digest("hex").slice(0, 16);
}

/**
 * Date à partir de laquelle une nouvelle version est permise, ou null si elle
 * l'est déjà. Toujours permise s'il n'y a pas de plan, ou si le forfait a
 * monté depuis (le client débloque plus). Sinon il faut un changement ET le
 * délai du forfait.
 */
export function bpNextAt(deep: DeepPlan | null | undefined, level: number, hash: string): { at: Date | null; changed: boolean } {
  if (!deep || deep.bpLevel === undefined || deep.bpLevel < level || !deep.basics) return { at: null, changed: true };
  const changed = deep.inputHash !== hash;
  const at = new Date(new Date(deep.generatedAt).getTime() + bpRights(level).everyDays * 86400000);
  return { at: at.getTime() > Date.now() ? at : null, changed };
}

/** Ce que le navigateur reçoit : on retire ce que le forfait ne montre pas. */
export function bpForClient(deep: DeepPlan, level: number): DeepPlan {
  const r = bpRights(level);
  const copy: DeepPlan = JSON.parse(JSON.stringify(deep));
  if (!r.bestPrice) copy.costing.budgetDepart.forEach((l) => { delete l.best; delete l.bestWhy; });
  if (!r.forecast) delete copy.advanced;
  if (copy.basics) {
    if (!r.compare) copy.basics.statut.comparaison = [];
    if (!r.localAids) copy.basics.aides = copy.basics.aides.filter((a) => a.portee === "national");
    copy.basics.aides = copy.basics.aides.slice(0, r.maxAids);
  }
  return copy;
}
