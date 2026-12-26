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
// Revu le 25/12 avec Raphaël : marge garantie d'au moins 45 % du prix,
// même dans le pire cas absolu (tout le quota consommé au tarif le plus
// cher du modèle accessible — Sonnet pour Starter/Pro, Opus pour Élite).
// Starter : 700 000 tokens, pire cas 10,50 € sur 19 € → marge 8,50 €.
// Pro : 1,8 million, pire cas 27 € sur 49 € → marge 22 €.
// Élite : 2,65 millions, pire cas 53 € sur 97 € → marge 44 €.
// Le mode essai (TRIAL_TOKEN_LIMIT, lib/trial.ts) est à part. L'abonnement
// sur mesure (lib/custom-plan.ts) suit la même règle des 45 %, mais avec
// un seul tarif par euro calé sur Opus/Fable (le pire cas aux montants
// élevés) : en dessous de 97 €, la marge y est donc plus large qu'ici,
// jamais plus courte.
export const AI_TOKEN_LIMITS = { STARTER: 700_000, PRO: 1_800_000, STUDIO: 2_650_000 } as const;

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
// Annuel = facturé en une seule fois par an. Remise de 15 % décidée avec
// Raphaël le 26/12 (avant : une remise différente par forfait, 28 à 39 %,
// jugée trop généreuse) — le prix est calculé à la création du paiement
// (app/api/stripe/checkout), donc changer les chiffres ci-dessous suffit,
// aucune fiche tarifaire à recréer chez Stripe.
// ---------------------------------------------------------------------------
export type BillingInterval = "monthly" | "yearly";
const YEARLY_DISCOUNT = 0.15;
function yearlyPriceFor(monthly: number): number {
  return Math.round(monthly * 12 * (1 - YEARLY_DISCOUNT) * 100) / 100;
}

