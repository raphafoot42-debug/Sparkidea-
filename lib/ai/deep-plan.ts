import Anthropic from "@anthropic-ai/sdk";
import { trackedAnthropic } from "@/lib/ai-usage";
import { z } from "zod";
import type { SchemaResult } from "./schema-generator";
import type { DeepAdvanced, DeepCosting, DeepPlan } from "@/lib/deep-plan-types";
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
