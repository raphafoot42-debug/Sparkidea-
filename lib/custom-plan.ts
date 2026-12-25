// Abonnement « Choisis ton prix » (sur mesure).
// Fichier PUR (aucun accès base ni réseau) : utilisable côté serveur ET dans
// la page /sur-mesure, pour que le client voie exactement ce que le serveur
// appliquera. Le serveur recalcule toujours tout à partir du montant : on ne
// fait jamais confiance à un prix ou à une limite envoyés par le navigateur.
//
// Règles décidées le 23/11/2026 (voir PLAN-SAMEDI.md, décisions D1 et D2),
// tokens revus le 25/12 :
// - montant M entier, entre 19 € et 500 € par mois ;
// - niveau : M ≥ 97 → Élite, M ≥ 49 → Pro, sinon Starter ;
// - tokens IA/mois (25/12, voir customTokensPerMonth) : M × 27 500, un seul
//   tarif par euro calé sur le pire cas Opus/Fable (marge garantie 45 % à
//   97 € et au-delà, comme les forfaits fixes — voir lib/plan-limits.ts).
//   En dessous de 97 €, le pire cas réel reste Sonnet (moins cher), donc la
//   marge y est plus large que les 45 % ; pour un montant tout en bas de
//   l'échelle (proche de 19 €), ça donne un peu moins de tokens que le
//   forfait fixe Starter au même prix — un client dans ce cas a intérêt à
//   prendre Starter plutôt que le sur mesure.
// - projets = palier du niveau + 1 par tranche de 20 € au-dessus de 97 €,
//   plafonné à 30 ;
// - annuel : on paie 9 mois pour 12 (3 mois offerts), mêmes droits.

import {
  HAS_PDF_EXPORT,
  HAS_TRACKING,
  MAX_IDEAS,
  PLAN_CATALOG,
  AI_TOKEN_LIMITS,
  formatTokens,
  type BillingInterval,
  type PlanKey,
} from "./plan-limits";

export const CUSTOM_MIN_EUROS = 19;
export const CUSTOM_MAX_EUROS = 500;
export const CUSTOM_DEFAULT_EUROS = 39;
export const CUSTOM_ANNUAL_PAID_MONTHS = 9;
export const CUSTOM_ANNUAL_FREE_MONTHS = 12 - CUSTOM_ANNUAL_PAID_MONTHS;
export const CUSTOM_TOKENS_PER_EURO = 27_500;
export const CUSTOM_MAX_IDEAS = 15; // 23/12 : 15 projets au plus, VIP compris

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

export function customTokensPerMonth(euros: number): number {
  // Chaque euro ajoute 27 500 tokens : payer 1 € de plus donne toujours plus
  // (marge garantie, voir lib/plan-limits.ts et le commentaire en haut de ce fichier).
  return euros * CUSTOM_TOKENS_PER_EURO;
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
  tierName: string;
  tokensPerMonth: number;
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
    tierName: tierFor(euros).name,
    tokensPerMonth: customTokensPerMonth(euros),
    maxIdeas: customMaxIdeas(euros),
    pdfExport: HAS_PDF_EXPORT[level],
    tracking: HAS_TRACKING[level],
    chargeCents: customChargeCents(euros, interval),
    fullYearCents: euros * 100 * 12,
  };
}

// ---------------------------------------------------------------------------
// Échelle des paliers « Choisis ton prix » (revue avec Raphaël le 29/11) :
// chaque palier AJOUTE ses avantages à ceux des paliers précédents, et chaque
// avantage décrit ce que le client obtient concrètement. Au-delà du forfait
// Élite (97 €), il débloque des fonctions qu'AUCUN forfait fixe n'a : la
// veille de sa concurrence (lib/market-watch.ts) jusqu'au niveau VIP.
// Plus de visio avec le fondateur (Raphaël n'en veut pas).
//
// ⚠️ Les avantages marqués `human: true` sont des engagements humains de
// Raphaël (support) : ils ne sont pas automatisés, il doit les tenir.
// Tout le reste est réellement fourni par le site.
// ---------------------------------------------------------------------------
export type CustomTier = {
  minEuros: number;
  name: string;
  tagline: string;
  perks: { text: string; human?: boolean }[];
};