export const PLAN_PRICES: Record<PlanKey, { monthly: number; yearly: number }> = {
  STARTER: { monthly: 19, yearly: yearlyPriceFor(19) },
  PRO: { monthly: 49, yearly: yearlyPriceFor(49) },
  STUDIO: { monthly: 97, yearly: yearlyPriceFor(97) },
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

// « 1 350 € » et non « 1350 € » : espace fine entre les milliers, et espace
// insécable avant € pour que le montant ne soit jamais coupé en fin de ligne.
export function formatEuro(amount: number): string {
  const [int, dec] = (Number.isInteger(amount) ? String(amount) : amount.toFixed(2)).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F");
  return `${dec ? `${grouped},${dec}` : grouped}\u00A0€`;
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
      `${MAX_IDEAS.STARTER} projet`,
      "Ton plan complet : toutes les étapes de chaque fiche, dans le bon ordre, avec les liens officiels",
      "Ta carte du projet interactive",
      "Des actions concrètes chaque jour, marketing et technique",
      "L'analyse de ton projet par Spark : forces, risques et tests à faire",
      "Business plan : ton budget de départ et tes charges du mois, poste par poste, mis à jour chaque mois",
      "3 aides à vérifier pour ton projet, avec où aller",
      "Espace Concurrence : les entreprises installées autour de toi, sur une vraie carte, classées par niveau de menace (annuaire officiel, mis à jour chaque mois)",
      "Idées de Spark pour te démarquer de tes concurrents, à ajouter à ton plan",
      "Ton marché en chiffres : habitants, et concurrence comparée à la moyenne du département (INSEE)",
      "Actus et règles officielles pour ton entreprise, chaque mois, sur ton espace",
      "Ton accueil : ta progression, tes actus et tes tokens d'un coup d'œil",
      "De temps en temps, une action réalisée pour toi par Spark, offerte",
      tokensPerMonthLabel(AI_TOKEN_LIMITS.STARTER),
      "Spark au choix avec Claude Haiku 5.5 (rapide) ou Claude Sonnet 4.6 (équilibré) : photos, dictée vocale, réponses à copier, écouter, télécharger ou partager",
    ],
  },
  PRO: {
    name: "Pro",
    tagline: "Pour les créateurs sérieux ou multi-projets",
    highlight: true,
    badge: "Recommandé",
    forWho: `Toi et ton associé : jusqu'à ${MAX_IDEAS.PRO} projets, et un dossier PDF à montrer à la banque.`,
    features: [
      "Tout le forfait Starter, plus :",
      `Jusqu'à ${MAX_IDEAS.PRO} projets, chacun avec son plan, ses actions et son suivi`,
      tokensPerMonthLabel(AI_TOKEN_LIMITS.PRO),
      "Business plan avec prévisionnel 12 mois, seuil de rentabilité et comparaison des options, mis à jour toutes les 2 semaines",
      "4 aides à vérifier pour ton projet",
      "Export PDF du dossier complet, à montrer à ta banque ou à un associé",
      "« Du nouveau pour ton projet » : nouveaux concurrents (vérifiés chaque mois), nouvelles règles et aides qui te concernent",
      "Annonces officielles chez tes concurrents : difficultés, ventes de fonds, fermetures (BODACC)",
      "Fiche de chaque concurrent lue par Spark : ce qu'il propose et ce qui le distingue",
      "Actus chaque semaine, avec ce que chaque règle change pour toi",
      "Chaque mois, une action réalisée pour toi par Spark, offerte",
      "Spark avec une mémoire plus longue de tes conversations",
    ],
  },
  STUDIO: {
    name: "Élite",
    tagline: "Pour les serial-entrepreneurs et studios",
    highlight: false,
    badge: "Multi-projets",
    forWho: `Toi et ton entourage : jusqu'à ${MAX_IDEAS.STUDIO} projets sur un seul compte. Le tien, celui de ton frère, de tes potes… chacun avec son plan, ses actions et son suivi.`,
    features: [
      "Tout le forfait Pro, plus :",
      `Jusqu'à ${MAX_IDEAS.STUDIO} projets sur un seul compte`,
      tokensPerMonthLabel(AI_TOKEN_LIMITS.STUDIO),
      "Spark s'en occupe : tu choisis une action, Spark prépare tout (mails, fiches, demandes d'aide, comparatifs)",
      "Business plan complet : scénarios, statut juridique conseillé, démarches dans l'ordre, et le meilleur prix trouvé pour chaque achat, mis à jour chaque semaine",
      "6 aides à vérifier pour ton projet",
      "L'analyse de ton projet par Spark en version la plus puissante (Claude Opus 5.5)",
      "Alertes « Du nouveau pour ton projet » en haut de ton espace : concurrents vérifiés toutes les 2 semaines, règles et aides chaque jour",
      "Spark connaît les annonces officielles de tes concurrents",
      "Les points faibles de chaque concurrent, relevés dans les avis publics",
      "Suivi dans le temps : ton plan s'ajuste à tes résultats, chaque version est gardée",
      "Actus chaque jour",
      "Spark avec Claude Opus 5.5, notre modèle le plus puissant, en plus de Haiku et Sonnet",
      "Accès prioritaire aux nouvelles fonctionnalités",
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
      `${MAX_IDEAS.STARTER} project`,
      "Your full plan: every step of every card, in the right order, with official links",
      "Your interactive project map",
      "Concrete actions every day, marketing and technical",
      "Spark's analysis of your project: strengths, risks and tests to run",
      "Business plan: your startup budget and monthly costs, line by line, updated every month",
      "3 grants to check for your project, with where to go",
      "Competition space: the businesses set up around you, on a real map, ranked by threat level (official French business register, updated every month)",
      "Spark's ideas to stand out from your competitors, to add to your plan",
      "Your market in figures: population, and competition compared with the département average (INSEE)",
      "Official news and rules for your business, every month, in your space",
      "Your home screen: your progress, news and tokens at a glance",
      "From time to time, an action done for you by Spark, free",
      tokensPerMonthLabelEn(AI_TOKEN_LIMITS.STARTER),
      "Spark with Claude Haiku 5.5 (fast) or Claude Sonnet 4.6 (balanced), your choice: photos, voice dictation, answers to copy, listen to, download or share",
    ],
  },
  PRO: {
    name: "Pro",
    tagline: "For serious founders and multi-project builders",
    highlight: true,
    badge: "Recommended",
    forWho: `You and your partner: up to ${MAX_IDEAS.PRO} projects, and a PDF file to show your bank.`,
    features: [
      "Everything in Starter, plus:",
      `Up to ${MAX_IDEAS.PRO} projects, each with its own plan, actions and follow-up`,
      tokensPerMonthLabelEn(AI_TOKEN_LIMITS.PRO),
      "Business plan with a 12-month forecast, break-even point and option comparison, updated every 2 weeks",
      "4 grants to check for your project",
      "PDF export of the full file, to show your bank or a partner",
      "“What's new for your project”: new competitors (checked every month), new rules and grants that concern you",
      "Official notices about your competitors: difficulties, business sales, closures (BODACC)",
      "A profile of each competitor read by Spark: what they offer and what sets them apart",
      "Weekly news, with what each rule changes for you",
      "Every month, an action done for you by Spark, free",
      "Spark with a longer memory of your conversations",
    ],
  },
  STUDIO: {
    name: "Élite",
    tagline: "For serial entrepreneurs and studios",
    highlight: false,
    badge: "Multi-project",
    forWho: `You and the people around you: up to ${MAX_IDEAS.STUDIO} projects on one account. Yours, your brother's, your friends'… each with its own plan, quests and follow-up.`,
    features: [
      "Everything in Pro, plus:",
      `Up to ${MAX_IDEAS.STUDIO} projects on one account`,
      tokensPerMonthLabelEn(AI_TOKEN_LIMITS.STUDIO),
      "Spark handles it: pick an action, Spark prepares everything (emails, listings, grant requests, comparisons)",
      "Full business plan: scenarios, recommended legal status, paperwork in order, and the best price found for every purchase, updated every week",
      "6 grants to check for your project",
      "Spark's analysis of your project with our most powerful model (Claude Opus 5.5)",
      "“What's new for your project” alerts at the top of your space: competitors checked every 2 weeks, rules and grants every day",
      "Spark knows the official notices about your competitors",
      "Each competitor's weak points, taken from public reviews",
      "Tracking over time: your plan adjusts to your results, every version is kept",
      "Daily news",
      "Spark with Claude Opus 5.5, our most powerful model, on top of Haiku and Sonnet",
      "Priority access to new features",
    ],
  },
};

