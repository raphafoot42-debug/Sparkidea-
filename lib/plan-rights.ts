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
  0: { refreshEveryHours: 24 * 30, items: 4, explain: false, label: "chaque mois" },
  1: { refreshEveryHours: 24 * 7, items: 6, explain: true, label: "chaque semaine" },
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
//   standard = Claude Sonnet 5.5 (tous les forfaits ; 25/12 : remplace Sonnet 4.6,
//              plus récent et moins cher)
//   puissant = Claude Opus 5.5   (dès l'Élite)
//   avance   = Claude Fable 5.2  (VIP, 25/12 : le plus avancé d'Anthropic ; il
//              coûte le double d'Opus, donc il compte double dans les tokens)
export type SparkMode = "rapide" | "standard" | "puissant" | "avance";

// Noms officiels des modèles (plus clair et plus pro qu'un surnom), avec
// leur niveau de puissance et de vitesse sur 3.
// 25/12 : SPARK_CHAT_MODES = les 4 modèles de Spark en pleine page.
// SPARK_MODES = les 3 modèles des autres chats (carte, actions), sans Fable :
// ces écrans ne connaissent pas Fable et partagent le même réglage enregistré.
export const SPARK_CHAT_MODES: {
  id: SparkMode;
  name: string;
  tag: string;
  description: string;
  tagEn: string;
  descriptionEn: string;
  power: 1 | 2 | 3;
  speed: 1 | 2 | 3;
  minTier: TierLevel;
}[] = [
  { id: "rapide", name: "Claude Haiku 5.5", tag: "Rapide", description: "Réponses immédiates pour les questions simples et le quotidien", tagEn: "Fast", descriptionEn: "Instant answers for simple, everyday questions", power: 1, speed: 3, minTier: 0 },
  { id: "standard", name: "Claude Sonnet 5.5", tag: "Équilibré", description: "Le bon équilibre pour avancer sur ton projet, analyses et conseils", tagEn: "Balanced", descriptionEn: "The right balance to move your project forward, analysis and advice", power: 2, speed: 2, minTier: 0 },
  // 25/12 : « Puissant » et non plus « Le plus puissant », Fable 5.2 étant au-dessus.
  { id: "puissant", name: "Claude Opus 5.5", tag: "Puissant", description: "Raisonnement approfondi pour tes décisions importantes : chiffres, stratégie, montage", tagEn: "Powerful", descriptionEn: "Deep reasoning for your important decisions: figures, strategy, set-up", power: 3, speed: 1, minTier: 2 },
  { id: "avance", name: "Claude Fable 5.2", tag: "Le plus avancé", description: "Le modèle le plus avancé d'Anthropic, pour les dossiers les plus complexes. Compte double.", tagEn: "Most advanced", descriptionEn: "Anthropic's most advanced model, for the most complex cases. Counts double.", power: 3, speed: 1, minTier: 3 },
];
export const SPARK_MODES = SPARK_CHAT_MODES.filter((m) => m.id !== "avance");

// Chat de la carte du projet (app/api/chat) : modèles inchangés.
const MODE_MODEL: Record<SparkMode, string> = {
  rapide: "claude-haiku-5-5",
  standard: "claude-sonnet-4-6",
  puissant: "claude-opus-5-5",
  avance: "claude-opus-5-5",
};

export function defaultSparkMode(level: TierLevel): SparkMode {
  return level >= 2 ? "puissant" : "standard";
}

export function allowedSparkModes(level: TierLevel): SparkMode[] {
  return SPARK_MODES.filter((m) => level >= m.minTier).map((m) => m.id);
}

/** Modèles de Spark en pleine page (avec Fable 5.2 en VIP). */
export function allowedSparkChatModes(level: TierLevel): SparkMode[] {
  return SPARK_CHAT_MODES.filter((m) => level >= m.minTier).map((m) => m.id);
}

// Modèle et longueur de réponse pour un mode demandé. Un mode non permis par
// le forfait retombe sur le mode par défaut du forfait (jamais plus cher).
export function aiRightsForMode(level: TierLevel, requested: string | null | undefined): AiRights & { mode: SparkMode } {
  const base = AI_RIGHTS[level];
  const mode: SparkMode =
    requested === "rapide" || requested === "standard" || requested === "puissant" || requested === "avance"
      ? allowedSparkModes(level).includes(requested)
        ? requested
        : defaultSparkMode(level)
      : defaultSparkMode(level);
  // Haiku 5.5 et Opus 5.5 réfléchissent avant d'écrire : marge de jetons plus large.
  const maxTokens = mode === "puissant" ? 4000 : mode === "rapide" ? 2500 : Math.max(base.maxTokens, level >= 2 ? 1500 : base.maxTokens);
  return { ...base, model: MODE_MODEL[mode], maxTokens, mode };
}

// --- Spark en pleine page (app/api/quests/chat), 25/12 ---
// Les modèles de Spark, la réflexion approfondie et la recherche sur le web.
const SPARK_CHAT_MODEL: Record<SparkMode, string> = {
  rapide: "claude-haiku-5-5",
  standard: "claude-sonnet-5-5",
  puissant: "claude-opus-5-5",
  avance: "claude-fable-5-2",
};

/** Réflexion approfondie et recherche sur le web : dès l'Élite. */
export const SPARK_DEEP_MIN_TIER: TierLevel = 2;
export const SPARK_WEB_MIN_TIER: TierLevel = 2;
/** La recherche sur le web se fait avec Opus 5.5 ou Fable 5.2. */
export function sparkModeSearchesWeb(mode: SparkMode): boolean {
  return mode === "puissant" || mode === "avance";
}
/** Tokens comptés en plus pour chaque recherche (Anthropic facture 1 centime par recherche). */
export const WEB_SEARCH_TOKEN_COST = 1000;

export type SparkChatRights = AiRights & {
  mode: SparkMode;
  // Sonnet 5.5 sans réflexion approfondie : on coupe la réflexion, comme
  // avant avec Sonnet 4.6 (réponse rapide, rien de plus à payer).
  thinkingOff: boolean;
  // Niveau d'effort envoyé à Claude ; absent = celui du modèle par défaut.
  effort: "high" | "xhigh" | null;
  deep: boolean;
  web: boolean;
  // Fable 5.2 coûte le double : ses tokens comptent double.
  weight: number;
};

export function sparkChatRights(
  level: TierLevel,
  requested: string | null | undefined,
  opts: { deep?: boolean; web?: boolean } = {}
): SparkChatRights {
  // Fable 5.2 (VIP) : mêmes réglages de base qu'Opus 5.5, puis son modèle.
  const fable = requested === "avance" && allowedSparkChatModes(level).includes("avance");
  const r = fable ? { ...aiRightsForMode(level, "puissant"), mode: "avance" as SparkMode } : aiRightsForMode(level, requested);
  const deep = !!opts.deep && level >= SPARK_DEEP_MIN_TIER && r.mode !== "rapide";
  const web = !!opts.web && level >= SPARK_WEB_MIN_TIER && sparkModeSearchesWeb(r.mode);
  let maxTokens = r.mode === "avance" ? 8000 : r.maxTokens;
  if (web) maxTokens = Math.max(maxTokens, 8000);
  if (deep) maxTokens = Math.max(maxTokens, 12000);
  const effort = !deep ? null : r.mode === "avance" || r.mode === "standard" ? "xhigh" : "high";
  return {
    ...r,
    model: SPARK_CHAT_MODEL[r.mode],
    maxTokens,
    thinkingOff: r.mode === "standard" && !deep,
    effort,
    deep,
    web,
    weight: r.mode === "avance" ? 2 : 1,
  };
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
