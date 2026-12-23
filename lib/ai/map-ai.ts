import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { NodeSchema, type SchemaResult } from "./schema-generator";
import { lastJson, textOf } from "./analysis-generator";
import { replyLanguageLine } from "./spark-persona";
import { searchExamplePhotos } from "@/lib/images";
import { linkCatalogForAI } from "@/lib/official-links";
import { trackedAnthropic } from "@/lib/ai-usage";

// Carte du projet (23/12) : deux petites tâches IA, prévues pour coûter peu.
// - nextStep : quand une étape est finie, Spark prépare UNE étape suivante
//   (Sonnet, environ 0,03 € ; payé par Spark, pas par le client).
// - mapQuestion : une question à choix (QCM) pour faire avancer le projet,
//   au plus 3 par jour et par projet (Haiku, environ 0,005 €).

const anthropic = trackedAnthropic(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }));
const SONNET = "claude-sonnet-4-6";
const HAIKU = "claude-haiku-5-5";

const STYLE = `Phrases courtes, « tu », ton pro et sympathique. Pas d'emoji. Aucun nom d'entreprise réelle, aucune adresse, aucun chiffre inventé : une estimation est dite « ≈ » ou en fourchette.`;

function mapBrief(schema: SchemaResult, rawInput: string, progress: string): string {
  const nodes = schema.nodes
    .map((n) => `- [${n.type}${n.done ? " FAITE" : ""}] ${n.label} : ${n.comment}`)
    .join("\n");
  return `PROJET : ${schema.projectTitle}\nIDÉE DE DÉPART : ${rawInput.slice(0, 1500)}\nCARTE ACTUELLE :\n${nodes}${progress ? `\nOÙ EN EST LE CLIENT :\n${progress.slice(0, 2500)}` : ""}`;
}

export type MapNode = z.infer<typeof NodeSchema>;

export async function generateNextStep(opts: {
  schema: SchemaResult;
  rawInput: string;
  progress: string;
  language?: string | null;
}): Promise<{ node: MapNode | null; tokens: number }> {
  const { schema } = opts;
  const id = `n${Date.now().toString(36)}`;
  const system = `Tu es Spark, le copilote d'entrepreneurs de Spark Idea. Le client vient de finir une étape de sa carte du projet. Propose LA prochaine étape la plus utile maintenant, qui n'existe pas déjà sur la carte. Si le projet tourne déjà (ventes régulières), vise ce qui le fait grandir : automatiser, gagner du temps, utiliser l'IA, déléguer, augmenter les prix ou les clients.
${STYLE}${replyLanguageLine(opts.language)}

${mapBrief(schema, opts.rawInput, opts.progress)}

Réponds UNIQUEMENT en JSON :
{"id":"${id}","type":"todo","label":"moins de 10 mots","comment":"1 à 2 phrases","detail":"3 à 5 étapes numérotées, concrètes","example":"Par exemple, …","figures":[{"v":"≈ 40 €","l":"de budget"},{"v":"2 h","l":"de travail"},{"v":"…","l":"…"}],"cost":"ce que ça coûte en argent et en temps","mistakes":["erreur 1","erreur 2"],"links":["id de lien officiel"],"imageQuery":"2-3 English words, visible scene"}
Liens possibles (identifiants uniquement, aucun plutôt qu'un hors sujet) :
${linkCatalogForAI()}`;
  const msg = await anthropic.messages.create({
    model: SONNET,
    max_tokens: 1800,
    system,
    messages: [{ role: "user", content: "Prépare la prochaine étape." }],
  });
  const tokens = (msg.usage?.input_tokens ?? 0) + (msg.usage?.output_tokens ?? 0);
  const json = lastJson(textOf(msg.content));
  const parsed = NodeSchema.safeParse({ ...(json ?? {}), id, type: "todo", auto: true });
  if (!parsed.success) return { node: null, tokens };
  const node = parsed.data;
  const photos = await searchExamplePhotos(node.imageQuery || node.label, 3).catch(() => []);
  return {
    node: photos.length
      ? { ...node, images: photos.map((p) => p.url), imageCredits: photos.map((p) => p.credit), imageUrl: photos[0].url }
      : node,
    tokens,
  };
}

export type MapQuestion = { question: string; options: string[] };

export async function generateMapQuestion(opts: {
  schema: SchemaResult;
  rawInput: string;
  progress: string;
  asked: string[];
  language?: string | null;
}): Promise<{ q: MapQuestion | null; tokens: number }> {
  const system = `Tu es Spark, le copilote d'entrepreneurs de Spark Idea. Pose au client UNE question à choix qui fait avancer son projet MAINTENANT : préciser ce qui est encore flou, choisir entre deux chemins, ou, si le projet tourne déjà, ouvrir un nouveau sujet (automatiser, gagner du temps, utiliser l'IA, trouver plus de clients). C'est toi qui mènes : le client répond seulement.
${STYLE}${replyLanguageLine(opts.language)}

${mapBrief(opts.schema, opts.rawInput, opts.progress)}
${opts.asked.length ? `\nDéjà demandé (ne repose pas) :\n${opts.asked.map((a) => `- ${a}`).join("\n")}` : ""}

Réponds UNIQUEMENT en JSON : {"question":"une phrase, 20 mots maximum","options":["réponse courte","réponse courte","réponse courte"]}
3 options, 6 mots maximum chacune, qui couvrent les cas réels.`;
  const msg = await anthropic.messages.create({
    model: HAIKU,
    max_tokens: 2000,
    system,
    messages: [{ role: "user", content: "Ta question." }],
  });
  const tokens = (msg.usage?.input_tokens ?? 0) + (msg.usage?.output_tokens ?? 0);
  const j = lastJson(textOf(msg.content));
  const question = typeof j?.question === "string" ? j.question.trim().slice(0, 200) : "";
  const options = Array.isArray(j?.options)
    ? (j!.options as unknown[]).filter((o): o is string => typeof o === "string" && o.trim() !== "").slice(0, 3).map((o) => o.trim().slice(0, 60))
    : [];
  if (!question || options.length < 2) return { q: null, tokens };
  return { q: { question, options }, tokens };
}
