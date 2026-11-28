// Recommandation HONNÊTE de forfait, affichée dans le panneau « Avis Spark
// Idea » du résultat gratuit. Règles simples et explicables (aucun appel IA,
// aucun coût) : on ne recommande jamais le plus cher par défaut, et chaque
// raison correspond à une fonction qui existe vraiment aujourd'hui.

import { MAX_IDEAS, PLAN_CATALOG, QUEST_CHAT_MESSAGE_LIMITS, type PlanKey } from "./plan-limits";

export type PlanRecommendation = {
  plan: PlanKey;
  planName: string;
  why: string; // pourquoi ce forfait pour CE projet
  gains: string[]; // ce que le client y gagne concrètement
};

const PHYSICAL =
  /(?:^|[^a-zà-ÿ])(magasin|boutique|local|commerce|restaurant|resto|bar|caf[ée]|salon|atelier|cabinet|franchise|food ?truck|h[ôo]tel|g[îi]te|garage|librairie|boulangerie|[ée]picerie|pharmacie|institut)(?=$|[^a-zà-ÿ])/i;
const FUNDING = /(?:^|[^a-zà-ÿ])(emprunt|banque|financement|investisseur|lev[ée]e de fonds|apport)(?=$|[^a-zà-ÿ])/i;
const MULTI = /(?:^|[^a-zà-ÿ])(plusieurs (projets|id[ée]es|activit[ée]s|boutiques|magasins)|studio|agence|incubateur|portefeuille)(?=$|[^a-zà-ÿ])/i;

export function recommendPlan(input: { rawInput: string; overallScore?: number }): PlanRecommendation {
  const text = input.rawInput || "";

  if (MULTI.test(text)) {
    return build("STUDIO", "Tu veux mener plusieurs projets de front : il te faut de la place pour les comparer et un suivi dans le temps.", [
      `Jusqu'à ${MAX_IDEAS.STUDIO} projets actifs, chacun avec son plan et ses quêtes`,
      "Suivi dans le temps et historique des versions de chaque projet",
      `${QUEST_CHAT_MESSAGE_LIMITS.STUDIO.toLocaleString("fr-FR")} messages par mois avec ton IA personnelle`,
    ]);
  }

  if (PHYSICAL.test(text) || FUNDING.test(text)) {
    return build(
      "PRO",
      "Ton projet demande un vrai dossier : budget à chiffrer, démarches, et souvent une banque ou un associé à convaincre.",
      [
        "Export PDF de ton dossier complet, à montrer à ta banque ou à un associé",
        `${QUEST_CHAT_MESSAGE_LIMITS.PRO.toLocaleString("fr-FR")} messages par mois avec ton IA qui connaît ton projet, pour préparer chaque démarche`,
        `Jusqu'à ${MAX_IDEAS.PRO} projets pour comparer plusieurs pistes (lieux, formules, budgets)`,
      ]
    );
  }

  return build("STARTER", "Ton projet peut démarrer simplement : l'essentiel est d'avancer chaque jour avec un plan clair.", [
    "Ton plan complet et ta carte mentale, débloqués",
    "Des quêtes concrètes chaque jour, marketing et technique",
    `${QUEST_CHAT_MESSAGE_LIMITS.STARTER.toLocaleString("fr-FR")} messages par mois avec ton IA personnelle`,
  ]);
}

function build(plan: PlanKey, why: string, gains: string[]): PlanRecommendation {
  return { plan, planName: PLAN_CATALOG[plan].name, why, gains };
}
