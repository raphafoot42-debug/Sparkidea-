// Niveau d'un abonné sur l'échelle Spark Idea, pour tout ce qui « monte avec
// le forfait » : fréquence des actus, puissance et mémoire de l'IA.
// Fichier PUR (aucun accès base ni réseau) : serveur ET affichage.
//
// Décidé le 29/11 avec Raphaël : le 19 € reste basique, plus le forfait monte
// plus c'est détaillé, plus l'information arrive vite et plus l'IA est forte.
//   0 = Starter (19 €) et l'essai gratuit  ·  1 = Pro (49 €)
//   2 = Élite (97 € et plus)  ·  3 = VIP (sur mesure à partir de 250 €)

export type TierLevel = 0 | 1 | 2 | 3;

export const TIER_NAMES: Record<TierLevel, string> = { 0: "Starter", 1: "Pro", 2: "Élite", 3: "VIP" };

type RightsUser = {
  plan?: string | null;
  customMonthlyAmount?: number | null;
  subscriptionStatus?: string | null;
  isAdmin?: boolean | null;
};

export function tierLevelFor(user: RightsUser): TierLevel {
  if (user.isAdmin) return 3;
  // Essai gratuit : niveau Starter (décidé le 02/12 avec Raphaël). Il voit
  // toute la valeur du site, mais le PDF et le plan approfondi chiffré restent
  // réservés aux abonnés : il en voit seulement un aperçu verrouillé.
  if (user.subscriptionStatus === "TRIAL") return 0;
  const cents = typeof user.customMonthlyAmount === "number" ? user.customMonthlyAmount : 0;
  if (cents > 0) {
    const euros = Math.floor(cents / 100);
    if (euros >= 250) return 3;
    if (euros >= 97) return 2;
    if (euros >= 49) return 1;
    return 0;
  }
  if (user.plan === "STUDIO") return 2;
  if (user.plan === "PRO") return 1;
  return 0;
}

// --- Actus & règles officielles (lib/news.ts) ---
export type NewsRights = {
  refreshEveryHours: number; // délai minimum entre deux actualisations
  items: number; // nombre d'actus retenues pour le projet
  explain: boolean; // « ce que ça change pour toi », écrit pour le projet
  label: string; // ce qu'on affiche au client
};

export const NEWS_RIGHTS: Record<TierLevel, NewsRights> = {
  0: { refreshEveryHours: 24 * 30, items: 3, explain: false, label: "chaque mois" },
  1: { refreshEveryHours: 24 * 7, items: 5, explain: true, label: "chaque semaine" },
  2: { refreshEveryHours: 24, items: 8, explain: true, label: "chaque jour" },
  3: { refreshEveryHours: 1, items: 10, explain: true, label: "en continu, dès la publication" },
};

// --- IA personnelle (chat du projet) ---
export type AiRights = {
  model: string;
  maxTokens: number;
  historyMessages: number; // messages de la conversation dont l'IA se souvient
  label: string;
};

// Élite et VIP : le modèle le plus puissant (Claude Opus 5.5). Il réfléchit
// avant de répondre, d'où une marge de jetons plus large.
export const AI_RIGHTS: Record<TierLevel, AiRights> = {
  0: { model: "claude-sonnet-4-6", maxTokens: 700, historyMessages: 10, label: "IA standard" },
  1: { model: "claude-sonnet-4-6", maxTokens: 900, historyMessages: 16, label: "IA standard, mémoire plus longue" },
  2: { model: "claude-opus-5-5", maxTokens: 4000, historyMessages: 20, label: "IA la plus puissante (Claude Opus)" },
  3: { model: "claude-opus-5-5", maxTokens: 4000, historyMessages: 30, label: "IA la plus puissante, mémoire maximale" },
};

// --- Choix du modèle de Spark (comme le sélecteur de modèle de Claude) ---
// Décidé le 16/12 avec Raphaël : le client choisit la puissance de Spark,
// et plus le forfait est grand, plus il a de choix. Chaque réponse consomme
// les tokens réellement utilisés (lib/usage.ts) : les limites de chaque
// forfait sont calculées pour que même le mode le plus cher reste rentable.
//   rapide   = Claude Haiku 5.5  (tous les forfaits ; réponses courtes et vives)
//   standard = Claude Sonnet 4.6 (tous les forfaits)
//   puissant = Claude Opus 5.5   (dès l'Élite)
export type SparkMode = "rapide" | "standard" | "puissant";

