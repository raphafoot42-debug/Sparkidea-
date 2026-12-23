import Anthropic from "@anthropic-ai/sdk";
import { trackedAnthropic } from "@/lib/ai-usage";
import { z } from "zod";
import type { SchemaResult } from "./schema-generator";
import type { Aid, BpBasics, BpLink, DeepAdvanced, DeepCosting, DeepPlan, MoneyLine } from "@/lib/deep-plan-types";
import { bpRights } from "@/lib/business-plan";
import { lastJson, textOf } from "./analysis-generator";
import { replyLanguageLine } from "./spark-persona";
import { linkCatalogWithUrlsForAI } from "@/lib/official-links";
import type { MarketScan } from "@/lib/market-types";

// ---------------------------------------------------------------------------
// PLAN APPROFONDI — la partie opérationnelle du projet, qui monte avec le
// forfait (décidé le 02/12 avec Raphaël : « même décor, pas la même
// puissance »). Le plan de base reste complet pour tous ; ceci s'y ajoute.
//   Pro    : le chiffrage (budget de départ, charges, seuil de rentabilité).
//   Élite+ : + prévisionnel 12 mois, statut juridique comparé, démarches
//            dans l'ordre avec délais — écrit par le modèle le plus puissant.
//
// Règle de Raphaël, non négociable : rien d'inventé pour « faire pro ». Tout
// montant est une ESTIMATION en fourchette, appuyée sur les infos du porteur,
// et chaque hypothèse est écrite noir sur blanc. Seuils, taux et barèmes
// officiels : jamais de chiffre précis, renvoi vers la source officielle.
// ---------------------------------------------------------------------------

const anthropic = trackedAnthropic(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }));

const money = z.coerce.number().min(0).max(10_000_000).transform((n) => Math.round(n));
const MoneyLineSchema = z
  .object({ poste: z.string().min(1).max(120), min: money, max: money, note: z.string().max(240).optional() })
  .transform((l) => (l.min <= l.max ? l : { ...l, min: l.max, max: l.min }));

const CostingSchema = z.object({
  budgetDepart: z.array(MoneyLineSchema).min(2).max(14),
  chargesMensuelles: z.array(MoneyLineSchema).min(1).max(14),
  seuilRentabilite: z.string().min(1).max(700),
  hypotheses: z.array(z.string().max(260)).min(1).max(8),
});

const AdvancedSchema = z.object({
  apport: money.nullable(),
  previsionnel: z
    .array(z.object({ mois: z.coerce.number().int().min(1).max(12), ca: money, charges: money }))
    .length(12),
  hypothesesPrevisionnel: z.array(z.string().max(260)).min(2).max(8),
  statut: z.object({
    conseille: z.string().min(1).max(80),
    pourquoi: z.string().min(1).max(700),
    comparaison: z
      .array(z.object({ statut: z.string().max(80), pour: z.string().max(320), contre: z.string().max(320) }))
      .min(2)
      .max(4),
  }),
  demarches: z
    .array(z.object({ etape: z.string().max(160), delai: z.string().max(80), cout: z.string().max(100), ou: z.string().max(160) }))
    .min(3)
    .max(12),
});

function extractJson(text: string): string {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : text;
}

function contextFor(schema: SchemaResult, rawInput: string, market: MarketScan | null | undefined): string {
  const criteria = Object.entries(schema.criteria)
    .map(([k, c]) => `- ${k} : ${c.score}/5 — ${c.note}`)
    .join("\n");
  const nodes = schema.nodes
    .map((n) => `- [${n.type}] ${n.label} : ${n.comment}${n.detail ? `\n  ${n.detail.slice(0, 600)}` : ""}`)
    .join("\n");
  const marketText =
    market && market.groups.length > 0
      ? market.groups.map((g) => `- ${g.label} : ${g.total} entreprises (annuaire officiel)`).join("\n")
      : "(aucune donnée de concurrence vérifiée)";
  return `PROJET : ${schema.projectTitle}
DESCRIPTION ET RÉPONSES DU PORTEUR :
${rawInput.slice(0, 3000)}

ANALYSE DÉJÀ FAITE (note ${schema.overallScore}/10) :
${criteria}

FICHES DU PLAN :
${nodes}

CONCURRENCE RÉELLE :
${marketText}`;
}