export const CUSTOM_TIERS: CustomTier[] = [
  {
    minEuros: 19,
    name: "Starter",
    tagline: "L'essentiel pour lancer ton projet",
    perks: [
      { text: "Ton plan complet débloqué : chaque fiche avec toutes ses étapes détaillées, et ta carte mentale interactive" },
      { text: "Des actions concrètes chaque jour, côté marketing et côté technique, dans l'ordre réel où il faut agir" },
      {
        text: `Spark, qui connaît ton projet et répond à toute heure (au moins ${formatTokens(AI_TOKEN_LIMITS.STARTER)} de tokens par mois)`,
      },
      { text: "Ton espace Concurrence : les entreprises installées autour de toi sur une vraie carte, classées par niveau de menace, tirées de l'annuaire officiel et mises à jour chaque mois" },
      { text: "Des idées de Spark pour te démarquer de tes concurrents, à ajouter à ton plan et à tes actions" },
      { text: "Actus & règles : les nouvelles règles, aides et obligations officielles qui concernent ton entreprise, chaque mois" },
    ],
  },
  {
    minEuros: 49,
    name: "Pro",
    tagline: "Monter un dossier sérieux",
    perks: [
      { text: "Business plan : le chiffrage de ton projet, budget de départ poste par poste, charges mensuelles et seuil de rentabilité" },
      { text: "Export PDF de ton dossier complet, à montrer à ta banque, à un associé ou à un conseiller" },
      { text: `Jusqu'à ${MAX_IDEAS.PRO} projets en parallèle, pour comparer plusieurs pistes avant de choisir` },
      { text: `Au moins ${formatTokens(AI_TOKEN_LIMITS.PRO)} de tokens avec Spark par mois` },
      { text: "« Du nouveau pour ton projet » sur ton tableau de bord : les nouveaux concurrents déclarés près de chez toi (vérifiés chaque mois) et les nouvelles règles et aides qui te concernent" },
      { text: "La fiche de chaque concurrent lue par Spark sur ses pages publiques : ce qu'il propose et ce qui le distingue" },
      { text: "Tes actus chaque semaine, avec ce que chaque nouvelle règle change concrètement pour ton projet" },
      { text: "Spark se souvient de plus de ta conversation" },
    ],
  },
  {
    minEuros: 97,
    name: "Élite",
    tagline: "Piloter tes projets dans la durée",
    perks: [
      { text: "Alertes « Du nouveau pour ton projet » bien visibles en haut de ton tableau de bord : concurrents vérifiés toutes les 2 semaines, règles et aides chaque jour, sans rien avoir à cliquer" },
      { text: "Suivi dans le temps : tu notes tes avancées et ton chiffre, ton plan s'ajuste, l'historique de chaque version est gardé" },
      {
        text: `Jusqu'à ${MAX_IDEAS.STUDIO} projets actifs et au moins ${formatTokens(AI_TOKEN_LIMITS.STUDIO)} de tokens avec Spark par mois`,
      },
      { text: "Business plan complet : prévisionnel sur 12 mois, statut juridique conseillé comparé aux autres, démarches dans l'ordre avec délais et coûts" },
      { text: "Spark en version la plus puissante (Claude Opus) pour tes questions les plus complexes, avec une mémoire encore plus longue" },
      { text: "Les points faibles de chaque concurrent, relevés dans ses avis publics" },
      { text: "Tes actus chaque jour : tu apprends les changements dès le lendemain" },
      { text: "Accès prioritaire aux nouvelles fonctionnalités" },
    ],
  },
  {
    minEuros: 150,
    name: "Veille",
    tagline: "Garder un œil sur ton marché",
    perks: [
      { text: "Veille de ta concurrence chaque semaine, automatique, depuis l'annuaire officiel des entreprises" },
      { text: "Alertes par e-mail, même si tu ne te connectes pas : nouveau concurrent près de chez toi, nouvelle règle, nouvelle aide ou obligation qui te concerne" },
      { text: "Support prioritaire par email : réponse sous 48 h ouvrées", human: true },
      { text: "Plus de tokens et de projets que le forfait Élite, proportionnels à ton montant" },
    ],
  },
  {
    minEuros: 250,
    name: "VIP",
    tagline: "Tout savoir, et le savoir en premier",
    perks: [
      { text: "Veille chaque semaine avec alerte par e-mail : tu sais très vite quand un concurrent s'installe près de chez toi" },
      { text: "Zone élargie : ta concurrence dans tout ton département, pas seulement dans ta ville" },
      { text: "Spark connaît chaque concurrent trouvé, par son nom et son adresse, et t'aide à te positionner face à eux" },
      { text: "« Comment la battre » : pour chaque concurrent, la stratégie de Spark adaptée à ton projet" },
      { text: "Les actus officielles en continu, dès leur publication : tu les as avant tout le monde" },
      { text: "Spark connaît aussi ces actus et s'en sert pour répondre à tes questions, avec sa mémoire maximale" },
    ],
  },
];