// Noms officiels des modèles (plus clair et plus pro qu'un surnom), avec
// leur niveau de puissance et de vitesse sur 3.
export const SPARK_MODES: {
  id: SparkMode;
  name: string;
  tag: string;
  description: string;
  power: 1 | 2 | 3;
  speed: 1 | 2 | 3;
  minTier: TierLevel;
}[] = [
  { id: "rapide", name: "Claude Haiku 5.5", tag: "Rapide", description: "Réponses immédiates pour les questions simples et le quotidien", power: 1, speed: 3, minTier: 0 },
  { id: "standard", name: "Claude Sonnet 4.6", tag: "Équilibré", description: "Le bon équilibre pour avancer sur ton projet, analyses et conseils", power: 2, speed: 2, minTier: 0 },
  { id: "puissant", name: "Claude Opus 5.5", tag: "Le plus puissant", description: "Raisonnement approfondi pour tes décisions importantes : chiffres, stratégie, montage", power: 3, speed: 1, minTier: 2 },
];

const MODE_MODEL: Record<SparkMode, string> = {
  rapide: "claude-haiku-5-5",
  standard: "claude-sonnet-4-6",
  puissant: "claude-opus-5-5",
};

export function defaultSparkMode(level: TierLevel): SparkMode {
  return level >= 2 ? "puissant" : "standard";
}

export function allowedSparkModes(level: TierLevel): SparkMode[] {
  return SPARK_MODES.filter((m) => level >= m.minTier).map((m) => m.id);
}

// Modèle et longueur de réponse pour un mode demandé. Un mode non permis par
// le forfait retombe sur le mode par défaut du forfait (jamais plus cher).
export function aiRightsForMode(level: TierLevel, requested: string | null | undefined): AiRights & { mode: SparkMode } {
  const base = AI_RIGHTS[level];
  const mode: SparkMode =
    requested === "rapide" || requested === "standard" || requested === "puissant"
      ? allowedSparkModes(level).includes(requested)
        ? requested
        : defaultSparkMode(level)
      : defaultSparkMode(level);
  // Haiku 5.5 et Opus 5.5 réfléchissent avant d'écrire : marge de jetons plus large.
  const maxTokens = mode === "puissant" ? 4000 : mode === "rapide" ? 2500 : Math.max(base.maxTokens, level >= 2 ? 1500 : base.maxTokens);
  return { ...base, model: MODE_MODEL[mode], maxTokens, mode };
}

// --- Plan approfondi (lib/ai/deep-plan.ts) ---
// Starter : le plan de base, complet, suffit pour se lancer ; le plan
// approfondi s'y ajoute à partir de Pro, plus complet et plus puissant ensuite.
// preview : Starter et essai voient la LISTE des postes de leur budget, montants
// verrouillés (préparée une fois, débloquée tout de suite s'ils passent à Pro).
export type DeepRights = { available: boolean; preview: boolean; advanced: boolean; model: string; regenerateEveryDays: number };

export const DEEP_RIGHTS: Record<TierLevel, DeepRights> = {
  0: { available: true, preview: false, advanced: false, model: "claude-sonnet-4-6", regenerateEveryDays: 30 }, // Starter : Business plan inclus depuis le 23/12
  1: { available: true, preview: false, advanced: false, model: "claude-sonnet-4-6", regenerateEveryDays: 30 },
  2: { available: true, preview: false, advanced: true, model: "claude-opus-5-5", regenerateEveryDays: 7 },
  3: { available: true, preview: false, advanced: true, model: "claude-opus-5-5", regenerateEveryDays: 1 },
};

// Une nouvelle version est permise si aucune n'existe, si le forfait a monté
// depuis (le client débloque plus), ou une fois le délai passé.
export function nextDeepPlanAt(
  existing: { level: number; generatedAt: string } | null | undefined,
  level: TierLevel
): Date | null {
  if (!existing || existing.level < level) return null;
  const next = new Date(new Date(existing.generatedAt).getTime() + DEEP_RIGHTS[level].regenerateEveryDays * 86400000);
  return next.getTime() > Date.now() ? next : null;
}

// Avant d'envoyer un plan au NAVIGATEUR : on retire le plan approfondi chiffré
// si le forfait n'y donne pas droit (Starter, essai). Sinon il partirait dans
// le code de la page, lisible par quelqu'un qui sait regarder la source.
export function schemaForClient<T extends object>(schema: T, level: TierLevel): T {
  if (DEEP_RIGHTS[level].available) return schema;
  const copy = { ...schema } as T & { deep?: unknown };
  delete copy.deep;
  return copy;
}