const COMMON_RULES = `RÈGLES ABSOLUES :
1. Tous les montants sont des ESTIMATIONS en euros, en fourchettes (min et max), cohérentes avec ce que le porteur a dit (budget, apport, local, salaire visé…). N'invente aucun devis, aucun prix précis de fournisseur, aucun loyer précis : donne une fourchette prudente et explique d'où elle vient dans "note".
2. Écris toutes tes hypothèses noir sur blanc. Si une info manque, fais une hypothèse prudente ET dis-le.
3. Pas de seuil, taux ou barème officiel chiffré (plafonds de la micro-entreprise, taux de cotisations, TVA…) : écris « à vérifier sur le site officiel » au lieu d'un chiffre que tu n'es pas sûr d'avoir à jour.
4. Français, deuxième personne ("tu"), concret, spécifique à CE projet.
5. Réponds UNIQUEMENT en JSON valide, sans texte autour, sans balises markdown. Nombres sans espaces ni symbole € (ex. 12000).`;

const COSTING_FORMAT = `"budgetDepart": [{"poste": "…", "min": 0, "max": 0, "note": "d'où vient la fourchette"}],
  "chargesMensuelles": [{"poste": "…", "min": 0, "max": 0, "note": "…"}],
  "seuilRentabilite": "En clair : combien il faut vendre par mois (fourchette) pour couvrir les charges et le revenu visé, et comment tu le calcules.",
  "hypotheses": ["…"]`;

export async function generateDeepPlan(input: {
  schema: SchemaResult;
  rawInput: string;
  market?: MarketScan | null;
  level: number;
  model: string;
}): Promise<DeepPlan> {
  const advanced = input.level >= 2;
  const system = `Tu es expert-comptable et conseiller en création d'entreprise en France. Tu prépares la partie OPÉRATIONNELLE du dossier d'un créateur : ${
    advanced
      ? "le chiffrage, un prévisionnel sur 12 mois, le statut juridique conseillé comparé aux autres, et les démarches dans l'ordre avec leurs délais"
      : "le chiffrage de son projet (budget de départ, charges mensuelles, seuil de rentabilité)"
  }.

${COMMON_RULES}
${
  advanced
    ? `6. Prévisionnel : 12 mois, mois 1 = premier mois d'activité ; chiffre d'affaires mensuel réaliste et PRUDENT (montée en charge progressive, saisonnalité si elle existe), charges mensuelles cohérentes avec "chargesMensuelles". "apport" = l'apport personnel cité par le porteur, sinon null.
7. Statut : compare 2 à 4 statuts adaptés (ex. micro-entreprise, EI au réel, EURL, SASU), dis lequel tu conseilles POUR CE PORTEUR et pourquoi (protection, cotisations, crédibilité bancaire, simplicité), en restant prudent : c'est une orientation, à valider avec un expert-comptable.
8. Démarches : dans l'ordre réel (autorisations préalables d'abord), avec un délai indicatif, un coût indicatif ("gratuit", "à vérifier"…) et où les faire (site officiel ou organisme).`
    : ""
}

Format exact :
{
  ${COSTING_FORMAT}${
    advanced
      ? `,
  "apport": 0,
  "previsionnel": [{"mois": 1, "ca": 0, "charges": 0}],
  "hypothesesPrevisionnel": ["…"],
  "statut": {"conseille": "…", "pourquoi": "…", "comparaison": [{"statut": "…", "pour": "…", "contre": "…"}]},
  "demarches": [{"etape": "…", "delai": "…", "cout": "…", "ou": "…"}]`
      : ""
  }
}`;

  const message = await anthropic.messages.create({
    model: input.model,
    max_tokens: advanced ? 12000 : 5000,
    system,
    messages: [{ role: "user", content: contextFor(input.schema, input.rawInput, input.market) }],
  });

  const block = message.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") throw new Error("Réponse IA vide.");
  if (message.stop_reason === "max_tokens") console.error("[deep-plan] Réponse coupée (max_tokens atteint).");

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJson(block.text));
  } catch (err) {
    console.error("[deep-plan] JSON invalide :", block.text.slice(0, 2000), err);
    throw new Error("Réponse IA illisible.");
  }

  const costing = CostingSchema.safeParse(parsed);
  if (!costing.success) {
    console.error("[deep-plan] Chiffrage invalide :", JSON.stringify(costing.error.flatten()));
    throw new Error("Chiffrage incomplet.");
  }

  let advancedData: DeepAdvanced | undefined;
  if (advanced) {
    const adv = AdvancedSchema.safeParse(parsed);
    if (!adv.success) {
      console.error("[deep-plan] Partie avancée invalide :", JSON.stringify(adv.error.flatten()));
      throw new Error("Plan approfondi incomplet.");
    }
    advancedData = { ...adv.data, previsionnel: [...adv.data.previsionnel].sort((a, b) => a.mois - b.mois) };
  }

  return {
    level: input.level,
    generatedAt: new Date().toISOString(),
    model: input.model,
    costing: costing.data as DeepCosting,
    ...(advancedData ? { advanced: advancedData } : {}),
  };
}

