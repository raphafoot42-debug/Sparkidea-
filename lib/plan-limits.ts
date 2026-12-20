// Source unique de vérité pour les 3 forfaits (19€ / 49€ / 97€).
// Tout le reste du code (API + UI) doit lire ces constantes plutôt que
// dupliquer des chiffres en dur — sinon les forfaits finissent par
// diverger entre deux endroits (c'était déjà le cas avant ce fichier —
// et encore le cas sur la page /pricing jusqu'à ce qu'on la fasse lire
// cette constante directement).
//
// Tokens IA par mois, TOUT SPARK CONFONDU (chat du projet, chat des actions,
// fiches du plan…) : un seul compteur, voir lib/usage.ts. Un token, c'est
// un petit morceau de texte (environ 3/4 de mot) : on compte tout ce que
// Spark lit (ta question, ton projet, la conversation) et tout ce qu'il
// écrit, exactement comme le facture Anthropic (lib/ai-usage.ts).
//
// Passé des messages aux tokens le 19/12 avec Raphaël, à bénéfice égal :
// les anciennes limites (200 / 500 / 600 messages) coûtaient au plus environ
// 5 / 13 / 36 $ d'IA par mois. Au prix d'Anthropic (Sonnet 4.6 : 3 $ / 15 $,
// Opus 5.5 : 4 $ / 20 $ par million de tokens lus / écrits), ces budgets
// donnent 1 / 2,5 / 4,9 millions de tokens. Sur mesure : 50 000 tokens par
// euro (lib/custom-plan.ts), soit exactement ces trois paliers à 19, 49 et
// 97 €. Le mode essai (TRIAL_TOKEN_LIMIT, lib/trial.ts) est à part.
export const AI_TOKEN_LIMITS = { STARTER: 1_000_000, PRO: 2_500_000, STUDIO: 4_900_000 } as const;

// « 1 million », « 2,5 millions », « 80 000 ».
export function formatTokens(n: number, lang: "fr" | "en" = "fr"): string {
  if (n >= 1_000_000) {
    const m = Math.round((n / 1_000_000) * 100) / 100;
    if (lang === "en") return `${m.toLocaleString("en-GB")} million`;
    return `${m.toLocaleString("fr-FR")} million${m >= 2 ? "s" : ""}`;
  }
  return n.toLocaleString(lang === "en" ? "en-GB" : "fr-FR");
}

// Version courte pour les compteurs : « 1,2 M », « 850 k ».
export function formatTokensShort(n: number): string {
  if (n >= 1_000_000) return `${(Math.round(n / 100_000) / 10).toLocaleString("fr-FR")} M`;
  if (n >= 1_000) return `${Math.round(n / 1_000).toLocaleString("fr-FR")} k`;
  return String(Math.max(0, Math.round(n)));
}

export function tokensPerMonthLabel(perMonth: number): string {
  return `${formatTokens(perMonth)}${perMonth >= 1_000_000 ? " de" : ""} tokens par mois avec Spark`;
}
export type PlanKey = keyof typeof AI_TOKEN_LIMITS;

// Nombre maximum de projets ("idées") actifs conservés par forfait.
export const MAX_IDEAS: Record<PlanKey, number> = { STARTER: 1, PRO: 5, STUDIO: 15 };

// Suivi dans le temps (check-ins, historique, plan qui s'ajuste) : exclusif
// au forfait le plus cher, contrairement à STARTER et PRO.
export const HAS_TRACKING: Record<PlanKey, boolean> = { STARTER: false, PRO: false, STUDIO: true };

// Export PDF : disponible sur PRO et STUDIO, pas sur STARTER.
export const HAS_PDF_EXPORT: Record<PlanKey, boolean> = { STARTER: false, PRO: true, STUDIO: true };

// Repli sûr si la valeur stockée en base n'est pas une des 3 attendues
// (le champ `plan` est un String? en Prisma, pas un enum natif — voir schema.prisma).
export function toPlanKey(plan: string | null | undefined): PlanKey {
  if (plan === "PRO" || plan === "STUDIO") return plan;
  return "STARTER";
}