export function planCatalogFor(lang: "fr" | "en"): typeof PLAN_CATALOG {
  return lang === "en" ? PLAN_CATALOG_EN : PLAN_CATALOG;
}

// ---------------------------------------------------------------------------
// Tableau comparatif (26/12, décidé avec Raphaël, sur le modèle de
// TradingView) : une seule grille de lignes courtes, partagée par les 3
// forfaits — coche, tiret grisé (n'a pas), ou valeur courte — plutôt que 3
// listes à puces qui répètent les mêmes phrases longues.
// ---------------------------------------------------------------------------
export type ComparisonCell = { kind: "check" } | { kind: "cross" } | { kind: "text"; value: string };
export type ComparisonRow = { label: string; values: Record<PlanKey, ComparisonCell> };
export type ComparisonCategory = { title: string; rows: ComparisonRow[] };

const check = (): ComparisonCell => ({ kind: "check" });
const cross = (): ComparisonCell => ({ kind: "cross" });
const text = (value: string): ComparisonCell => ({ kind: "text", value });

export function planComparisonFor(lang: "fr" | "en"): ComparisonCategory[] {
  const en = lang === "en";
  return [
    {
      title: en ? "General" : "Général",
      rows: [
        {
          label: en ? "Active projects" : "Projets actifs",
          values: { STARTER: text("1"), PRO: text(en ? "Up to 5" : "Jusqu'à 5"), STUDIO: text(en ? "Up to 15" : "Jusqu'à 15") },
        },
        {
          label: en ? "Full step-by-step plan" : "Plan complet étape par étape",
          values: { STARTER: check(), PRO: check(), STUDIO: check() },
        },
        {
          label: en ? "Interactive project map" : "Carte du projet interactive",
          values: { STARTER: check(), PRO: check(), STUDIO: check() },
        },
        {
          label: en ? "Daily actions" : "Actions quotidiennes",
          values: { STARTER: check(), PRO: check(), STUDIO: check() },
        },
        {
          label: en ? "Spark's analysis of your project" : "Analyse de ton projet par Spark",
          values: {
            STARTER: text(en ? "Standard" : "Standard"),
            PRO: text(en ? "Standard" : "Standard"),
            STUDIO: text(en ? "Advanced (Opus 5.5)" : "Avancée (Opus 5.5)"),
          },
        },
        {
          label: en ? "Business plan" : "Business plan",
          values: {
            STARTER: text(en ? "Starting budget" : "Budget de départ"),
            PRO: text(en ? "12-month forecast + break-even" : "Prévisionnel 12 mois + rentabilité"),
            STUDIO: text(en ? "Full: scenarios + legal status" : "Complet : scénarios + statut juridique"),
          },
        },
        {
          label: en ? "Grants to check" : "Aides à vérifier",
          values: { STARTER: text("3"), PRO: text("4"), STUDIO: text("6") },
        },
        {
          label: en ? "PDF export for your bank" : "Export PDF pour la banque",
          values: { STARTER: cross(), PRO: check(), STUDIO: check() },
        },
        {
          label: en ? "Competitors updated" : "Concurrence mise à jour",
          values: {
            STARTER: text(en ? "Monthly" : "Chaque mois"),
            PRO: text(en ? "Monthly" : "Chaque mois"),
            STUDIO: text(en ? "Every 2 weeks" : "Toutes les 2 semaines"),
          },
        },
        {
          label: en ? "Priority news alerts" : "Alertes nouveautés en priorité",
          values: { STARTER: cross(), PRO: check(), STUDIO: check() },
        },
        {
          label: en ? "Official competitor notices (BODACC)" : "Annonces officielles concurrents (BODACC)",
          values: { STARTER: cross(), PRO: check(), STUDIO: check() },
        },
        {
          label: en ? "Competitors' weak points" : "Points faibles des concurrents",
          values: { STARTER: cross(), PRO: cross(), STUDIO: check() },
        },
        {
          label: en ? "Tracking over time (versions kept)" : "Suivi dans le temps (versions gardées)",
          values: { STARTER: cross(), PRO: cross(), STUDIO: check() },
        },
        {
          label: en ? "Official news" : "Actus officielles",
          values: {
            STARTER: text(en ? "Monthly" : "Chaque mois"),
            PRO: text(en ? "Weekly" : "Chaque semaine"),
            STUDIO: text(en ? "Daily" : "Chaque jour"),
          },
        },
        {
          label: en ? "Free action done by Spark" : "Action offerte réalisée par Spark",
          values: {
            STARTER: text(en ? "From time to time" : "De temps en temps"),
            PRO: text(en ? "Monthly" : "Chaque mois"),
            STUDIO: text(en ? "Monthly" : "Chaque mois"),
          },
        },
        {
          label: en ? "Spark handles everything for you" : "Spark prépare tout à ta place",
          values: { STARTER: cross(), PRO: cross(), STUDIO: check() },
        },
        {
          label: en ? "Priority access to new features" : "Accès prioritaire aux nouveautés",
          values: { STARTER: cross(), PRO: cross(), STUDIO: check() },
        },
      ],
    },
    {
      title: en ? "AI (Spark)" : "IA (Spark)",
      rows: [
        {
          label: en ? "AI tokens per month" : "Tokens IA par mois",
          values: {
            STARTER: text(formatTokens(AI_TOKEN_LIMITS.STARTER, lang)),
            PRO: text(formatTokens(AI_TOKEN_LIMITS.PRO, lang)),
            STUDIO: text(formatTokens(AI_TOKEN_LIMITS.STUDIO, lang)),
          },
        },
        {
          label: en ? "Spark models" : "Modèles Spark",
          values: {
            STARTER: text("Haiku + Sonnet"),
            PRO: text("Haiku + Sonnet"),
            STUDIO: text("Haiku + Sonnet + Opus"),
          },
        },
        {
          label: en ? "Memory of your conversations" : "Mémoire de tes conversations",
          values: {
            STARTER: text(en ? "Standard" : "Standard"),
            PRO: text(en ? "Longer" : "Plus longue"),
            STUDIO: text(en ? "Longer" : "Plus longue"),
          },
        },
        {
          label: en ? "Photos, voice dictation, exporting answers" : "Photos, dictée vocale, export des réponses",
          values: { STARTER: check(), PRO: check(), STUDIO: check() },
        },
      ],
    },
  ];
}