// --- Business plan (23/12) -------------------------------------------------
// Une seule génération écrit tout : chiffrage, achats (où et comment), aides,
// statut, démarches et, à partir de Pro, le prévisionnel. Ensuite, tout ce
// que le client fait sur la page (curseurs, scénarios, cases) est gratuit.

function s(x: unknown, max: number): string {
  return typeof x === "string" ? x.replace(/\[\d+\]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "";
}
function list(x: unknown, max: number, each: number): string[] {
  return Array.isArray(x) ? x.map((v) => s(v, each)).filter(Boolean).slice(0, max) : [];
}
function links(x: unknown): BpLink[] {
  if (!Array.isArray(x)) return [];
  return x
    .map((l) => {
      const o = (l ?? {}) as Record<string, unknown>;
      const url = s(o.url, 300);
      return { name: s(o.name, 60), desc: s(o.desc, 120), url };
    })
    .filter((l) => l.name && /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}/i.test(l.url))
    .slice(0, 3);
}
function enrichLine(base: MoneyLine, raw: unknown, bestPrice: boolean): MoneyLine {
  const o = (raw ?? {}) as Record<string, unknown>;
  const line: MoneyLine = { ...base };
  const ou = s(o.ou, 120);
  if (ou) line.ou = ou;
  const how = list(o.how, 4, 200);
  if (how.length) line.how = how;
  const l = links(o.links);
  if (l.length) line.links = l;
  const spark = s(o.spark, 140);
  if (spark) line.spark = spark;
  if (bestPrice) {
    const best = s(o.best, 80);
    if (best) line.best = best;
    const why = s(o.bestWhy, 240);
    if (why) line.bestWhy = why;
  }
  return line;
}
function aids(x: unknown, max: number, local: boolean): Aid[] {
  if (!Array.isArray(x)) return [];
  return x
    .map((a) => {
      const o = (a ?? {}) as Record<string, unknown>;
      const p = s(o.portee, 12);
      const portee: Aid["portee"] = p === "regional" || p === "local" ? p : "national";
      return {
        nom: s(o.nom, 80),
        resume: s(o.resume, 160),
        montant: s(o.montant, 60),
        qui: s(o.qui, 80),
        pourQui: s(o.pourQui, 200),
        how: list(o.how, 4, 200),
        exemple: s(o.exemple, 260),
        links: links(o.links),
        spark: s(o.spark, 140) || undefined,
        portee,
      };
    })
    .filter((a) => a.nom && a.resume && (local || a.portee === "national"))
    .slice(0, max);
}

async function createMaybeSearch(params: { model: string; max_tokens: number; system: string; user: string; searches: number }) {
  const base = { model: params.model, max_tokens: params.max_tokens, system: params.system, messages: [{ role: "user" as const, content: params.user }] };
  if (params.searches <= 0) return anthropic.messages.create(base);
  let lastErr: unknown = null;
  for (const type of ["web_search_20260318", "web_search_20250305"]) {
    try {
      return await anthropic.messages.create({
        ...base,
        tools: [{ type, name: "web_search", max_uses: params.searches, user_location: { type: "approximate", country: "FR" } }] as never,
      });
    } catch (err) {
      lastErr = err;
      if ((err as { status?: number }).status !== 400) break;
    }
  }
  throw lastErr;
}