export function startOfCurrentMonth(): Date {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Export PDF effectif pour un utilisateur, selon le forfait payé.
export function canExportPdf(user: { plan: string | null | undefined; subscriptionStatus: string }): boolean {
  // Essai gratuit : pas de PDF (réservé aux abonnés Pro et plus, décidé le
  // 02/12 avec Raphaël) — le dossier pour la banque est une raison de payer.
  if (user.subscriptionStatus === "TRIAL") return false;
  return HAS_PDF_EXPORT[toPlanKey(user.plan)];
}

// ---------------------------------------------------------------------------
// Prix affichés et facturation (mensuel / annuel).
// Source unique pour la page /pricing ET la page d'accueil. Les montants
// ci-dessous sont ceux AFFICHÉS : le vrai montant débité vient du Price ID
// Stripe correspondant (lib/stripe.ts) — les deux doivent rester alignés.
// Annuel = facturé en une seule fois par an, à un tarif réduit (prix réels
// créés dans Stripe : 12,99 / 29,99 / 69,99 € par mois, soit 155,88 / 359,88 /
// 839,88 € par an).
// ---------------------------------------------------------------------------
export type BillingInterval = "monthly" | "yearly";

export const PLAN_PRICES: Record<PlanKey, { monthly: number; yearly: number }> = {
  STARTER: { monthly: 19, yearly: 155.88 },
  PRO: { monthly: 49, yearly: 359.88 },
  STUDIO: { monthly: 97, yearly: 839.88 },
};

// Plus forte réduction annuelle parmi les forfaits, en % (pour l'étiquette du
// bouton "Annuel"). Calculée à partir des prix ci-dessus : si tu changes un
// prix, l'étiquette suit toute seule.
export function maxYearlyDiscountPercent(): number {
  return Math.round(
    Math.max(
      ...(Object.keys(PLAN_PRICES) as PlanKey[]).map((key) => {
        const { monthly, yearly } = PLAN_PRICES[key];
        return (1 - yearly / (monthly * 12)) * 100;
      })
    )
  );
}

export function yearlySavings(plan: PlanKey): number {
  const { monthly, yearly } = PLAN_PRICES[plan];
  return Math.round((monthly * 12 - yearly) * 100) / 100;
}

export function yearlyPerMonth(plan: PlanKey): number {
  return Math.round((PLAN_PRICES[plan].yearly / 12) * 100) / 100;
}

export function formatEuro(amount: number): string {
  return Number.isInteger(amount)
    ? `${amount} €`
    : `${amount.toFixed(2).replace(".", ",")} €`;
}

export const PLAN_CATALOG: Record<
  PlanKey,
  {
    name: string;
    tagline: string;
    features: string[];
    highlight: boolean;
    // Badge au-dessus de la carte (null = aucun).
    badge: string | null;
    // « Pour qui » : mis en avant en haut de la carte. Uniquement des usages
    // que le forfait permet vraiment (un compte, plusieurs projets).
    forWho: string;
  }
> = {
  STARTER: {
    name: "Starter",
    tagline: "Pour lancer et tester un projet de A à Z",
    highlight: false,
    badge: null,
    forWho: "Toi et ton idée : tout pour passer de l'idée au lancement.",
    features: [
      `${MAX_IDEAS.STARTER} idée active`,
      "Schéma complet + carte mentale interactive",
      "Espace Concurrence : les entreprises installées autour de toi, sur une vraie carte, classées par niveau de menace (annuaire officiel, liste mise à jour chaque mois)",
      "Idées de Spark pour te démarquer de tes concurrents, à ajouter à ton plan",
      "Ton marché en chiffres : habitants, et concurrence comparée à la moyenne du département (INSEE)",
      "Actus & règles officielles pour ton entreprise, chaque mois",
      "Actions guidées chaque jour",
      tokensPerMonthLabel(AI_TOKEN_LIMITS.STARTER),
      "Spark au choix avec Claude Haiku 5.5 (rapide) ou Claude Sonnet 4.6 (équilibré) · photos, dictée vocale, réponses à copier, écouter, télécharger ou partager",
    ],
  },
  PRO: {
    name: "Pro",
    tagline: "Pour les créateurs sérieux ou multi-projets",
    highlight: true,
    badge: "Recommandé",
    forWho: `Toi et ton associé : jusqu'à ${MAX_IDEAS.PRO} projets, et un dossier PDF à montrer à la banque.`,
    features: [
      `Jusqu'à ${MAX_IDEAS.PRO} idées actives`,
      "Tout le forfait Starter",
      tokensPerMonthLabel(AI_TOKEN_LIMITS.PRO),
      "Spark avec une mémoire plus longue de tes conversations",
      "Plan approfondi : budget de départ, charges et seuil de rentabilité",
      "Export PDF du dossier complet",
      "✨ « Du nouveau pour ton projet » sur ton tableau de bord : nouveaux concurrents (vérifiés chaque mois), nouvelles règles et aides qui te concernent",
      "Annonces officielles chez tes concurrents : difficultés, ventes de fonds, fermetures (BODACC)",
      "Fiche de chaque concurrent lue par Spark : ce qu'il propose et ce qui le distingue",
      "Actus chaque semaine + ce que chaque règle change pour toi",
    ],
  },
  STUDIO: {
    name: "Élite",
    tagline: "Pour les serial-entrepreneurs et studios",
    highlight: false,
    badge: "Le plus complet",
    forWho: `Toi et ton entourage : jusqu'à ${MAX_IDEAS.STUDIO} projets sur un seul compte. Le tien, celui de ton frère, de tes potes… chacun avec son plan, ses actions et son suivi.`,
    features: [
      `Jusqu'à ${MAX_IDEAS.STUDIO} idées actives`,
      "Tout le forfait Pro",
      tokensPerMonthLabel(AI_TOKEN_LIMITS.STUDIO),
      "Plan approfondi complet : prévisionnel 12 mois, statut juridique, démarches",
      "✨ Alertes « Du nouveau pour ton projet » en haut de ton tableau de bord : concurrents vérifiés toutes les 2 semaines, règles et aides chaque jour",
      "Spark connaît les annonces officielles de tes concurrents",
      "Les points faibles de chaque concurrent, relevés dans les avis publics",
      "Suivi dans le temps + historique des versions",
      "Actus chaque jour + Spark avec Claude Opus 5.5, le modèle le plus puissant, en plus de Haiku et Sonnet",
      "Accès prioritaire aux fonctionnalités",
    ],
  },
};

// ---------------------------------------------------------------------------
// Version anglaise (bouton FR / EN des pages publiques). Mêmes chiffres, même
// structure : seul le texte change.
// ---------------------------------------------------------------------------
export function tokensPerMonthLabelEn(perMonth: number): string {
  return `${formatTokens(perMonth, "en")} tokens a month with Spark`;
}

export const PLAN_CATALOG_EN: typeof PLAN_CATALOG = {
  STARTER: {
    name: "Starter",
    tagline: "To launch and test one project from A to Z",
    highlight: false,
    badge: null,
    forWho: "You and your idea: everything to go from idea to launch.",
    features: [
      `${MAX_IDEAS.STARTER} active idea`,
      "Full plan + interactive mind map",
      "Competition space: the businesses set up around you, on a real map, ranked by threat level (official French business register, list updated every month)",
      "Spark's ideas to stand out from your competitors, to add to your plan",
      "Your market in figures: population, and competition compared with the département average (INSEE)",
      "Official news & rules for your business, every month",
      "Guided daily quests",
      tokensPerMonthLabelEn(AI_TOKEN_LIMITS.STARTER),
      "Spark with Claude Haiku 5.5 (fast) or Claude Sonnet 4.6 (balanced), your choice · photos, voice dictation, answers to copy, listen to, download or share",
    ],
  },
  PRO: {
    name: "Pro",
    tagline: "For serious founders and multi-project builders",
    highlight: true,
    badge: "Recommended",
    forWho: `You and your partner: up to ${MAX_IDEAS.PRO} projects, and a PDF file to show your bank.`,
    features: [
      `Up to ${MAX_IDEAS.PRO} active ideas`,
      "Everything in Starter",
      tokensPerMonthLabelEn(AI_TOKEN_LIMITS.PRO),
      "Spark with a longer memory of your conversations",
      "In-depth plan: startup budget, running costs and break-even point",
      "PDF export of the full file",
      "✨ “What's new for your project” on your dashboard: new competitors (checked every month), new rules and grants that concern you",
      "Official notices about your competitors: difficulties, business sales, closures (BODACC)",
      "A profile of each competitor read by Spark: what they offer and what sets them apart",
      "Weekly news + what each rule changes for you",
    ],
  },
  STUDIO: {
    name: "Élite",
    tagline: "For serial entrepreneurs and studios",
    highlight: false,
    badge: "Most complete",
    forWho: `You and the people around you: up to ${MAX_IDEAS.STUDIO} projects on one account. Yours, your brother's, your friends'… each with its own plan, quests and follow-up.`,
    features: [
      `Up to ${MAX_IDEAS.STUDIO} active ideas`,
      "Everything in Pro",
      tokensPerMonthLabelEn(AI_TOKEN_LIMITS.STUDIO),
      "Full in-depth plan: 12-month forecast, legal status, paperwork",
      "✨ “What's new for your project” alerts at the top of your dashboard: competitors checked every 2 weeks, rules and grants every day",
      "Spark knows the official notices about your competitors",
      "Each competitor's weak points, taken from public reviews",
      "Tracking over time + version history",
      "Daily news + Spark with Claude Opus 5.5, the most powerful model, on top of Haiku and Sonnet",
      "Priority access to features",
    ],
  },
};

export function planCatalogFor(lang: "fr" | "en"): typeof PLAN_CATALOG {
  return lang === "en" ? PLAN_CATALOG_EN : PLAN_CATALOG;
}
