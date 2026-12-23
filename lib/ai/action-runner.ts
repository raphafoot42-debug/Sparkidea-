import type { SchemaResult } from "./schema-generator";
import { createWithSearch, lastJson, pagesRead, textOf } from "./analysis-generator";
import {
  cleanActionData,
  cleanLinks,
  domainOfUrl,
  type ActionData,
  type ActionResult,
} from "@/lib/action-types";

// « Laisser Spark faire » et « Spark a trouvé pour toi » (23/12).
// Spark cherche sur le web et prépare tout ce qui se fait depuis un
// ordinateur : listes, comparatifs, calculs, messages prêts à envoyer.
// Il n'envoie rien, ne paie rien et ne signe rien à la place du client.

const OPUS = "claude-opus-5-5";
const SONNET = "claude-sonnet-4-6";

const STYLE = `Français simple, phrases courtes, « tu ». Pas d'emoji. N'invente aucun nom, aucun chiffre, aucune adresse : ce qui vient du web doit venir d'une page que tu as vraiment lue. Une estimation à toi est dite « environ » ou « à vérifier ».`;

function brief(schema: SchemaResult, rawInput: string): string {
  return `PROJET : « ${schema.projectTitle} »
DESCRIPTION DU FONDATEUR : ${rawInput.slice(0, 1200)}
POINTS CLÉS :
${schema.nodes.slice(0, 14).map((n) => `- ${n.label} : ${n.comment}`).join("\n")}`;
}

function s(x: unknown, max: number): string {
  return typeof x === "string" ? x.trim().slice(0, max) : "";
}

export async function runSparkAction(opts: {
  schema: SchemaResult;
  rawInput: string;
  title: string;
  detail: string;
  data: ActionData | null;
  strong: boolean; // Opus (Élite et plus) ou Sonnet (cadeau)
  searches: number;
}): Promise<Omit<ActionResult, "gift">> {
  const { schema, rawInput, title, detail, data } = opts;
  const system = `Tu es Spark. Le client t'a confié une action de son projet : tu la fais à sa place, le plus loin possible.

${brief(schema, rawInput)}

L'ACTION : ${title}
${data?.why ? `Pourquoi : ${data.why}\n` : ""}${data?.steps.length ? `Étapes : ${data.steps.join(" / ")}\n` : ""}Guide : ${detail.slice(0, 1500)}

Ce que tu fais : tu cherches sur le web, tu compares, tu calcules, tu rédiges. Tu rends un résultat utilisable tout de suite (noms et liens trouvés, chiffres, textes prêts à copier).
Ce que tu ne fais pas : envoyer un message, appeler, payer, s'inscrire, signer. Si l'action le demande, prépare tout et dis au client ce qu'il lui reste à faire.

${STYLE}

Réponds uniquement en JSON :
{"summary": "ce que tu as fait, 1 ou 2 phrases", "items": [jusqu'à 8 objets {"title": "nom, élément ou titre du texte", "sub": "le détail utile : contact, chiffre, ou le texte prêt à copier (400 caractères maximum)", "url": "adresse de la page lue, ou vide"}], "next": "ce qu'il reste à faire au client, une phrase"}`;

  const res = await createWithSearch(opts.strong ? OPUS : SONNET, system, "Fais cette action pour moi.", opts.searches, 6000);
  const content = (res as unknown as { content: unknown[] }).content;
  const json = lastJson(textOf(content));
  if (!json) throw new Error("Résultat illisible");
  const read = pagesRead(content);
  const items = (Array.isArray(json.items) ? json.items : [])
    .map((i) => (i && typeof i === "object" ? (i as Record<string, unknown>) : {}))
    .map((i) => {
      const url = s(i.url, 400);
      return { title: s(i.title, 120), sub: s(i.sub, 400), status: null, url: read.has(url) ? url : "" };
    })
    .filter((i) => i.title)
    .slice(0, 8);
  const summary = s(json.summary, 600);
  if (!summary && items.length === 0) throw new Error("Résultat vide");
  return { at: new Date().toISOString(), summary, items, next: s(json.next, 300) };
}

export type FoundItem = { title: string; detail: string; data: ActionData };

export async function generateFound(opts: {
  schema: SchemaResult;
  rawInput: string;
  doneTitles: string[];
  count: number;
}): Promise<FoundItem[]> {
  const { schema, rawInput, doneTitles, count } = opts;
  const system = `Tu es Spark. Tu cherches sur le web de VRAIES occasions pour ce projet, près de chez le client si le projet est local : un partenaire possible, un client possible, un événement, une aide ou un appel à projets.

${brief(schema, rawInput)}
${doneTitles.length ? `DÉJÀ FAIT PAR LE CLIENT : ${doneTitles.slice(-12).join(" / ")}` : ""}

Chaque occasion doit venir d'une page que tu as lue, récente si possible. Pas d'occasion inventée : mieux vaut en rendre moins.

${STYLE}

Réponds uniquement en JSON :
{"items": [jusqu'à ${count} objets {"label": "Partenaire, Client, Événement ou Aide", "title": "l'occasion en une phrase (12 mots maximum)", "why": "pourquoi c'est bon pour lui, une phrase", "steps": ["3 étapes courtes"], "guide": "2 à 4 phrases pour bien s'y prendre", "links": [{"name": "nom de la page", "desc": "6 mots maximum", "url": "adresse de la page lue"}], "ok": "c'est fait quand…", "spark": "ce que Spark peut faire ensuite, 10 mots maximum, commence par « Spark »", "effort": "small, medium ou big", "minutes": 30}]}`;

  const res = await createWithSearch(OPUS, system, "Trouve des occasions pour mon projet.", 4, 6000);
  const content = (res as unknown as { content: unknown[] }).content;
  const json = lastJson(textOf(content));
  if (!json) return [];
  const read = pagesRead(content);
  const out: FoundItem[] = [];
  for (const raw of Array.isArray(json.items) ? json.items : []) {
    if (!raw || typeof raw !== "object") continue;
    const i = raw as Record<string, unknown>;
    // Preuve obligatoire : au moins un lien vers une page vraiment lue.
    const links = cleanLinks(i.links).filter((l) => read.has(l.url) || [...read.keys()].some((u) => domainOfUrl(u) === domainOfUrl(l.url)));
    const title = s(i.title, 90);
    if (!title || links.length === 0) continue;
    const data = cleanActionData({ ...i, v: 2, links, label: s(i.label, 30) || "Occasion", result: null });
    if (!data) continue;
    out.push({ title, detail: s(i.guide, 1500) || data.why, data });
    if (out.length >= count) break;
  }
  return out;
}
