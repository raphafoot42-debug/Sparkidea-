import Anthropic from "@anthropic-ai/sdk";
import { trackedAnthropic } from "@/lib/ai-usage";
import { z } from "zod";
import type { SchemaResult } from "./schema-generator";
import { cleanLinkIds, linkCatalogForAI } from "@/lib/official-links";

// « Changer ce point » (tableau de bord) : l'IA propose 3 versions d'une
// fiche du plan, adaptées au projet, sa recommandation en premier. Le client
// choisit ; la fiche choisie remplace l'ancienne (voir /api/plan/node).

const anthropic = trackedAnthropic(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }));

const OptionSchema = z.object({
  title: z.string().min(2).max(60),
  label: z.string().min(2).max(120),
  comment: z.string().min(2).max(700),
  detail: z.string().min(2).max(2500),
  // Liens officiels (identifiants de la liste vérifiée, jamais d'adresse).
  links: z.preprocess(cleanLinkIds, z.array(z.string()).max(3).optional()),
});
export type NodeAlternative = z.infer<typeof OptionSchema>;

export async function generateNodeAlternatives(input: {
  schema: SchemaResult;
  nodeId: string;
  rawInput: string;
  model: string;
}): Promise<NodeAlternative[]> {
  const node = input.schema.nodes.find((n) => n.id === input.nodeId);
  if (!node) return [];
  const others = input.schema.nodes
    .filter((n) => n.id !== node.id)
    .map((n) => `- [${n.type}] ${n.label}`)
    .join("\n");
  const kind = node.type === "todo" ? "une étape à faire" : node.type === "risk" ? "un point de vigilance" : "une opportunité";

  const system = `Tu accompagnes un créateur d'entreprise sur Spark Idea. Il veut CHANGER ${kind} de son plan. Propose 3 autres versions de ce point, vraiment différentes entre elles (une autre approche, un autre ordre, une option plus prudente ou plus ambitieuse), toutes réalistes pour CE projet.

Projet et réponses du créateur :
${input.rawInput.slice(0, 2500)}

Point à remplacer : « ${node.label} »
${node.comment}
${node.detail.slice(0, 1500)}

Autres points du plan (à ne pas dupliquer) :
${others}

RÈGLES :
1. La PREMIÈRE option est celle que tu recommandes.
2. Chaque option : "title" (le nom court du choix, 6 mots max, pour le bouton), "label" (le titre de la fiche, moins de 10 mots), "comment" (1-2 phrases, deuxième personne), "detail" (3 à 5 étapes numérotées « 1) … 2) … », concrètes).
3. Tout montant est une fourchette présentée comme une estimation. Aucun nom d'entreprise réelle, aucune adresse, aucune règle inventée.
4. Chaque option peut porter "links" : 0 à 3 identifiants de pages officielles utiles pour cette option, pris UNIQUEMENT dans cette liste (aucun plutôt qu'un hors sujet) :
${linkCatalogForAI()}
5. Réponds UNIQUEMENT en JSON : {"options":[{"title":"…","label":"…","comment":"…","detail":"…","links":["…"]}, …]}`;

  const message = await anthropic.messages.create({
    model: input.model,
    max_tokens: 4000,
    system,
    messages: [{ role: "user", content: "Propose les 3 options au format demandé." }],
  });
  const block = message.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") return [];
  const start = block.text.indexOf("{");
  const end = block.text.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(block.text.slice(start, end + 1));
  } catch {
    return [];
  }
  const parsed = z.object({ options: z.array(z.unknown()) }).safeParse(raw);
  if (!parsed.success) return [];
  return parsed.data.options
    .map((o) => OptionSchema.safeParse(o))
    .filter((r): r is { success: true; data: NodeAlternative } => r.success)
    .map((r) => r.data)
    .slice(0, 3);
}
