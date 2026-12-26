import { customMaxIdeas, customTokensPerMonth, CUSTOM_ANNUAL_PAID_MONTHS } from "./custom-plan";
import { tokensPerMonthLabel, tokensPerMonthLabelEn, formatTokens, AI_TOKEN_LIMITS, type ComparisonCell, type PlanKey } from "./plan-limits";
import { SPARK_DAILY } from "./action-types";

// ---------------------------------------------------------------------------
// Formules perso (23/12, Raphaël) : Veille et VIP, affichées à côté des 3
// forfaits fixes sur la page d'accueil et /pricing. Ce sont des paliers de
// l'abonnement sur mesure (lib/custom-plan.ts, CUSTOM_TIERS) : le paiement se
// fait sur /sur-mesure, préréglé au bon montant (?euros=150 ou 250).
// Uniquement des avantages réellement fournis par le site.
// ---------------------------------------------------------------------------

export type PersoPlan = {
  key: "VEILLE" | "VIP";
  euros: number;
  name: string;
  tagline: string;
  forWho: string;
  features: string[];
  yearlyEuros: number;
};

function plans(lang: "fr" | "en"): PersoPlan[] {
  const en = lang === "en";
  const tok = (e: number) => (en ? tokensPerMonthLabelEn(customTokensPerMonth(e)) : tokensPerMonthLabel(customTokensPerMonth(e)));
  return [
    {
      key: "VEILLE",
      euros: 150,
      yearlyEuros: 150 * CUSTOM_ANNUAL_PAID_MONTHS,
      name: "Veille",
      tagline: en ? "Keep an eye on your market" : "Garder un œil sur ton marché",
      forWho: en
        ? "For founders already launched who want to know first what changes around them."
        : "Pour ceux qui sont lancés et veulent savoir les premiers ce qui bouge autour d'eux.",
      features: en
        ? [
            "Everything in Élite, plus:",
            `Spark can do your quests for you, up to ${SPARK_DAILY[3]} a day (vs ${SPARK_DAILY[2]} on Élite) — if you let it, you barely have to lift a finger`,
            "Automatic weekly watch of your competition, from the official business register",
            "Email alerts, even if you don't log in: new competitor nearby, new rule, new grant or obligation that concerns you",
            "Business plan with local and regional grants, and planned versus actual compared",
            "8 grants to check for your project",
            "Priority email support: answer within 48 business hours",
            `Up to ${customMaxIdeas(150)} projects`,
            tok(150),
          ]
        : [
            "Tout le forfait Élite, plus :",
            `Spark peut faire tes quêtes à ta place, jusqu'à ${SPARK_DAILY[3]} par jour (contre ${SPARK_DAILY[2]} en Élite) : si tu le laisses faire, tu n'as presque plus rien à faire toi-même`,
            "Veille de ta concurrence chaque semaine, automatique, depuis l'annuaire officiel des entreprises",
            "Alertes par e-mail, même sans te connecter : nouveau concurrent près de chez toi, nouvelle règle, nouvelle aide ou obligation qui te concerne",
            "Business plan avec les aides locales et régionales, et ton prévu comparé à ton réel",
            "8 aides à vérifier pour ton projet",
            "Support prioritaire par e-mail : réponse sous 48 h ouvrées",
            `Jusqu'à ${customMaxIdeas(150)} projets`,
            tok(150),
          ],
    },
    {
      key: "VIP",
      euros: 250,
      yearlyEuros: 250 * CUSTOM_ANNUAL_PAID_MONTHS,
      name: "VIP",
      tagline: en ? "Know everything, and know it first" : "Tout savoir, et le savoir en premier",
      forWho: en
        ? "For those who want Spark to know every competitor by name and tell them how to win."
        : "Pour ceux qui veulent que Spark connaisse chaque concurrent par son nom et leur dise comment gagner.",
      features: en
        ? [
            "Everything in Veille, plus:",
            "Wider area: your competition across your whole département, not just your town",
            "Spark knows every competitor found, by name and address, and helps you position yourself",
            "“How to beat them”: Spark's strategy for each competitor, adapted to your project",
            "Official news as soon as it is published: you have it before everyone else",
            "Spark knows this news and uses it to answer you, with its maximum memory",
            `Up to ${customMaxIdeas(250)} projects`,
            tok(250),
          ]
        : [
            "Tout le forfait Veille, plus :",
            "Zone élargie : ta concurrence dans tout ton département, pas seulement dans ta ville",
            "Spark connaît chaque concurrent trouvé, par son nom et son adresse, et t'aide à te positionner face à eux",
            "« Comment le battre » : pour chaque concurrent, la stratégie de Spark adaptée à ton projet",
            "Les actus officielles dès leur publication : tu les as avant tout le monde",
            "Spark connaît ces actus et s'en sert pour te répondre, avec sa mémoire maximale",
            `Jusqu'à ${customMaxIdeas(250)} projets`,
            tok(250),
          ],
    },
  ];
}

