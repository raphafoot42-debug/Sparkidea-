import { customMaxIdeas, customTokensPerMonth, CUSTOM_ANNUAL_PAID_MONTHS } from "./custom-plan";
import { tokensPerMonthLabel, tokensPerMonthLabelEn, formatTokens, type ComparisonCell, type ComparisonCategory } from "./plan-limits";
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
// Tableau comparatif Veille / VIP (26/12, revu avec Raphaël) : même traitement
// que les 3 forfaits fixes — mêmes lignes sur les deux cartes, grisées dès
// que Veille ne l'a pas, pour qu'on voie clairement ce que VIP a en plus. Avant,
// les deux cartes listaient leurs avantages en vrac façon « tout coché », ce
// qui les faisait paraître identiques alors que VIP a strictement plus.
// ---------------------------------------------------------------------------
export type PersoKey = "VEILLE" | "VIP";
export type PersoComparisonRow = { label: string; values: Record<PersoKey, ComparisonCell> };
export type PersoComparisonCategory = { title: string; rows: PersoComparisonRow[] };

const check = (): ComparisonCell => ({ kind: "check" });
const cross = (): ComparisonCell => ({ kind: "cross" });
const text = (value: string): ComparisonCell => ({ kind: "text", value });

export function persoComparisonFor(lang: "fr" | "en"): PersoComparisonCategory[] {
  const en = lang === "en";
  return [
    {
      title: en ? "General" : "Général",
      rows: [
        {
          label: en ? "Projects" : "Projets",
          values: { VEILLE: text(en ? `Up to ${customMaxIdeas(150)}` : `Jusqu'à ${customMaxIdeas(150)}`), VIP: text(en ? `Up to ${customMaxIdeas(250)}` : `Jusqu'à ${customMaxIdeas(250)}`) },
        },
        {
          label: en ? "Spark can do your quests for you" : "Spark peut faire tes quêtes à ta place",
          values: { VEILLE: text(`${SPARK_DAILY[3]}/j`), VIP: text(`${SPARK_DAILY[3]}/j`) },
        },
        {
          label: en ? "Weekly automatic competition watch" : "Veille de ta concurrence chaque semaine",
          values: { VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Watch area" : "Zone de veille",
          values: { VEILLE: text(en ? "Your town" : "Ta ville"), VIP: text(en ? "Your whole département" : "Tout ton département") },
        },
        {
          label: en ? "Email alerts without logging in" : "Alertes par e-mail sans te connecter",
          values: { VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Business plan with local/regional grants + planned vs actual" : "Business plan avec aides locales/régionales + prévu vs réel",
          values: { VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Grants to check" : "Aides à vérifier",
          values: { VEILLE: text("8"), VIP: text("8") },
        },
        {
          label: en ? "Priority email support (48h)" : "Support prioritaire par e-mail (48 h)",
          values: { VEILLE: check(), VIP: check() },
        },
        {
          label: en ? "Each competitor identified by name and address" : "Chaque concurrent identifié par son nom et son adresse",
          values: { VEILLE: cross(), VIP: check() },
        },
        {
          label: en ? "\u201cHow to beat them\u201d strategy, per competitor" : "Stratégie « comment le battre », par concurrent",
          values: { VEILLE: cross(), VIP: check() },
        },
        {
          label: en ? "Official news as soon as published" : "Actus officielles dès leur publication",
          values: { VEILLE: cross(), VIP: check() },
        },
        {
          label: en ? "Spark's memory" : "Mémoire de Spark",
          values: { VEILLE: text(en ? "Long" : "Longue"), VIP: text(en ? "Maximum" : "Maximale") },
        },
      ],
    },
    {
      title: en ? "AI (Spark)" : "IA (Spark)",
      rows: [
        {
          label: en ? "AI tokens per month" : "Tokens IA par mois",
          values: { VEILLE: text(formatTokens(customTokensPerMonth(150), lang)), VIP: text(formatTokens(customTokensPerMonth(250), lang)) },
        },
      ],
    },
  ];
}