export async function generateBusinessPlan(input: {
  schema: SchemaResult;
  rawInput: string;
  market?: MarketScan | null;
  bpLevel: number;
  tierLevel: number;
  language?: string | null;
  inputHash: string;
}): Promise<DeepPlan> {
  const r = bpRights(input.bpLevel);
  const system = `Tu es expert-comptable et conseiller en création d'entreprise en France. Tu prépares le BUSINESS PLAN d'un créateur : concret, chiffré, avec pour chaque dépense OÙ acheter et COMMENT, et les aides auxquelles il a droit avec OÙ aller.

${COMMON_RULES}
6. "budgetDepart" : chaque ligne est un achat ou une dépense pour se lancer. Pour chacune : "ou" (où acheter, une ligne), "how" (2 à 4 étapes courtes), "links" (1 à 3 sites où acheter ou se renseigner : uniquement des sites connus et réels, adresse de la page d'accueil si tu n'es pas sûr de la page exacte), "spark" (ce que Spark, une IA, peut faire à sa place en une phrase : comparer des fournisseurs, écrire un message, préparer un dossier ; chaîne vide si rien d'utile, jamais « créer un compte »).${
    r.bestPrice
      ? `
   Ajoute "best" (le meilleur prix que tu as trouvé, court, ex. « ≈ 1,10 € la boîte par 100 ») et "bestWhy" (où, et pourquoi c'est le meilleur prix). Utilise la recherche web pour les achats les plus chers ; si tu n'as pas trouvé, laisse "best" vide plutôt que d'inventer.`
      : ""
  }
7. "aides" : ${r.maxAids} aides au maximum, réellement accessibles à CE porteur (ACRE, prêt d'honneur, ARCE si chômage, Bpifrance…). Pour chacune : "nom", "resume" (une ligne), "montant" (ce qu'il peut obtenir, prudent), "qui" (organisme), "pourQui", "how" (2 à 4 étapes), "exemple" (chiffré sur son cas), "links" (site officiel), "spark" (ce que Spark peut préparer, ou vide), "portee" ("national"${r.localAids ? ', "regional" ou "local" : cherche sur le web les aides de SA région et de SA ville, et les appels à projets ouverts' : ""}).
8. "statut" : le statut conseillé pour CE porteur et pourquoi (une orientation, à valider avec un expert-comptable)${r.compare ? ', et "comparaison" de 2 à 4 statuts' : ', "comparaison" vide []'}.
9. "demarches" : dans l'ordre réel, 3 à 8 étapes, avec délai, coût et où les faire (site officiel).
10. "pitch" : le projet en bref, 2 ou 3 phrases, prêt à montrer à une banque.${
    r.forecast
      ? `
11. "previsionnel" : 12 mois, mois 1 = premier mois d'activité, chiffre d'affaires PRUDENT avec montée en charge, charges cohérentes. "apport" = l'apport cité par le porteur, sinon null.`
      : ""
  }
Liens officiels que tu peux citer :
${linkCatalogWithUrlsForAI()}
${replyLanguageLine(input.language)}

Format exact (JSON seul) :
{
  "pitch": "…",
  "budgetDepart": [{"poste": "…", "min": 0, "max": 0, "note": "…", "ou": "…", "how": ["…"], "links": [{"name": "…", "desc": "…", "url": "https://…"}], "spark": "…"${r.bestPrice ? ', "best": "…", "bestWhy": "…"' : ""}}],
  "chargesMensuelles": [{"poste": "…", "min": 0, "max": 0, "note": "…"}],
  "seuilRentabilite": "…",
  "hypotheses": ["…"],
  "aides": [{"nom": "…", "resume": "…", "montant": "…", "qui": "…", "pourQui": "…", "how": ["…"], "exemple": "…", "links": [{"name": "…", "desc": "…", "url": "https://…"}], "spark": "…", "portee": "national"}],
  "statut": {"conseille": "…", "pourquoi": "…", "comparaison": [{"statut": "…", "pour": "…", "contre": "…"}]},
  "demarches": [{"etape": "…", "delai": "…", "cout": "…", "ou": "…"}]${
    r.forecast ? `,
  "apport": 0,
  "previsionnel": [{"mois": 1, "ca": 0, "charges": 0}],
  "hypothesesPrevisionnel": ["…"]` : ""
  }
}`;

  const message = await createMaybeSearch({
    model: r.model,
    max_tokens: r.maxTokens,
    system,
    user: contextFor(input.schema, input.rawInput, input.market),
    searches: r.searches,
  });
  if (message.stop_reason === "max_tokens") console.error("[business-plan] Réponse coupée (max_tokens atteint).");
  const parsed = lastJson(textOf(message.content as unknown[]));
  if (!parsed) {
    console.error("[business-plan] JSON invalide :", textOf(message.content as unknown[]).slice(0, 1500));
    throw new Error("Réponse IA illisible.");
  }

  const costing = CostingSchema.safeParse(parsed);
  if (!costing.success) {
    console.error("[business-plan] Chiffrage invalide :", JSON.stringify(costing.error.flatten()));
    throw new Error("Chiffrage incomplet.");
  }
  const rawBudget = Array.isArray(parsed.budgetDepart) ? parsed.budgetDepart : [];
  const budgetDepart = costing.data.budgetDepart.map((l, i) => enrichLine(l as MoneyLine, rawBudget[i], r.bestPrice));

  const st = (parsed.statut ?? {}) as Record<string, unknown>;
  const comparaison = Array.isArray(st.comparaison)
    ? st.comparaison
        .map((c) => {
          const o = (c ?? {}) as Record<string, unknown>;
          return { statut: s(o.statut, 80), pour: s(o.pour, 320), contre: s(o.contre, 320) };
        })
        .filter((c) => c.statut)
        .slice(0, 4)
    : [];
  const demarches = Array.isArray(parsed.demarches)
    ? parsed.demarches
        .map((d) => {
          const o = (d ?? {}) as Record<string, unknown>;
          return { etape: s(o.etape, 160), delai: s(o.delai, 80), cout: s(o.cout, 100), ou: s(o.ou, 160) };
        })
        .filter((d) => d.etape)
        .slice(0, 10)
    : [];
  const basics: BpBasics = {
    pitch: s(parsed.pitch, 600),
    statut: { conseille: s(st.conseille, 80), pourquoi: s(st.pourquoi, 700), comparaison: r.compare ? comparaison : [] },
    demarches,
    aides: aids(parsed.aides, r.maxAids, r.localAids),
  };

  let advanced: DeepAdvanced | undefined;
  if (r.forecast) {
    const adv = AdvancedSchema.pick({ apport: true, previsionnel: true, hypothesesPrevisionnel: true }).safeParse(parsed);
    if (adv.success) {
      advanced = {
        ...adv.data,
        previsionnel: [...adv.data.previsionnel].sort((a, b) => a.mois - b.mois),
        statut: basics.statut,
        demarches: basics.demarches,
      };
    } else {
      console.error("[business-plan] Prévisionnel invalide :", JSON.stringify(adv.error.flatten()));
    }
  }

  return {
    level: input.tierLevel,
    bpLevel: input.bpLevel,
    inputHash: input.inputHash,
    generatedAt: new Date().toISOString(),
    model: r.model,
    costing: { ...(costing.data as DeepCosting), budgetDepart },
    basics,
    ...(advanced ? { advanced } : {}),
  };
}

// ---------------------------------------------------------------------------
// Essai gratuit (23/12) : l'aperçu du business plan ne montre que les NOMS des
// postes (budget de départ et charges du mois), montants verrouillés. Plus de
// plan complet payé pour n'en montrer que les titres : un petit appel Haiku
// suffit (environ 0,2 centime).
// ---------------------------------------------------------------------------
export async function generateBpPreview(schema: SchemaResult, rawInput: string, language?: string | null): Promise<{ budgetPostes: string[]; chargesPostes: string[] }> {
  const message = await anthropic.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 1500,
    system:
      "Tu prépares l'aperçu d'un business plan pour un créateur d'entreprise en France. Donne seulement les NOMS des postes, sans montants. " +
      'Réponds uniquement avec ce JSON : {"budgetPostes": ["6 à 9 postes du budget de départ, précis pour CE projet"], "chargesPostes": ["4 à 7 charges mensuelles, précises pour CE projet"]}' +
      replyLanguageLine(language),
    messages: [{ role: "user", content: `Projet : ${schema.projectTitle}\n${rawInput.slice(0, 1500)}` }],
  });
  const parsed = z
    .object({ budgetPostes: z.array(z.string()).min(1), chargesPostes: z.array(z.string()).min(1) })
    .parse(lastJson(textOf(message.content)));
  return {
    budgetPostes: parsed.budgetPostes.slice(0, 9).map((p) => p.slice(0, 80)),
    chargesPostes: parsed.chargesPostes.slice(0, 7).map((p) => p.slice(0, 80)),
  };
}