export function tierIndexFor(euros: number): number {
  let index = 0;
  CUSTOM_TIERS.forEach((tier, i) => {
    if (euros >= tier.minEuros) index = i;
  });
  return index;
}

export function tierFor(euros: number): CustomTier {
  return CUSTOM_TIERS[tierIndexFor(euros)];
}

// Ce que le montant apporte EN PLUS du forfait Élite à 97 € (affiché dès
// que le client dépasse 97 €), pour qu'il voie concrètement la différence.
export function extrasBeyondElite(euros: number): string[] {
  if (euros <= 97) return [];
  const extras: string[] = [];
  const moreTokens = customTokensPerMonth(euros) - AI_TOKEN_LIMITS.STUDIO;
  const moreIdeas = customMaxIdeas(euros) - MAX_IDEAS.STUDIO;
  if (moreTokens > 0) extras.push(`+${formatTokens(moreTokens)}${moreTokens >= 1_000_000 ? " de" : ""} tokens avec Spark par mois`);
  if (moreIdeas > 0) extras.push(`+${moreIdeas} projet${moreIdeas > 1 ? "s" : ""} actif${moreIdeas > 1 ? "s" : ""}`);
  CUSTOM_TIERS.filter((t) => t.minEuros > 97 && euros >= t.minEuros).forEach((t) =>
    t.perks.filter((p) => !p.text.startsWith("Plus de tokens")).forEach((p) => extras.push(p.text))
  );
  return extras;
}

// Conseil honnête : si le palier suivant est à 15 € ou moins (ou à 30 € au-
// delà d'Élite, où les écarts sont plus grands), on le signale.
export function nextTierHint(euros: number): { targetEuros: number; deltaEuros: number; levelName: string; adds: string } | null {
  const next = CUSTOM_TIERS.find((t) => t.minEuros > euros);
  if (!next) return null;
  const delta = next.minEuros - euros;
  if (delta > (euros >= 97 ? 30 : 15)) return null;
  return { targetEuros: next.minEuros, deltaEuros: delta, levelName: next.name, adds: next.perks.map((p) => p.text).join(" · ") };
}

// Aux montants exacts des forfaits fixes, le forfait fixe annuel est plus
// avantageux que le sur-mesure annuel : on le dit au client.
export function matchingFixedPlan(euros: number): PlanKey | null {
  const match = TIER_THRESHOLDS.find((t) => t.minEuros === euros);
  return match ? match.key : null;
}