export function persoPlansFor(lang: "fr" | "en"): PersoPlan[] {
  return plans(lang);
}

// ---------------------------------------------------------------------------
// Tableau comparatif UNIQUE sur les 5 formules (26/12, revu avec Raphaël,
// deuxième passe) : Starter, Pro, Élite, Veille, VIP lisent toutes les mêmes
// lignes, avec le même texte — seule la case change (coche, tiret grisé, ou
// valeur). Le gris diminue en montant en gamme ; VIP n'a jamais de gris.
// Avant : un tableau pour les 3 forfaits fixes et un autre, séparé, pour
// Veille/VIP — ça cassait l'alignement des hauteurs de carte et donnait
// l'impression que Veille et VIP avaient "tout" alors qu'ils ont des paliers
// différents eux aussi.
// ---------------------------------------------------------------------------
export type FullPlanKey = PlanKey | "VEILLE" | "VIP";
export type FullComparisonRow = { label: string; values: Record<FullPlanKey, ComparisonCell> };
export type FullComparisonCategory = { title: string; rows: FullComparisonRow[] };

const check = (): ComparisonCell => ({ kind: "check" });
const cross = (): ComparisonCell => ({ kind: "cross" });
const text = (value: string): ComparisonCell => ({ kind: "text", value });

export function fullComparisonFor(lang: "fr" | "en"): FullComparisonCategory[] {
  const en = lang === "en";
  return [
    {
      title: en ? "General" : "Général",
      rows: [
        {
          label: en ? "Active projects" : "Projets actifs",
          values: {
            STARTER: text("1"),
            PRO: text(en ? "Up to 5" : "Jusqu'à 5"),
            STUDIO: text(en ? "Up to 15" : "Jusqu'à 15"),
            VEILLE: text(en ? `Up to ${customMaxIdeas(150)}` : `Jusqu'à ${customMaxIdeas(150)}`),
            VIP: text(en ? `Up to ${customMaxIdeas(250)}` : `Jusqu'à ${customMaxIdeas(250)}`),
          },
        },
        {
          label: en ? "Full step-by-step plan" : "Plan complet étape par étape",
          values: { STARTER: check(), PRO: check(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Interactive project map" : "Carte du projet interactive",
          values: { STARTER: check(), PRO: check(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Daily actions" : "Actions quotidiennes",
          values: { STARTER: check(), PRO: check(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Spark's analysis of your project" : "Analyse de ton projet par Spark",
          values: {
            STARTER: text("Standard"),
            PRO: text("Standard"),
            STUDIO: text(en ? "Advanced (Opus 5.5)" : "Avancée (Opus 5.5)"),
            VEILLE: text(en ? "Advanced (Opus 5.5)" : "Avancée (Opus 5.5)"),
            VIP: text(en ? "Advanced (Opus 5.5)" : "Avancée (Opus 5.5)"),
          },
        },
        {
          label: en ? "Business plan" : "Business plan",
          values: {
            STARTER: text(en ? "Starting budget" : "Budget de départ"),
            PRO: text(en ? "12-month forecast + break-even" : "Prévisionnel 12 mois + rentabilité"),
            STUDIO: text(en ? "Full: scenarios + legal status" : "Complet : scénarios + statut juridique"),
            VEILLE: text(en ? "Full + local/regional grants" : "Complet + aides locales/régionales"),
            VIP: text(en ? "Full + local/regional grants" : "Complet + aides locales/régionales"),
          },
        },
        {
          label: en ? "Grants to check" : "Aides à vérifier",
          values: { STARTER: text("3"), PRO: text("4"), STUDIO: text("6"), VEILLE: text("8"), VIP: text("8") },
        },
        {
          label: en ? "PDF export for your bank" : "Export PDF pour la banque",
          values: { STARTER: cross(), PRO: check(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Competitors updated" : "Concurrence mise à jour",
          values: {
            STARTER: text(en ? "Monthly" : "Chaque mois"),
            PRO: text(en ? "Monthly" : "Chaque mois"),
            STUDIO: text(en ? "Every 2 weeks" : "Toutes les 2 semaines"),
            VEILLE: text(en ? "Every week, automatic" : "Chaque semaine, automatique"),
            VIP: text(en ? "Every week, automatic" : "Chaque semaine, automatique"),
          },
        },
        {
          label: en ? "Watch area" : "Zone de veille",
          values: {
            STARTER: cross(),
            PRO: cross(),
            STUDIO: cross(),
            VEILLE: text(en ? "Your town" : "Ta ville"),
            VIP: text(en ? "Your whole département" : "Tout ton département"),
          },
        },
        {
          label: en ? "Priority news alerts (in your space)" : "Alertes nouveautés en priorité (dans ton espace)",
          values: { STARTER: cross(), PRO: check(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Email alerts, even without logging in" : "Alertes par e-mail, même sans te connecter",
          values: { STARTER: cross(), PRO: cross(), STUDIO: cross(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Official competitor notices (BODACC)" : "Annonces officielles concurrents (BODACC)",
          values: { STARTER: cross(), PRO: check(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Each competitor identified by name and address" : "Chaque concurrent identifié par son nom et son adresse",
          values: { STARTER: cross(), PRO: cross(), STUDIO: cross(), VEILLE: cross(), VIP: check() },
        },
        {
          label: en ? "\u201cHow to beat them\u201d strategy, per competitor" : "Stratégie « comment le battre », par concurrent",
          values: { STARTER: cross(), PRO: cross(), STUDIO: cross(), VEILLE: cross(), VIP: check() },
        },
        {
          label: en ? "Competitors' weak points" : "Points faibles des concurrents",
          values: { STARTER: cross(), PRO: cross(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Tracking over time (versions kept)" : "Suivi dans le temps (versions gardées)",
          values: { STARTER: cross(), PRO: cross(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Official news" : "Actus officielles",
          values: {
            STARTER: text(en ? "Monthly" : "Chaque mois"),
            PRO: text(en ? "Weekly" : "Chaque semaine"),
            STUDIO: text(en ? "Daily" : "Chaque jour"),
            VEILLE: text(en ? "Daily" : "Chaque jour"),
            VIP: text(en ? "As soon as published, before everyone" : "Dès leur publication, avant tout le monde"),
          },
        },
        {
          label: en ? "Actions done for you by Spark" : "Actions réalisées pour toi par Spark",
          values: {
            STARTER: text(en ? "From time to time" : "De temps en temps"),
            PRO: text(en ? "Monthly" : "Chaque mois"),
            STUDIO: text(en ? "Monthly" : "Chaque mois"),
            VEILLE: text(en ? `Up to ${SPARK_DAILY[3]}/day` : `Jusqu'à ${SPARK_DAILY[3]}/jour`),
            VIP: text(en ? `Up to ${SPARK_DAILY[4]}/day` : `Jusqu'à ${SPARK_DAILY[4]}/jour`),
          },
        },
        {
          label: en ? "Priority access to new features" : "Accès prioritaire aux nouveautés",
          values: { STARTER: cross(), PRO: cross(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Priority email support (48h)" : "Support prioritaire par e-mail (48 h)",
          values: { STARTER: cross(), PRO: cross(), STUDIO: cross(), VEILLE: check(), VIP: check() },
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
            VEILLE: text(formatTokens(customTokensPerMonth(150), lang)),
            VIP: text(formatTokens(customTokensPerMonth(250), lang)),
          },
        },
        {
          label: en ? "Spark models" : "Modèles Spark",
          values: {
            STARTER: text("Haiku + Sonnet"),
            PRO: text("Haiku + Sonnet"),
            STUDIO: text("Haiku + Sonnet + Opus"),
            VEILLE: text("Haiku + Sonnet + Opus"),
            VIP: text("Haiku + Sonnet + Opus + Fable"),
          },
        },
        {
          // Réel, pas juste marketing : Claude Fable 5.2 (minTier 3 dans
          // lib/plan-rights.ts) n'est débloqué qu'à partir de VIP — Veille
          // reste au même niveau que Élite sur ce point précis.
          label: en ? "Access to the most advanced model (Fable 5.2)" : "Accès au modèle le plus avancé (Fable 5.2)",
          values: { STARTER: cross(), PRO: cross(), STUDIO: cross(), VEILLE: cross(), VIP: check() },
        },
        {
          label: en ? "Spark's memory" : "Mémoire de Spark",
          values: {
            STARTER: text("Standard"),
            PRO: text(en ? "Longer" : "Plus longue"),
            STUDIO: text(en ? "Longer" : "Plus longue"),
            VEILLE: text(en ? "Longer" : "Plus longue"),
            VIP: text(en ? "Maximum" : "Maximale"),
          },
        },
        {
          label: en ? "Photos, voice dictation, exporting answers" : "Photos, dictée vocale, export des réponses",
          values: { STARTER: check(), PRO: check(), STUDIO: check(), VEILLE: check(), VIP: check() },
        },
      ],
    },
  ];
}
