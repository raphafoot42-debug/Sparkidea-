import Anthropic from "@anthropic-ai/sdk";
import { trackedAnthropic } from "@/lib/ai-usage";
import type { CompetitorProfile, MarketBusiness, UniqueIdea } from "../market-types";

// ---------------------------------------------------------------------------
// Espace Concurrence, partie IA :
// 1. la fiche d'un concurrent (ce qu'il propose, ce qui le distingue, ses
//    points faibles, comment le battre), lue par Spark sur ses pages
//    publiques avec la recherche web. RIEN d'inventé : si Spark ne trouve
//    rien de fiable, la fiche le dit ;
// 2. « Ce qui te rendra unique » : une série d'idées pour se démarquer,
//    générée d'un coup pour que « autre idée » soit instantané.
// Modèle rapide et peu cher (Claude Haiku) : ces textes sont courts.
// ---------------------------------------------------------------------------

const anthropic = trackedAnthropic(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 55_000, maxRetries: 1 }));
const MODEL = "claude-haiku-5-5";

function lastJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function textOf(content: unknown[]): string {
  return content
    .map((b) => (b && typeof b === "object" && (b as { type?: unknown }).type === "text" ? String((b as { text?: unknown }).text ?? "") : ""))
    .join("");
}

function str(x: unknown, max: number): string {
  return typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function strList(x: unknown, max: number, each: number): string[] {
  return Array.isArray(x) ? x.map((v) => str(v, each)).filter(Boolean).slice(0, max) : [];
}

// Adresses des pages réellement lues par la recherche web : résultats de
// recherche (directs ou passés par l'exécution de code) et citations du texte.
function searchedUrls(content: unknown[]): string[] {
  const urls: string[] = [];
  const walk = (node: unknown, depth: number) => {
    if (depth > 6 || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((n) => walk(n, depth + 1));
      return;
    }
    const o = node as Record<string, unknown>;
    if (typeof o.url === "string" && /^https?:\/\//.test(o.url)) urls.push(o.url);
    for (const k of ["content", "citations", "results"]) if (k in o) walk(o[k], depth + 1);
  };
  for (const b of content) {
    if (!b || typeof b !== "object") continue;
    const type = (b as { type?: unknown }).type;
    if (type === "text") walk((b as { citations?: unknown }).citations, 0);
    else if (typeof type === "string" && type.endsWith("_tool_result")) walk(b, 0);
  }
  return Array.from(new Set(urls));
}

async function createWithSearch(system: string, user: string) {
  // La recherche web existe en deux versions selon les modèles : on essaie la
  // plus récente, puis la version de base si l'API la refuse.
  const versions = ["web_search_20260318", "web_search_20250305"];
  let lastErr: unknown = null;
  for (const type of versions) {
    try {
      return await anthropic.messages.create({
        model: MODEL,
        max_tokens: 5000,
        system,
        messages: [{ role: "user", content: user }],
        tools: [{ type, name: "web_search", max_uses: 4, user_location: { type: "approximate", country: "FR" } }] as never,
      });
    } catch (err) {
      lastErr = err;
      const status = (err as { status?: number }).status;
      if (status !== 400) break;
    }
  }
  throw lastErr;
}

export async function profileCompetitor(
  b: MarketBusiness,
  context: { activity: string; city: string; projectText: string; website?: string | null }
): Promise<CompetitorProfile | null> {
  const system = `Tu es Spark, l'assistant de Spark Idea. Tu prépares la fiche d'UN concurrent pour un client qui lance son projet. Tu cherches sur le web (site de l'entreprise, fiches Google, PagesJaunes, TripAdvisor, réseaux sociaux, articles) et tu ne rapportes QUE ce que tu as lu.

Règles strictes :
- vérifie qu'il s'agit bien de CET établissement (nom et adresse) ; s'il y a un doute, ne t'en sers pas ;
- n'invente rien : pas de produit, de prix, d'horaire ni d'avis que tu n'as pas lus ;
- ne cite jamais le nom d'une personne (gérant, client, auteur d'avis) ;
- français simple, tutoiement, phrases courtes, sans jargon ;
- si tu ne trouves rien de fiable, mets "found": false et laisse les champs vides.

Réponds UNIQUEMENT en JSON, sans texte autour :
{"found":true,"website":"https://… ou null","offer":"2 à 3 phrases : ce qu'elle propose aux clients (produits, services, gammes, prix s'ils sont publics)","distinct":"1 à 2 phrases : ce qui la distingue des autres","weak":["2 à 4 points faibles relevés dans les avis publics ou visibles sur place (courts)"],"beat":"3 à 4 phrases concrètes : comment le client peut faire mieux qu'elle avec son propre projet"}`;
  const user = `ÉTABLISSEMENT À ÉTUDIER
Nom : ${b.name}
Adresse : ${b.address}
Activité : ${context.activity}
${context.website ? `Site connu : ${context.website}\n` : ""}
PROJET DU CLIENT (pour la partie « comment la battre ») :
${context.projectText.slice(0, 1500)}`;
  try {
    const msg = await createWithSearch(system, user);
    const content = msg.content as unknown[];
    const data = lastJson(textOf(content)) as Record<string, unknown> | null;
    if (!data) return null;
    const sources = searchedUrls(content).slice(0, 6);
    const found = data.found === true && sources.length > 0;
    const website = str(data.website, 300);
    return {
      offer: found ? str(data.offer, 700) : "",
      distinct: found ? str(data.distinct, 500) : "",
      weak: found ? strList(data.weak, 4, 200) : [],
      beat: found ? str(data.beat, 900) : "",
      website: /^https?:\/\//.test(website) ? website : null,
      sources,
      ...(found ? {} : { noInfo: true }),
      at: new Date().toISOString(),
    };
  } catch (err) {
    console.error("[market-intel] Fiche concurrent impossible :", err);
    return null;
  }
}

const TYPES = ["Produit", "Service", "Horaires", "Lieu", "Prix", "Expérience"];
const DIFF = ["Facile", "Moyen", "Exigeant"] as const;

export async function generateUniqueIdeas(context: {
  projectText: string;
  city: string;
  activity: string;
  competitorCount: number;
  nearestNames: string[];
  keptTitles: string[];
}): Promise<UniqueIdea[] | null> {
  const system = `Tu es Spark, l'assistant de Spark Idea. Tu proposes au client des idées CONCRÈTES pour que son projet ait quelque chose qu'aucun concurrent autour de lui n'a : un produit signature, un service, des horaires, un lieu, un prix, une expérience.

Règles :
- 9 idées variées, réalistes pour un petit budget, adaptées à SON projet et à SA ville ;
- pas de banalités (« soigner l'accueil », « être sur les réseaux ») ;
- ne prétends pas savoir ce que font les concurrents : parle de ce que le client peut faire ;
- français simple, tutoiement, phrases courtes ;
- "effect" de 1 à 5 (impact attendu sur les clients), "cost" de 1 à 3 (€ / €€ / €€€).

Réponds UNIQUEMENT en JSON :
{"ideas":[{"title":"6 à 9 mots","summary":"1 phrase","type":"${TYPES.join("|")}","cost":1,"effect":4,"difficulty":"Facile|Moyen|Exigeant","why":"2 à 3 phrases : pourquoi ça marche ici","steps":["3 à 5 étapes concrètes"],"risks":["1 à 3 points qui peuvent coincer"],"conclusion":"2 phrases : à quoi s'attendre si c'est bien fait"}]}`;
  const user = `PROJET :
${context.projectText.slice(0, 2000)}

MARCHÉ : ${context.activity} à ${context.city}, ${context.competitorCount} entreprises déclarées.
${context.nearestNames.length ? `Les plus proches : ${context.nearestNames.slice(0, 8).join(", ")}.` : ""}
${context.keptTitles.length ? `Idées déjà gardées par le client (ne les répète pas) : ${context.keptTitles.join(" ; ")}.` : ""}`;
  try {
    const msg = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 8000,
      system,
      messages: [{ role: "user", content: user }],
    });
    const data = lastJson(textOf(msg.content as unknown[])) as { ideas?: unknown } | null;
    if (!data || !Array.isArray(data.ideas)) return null;
    const stamp = Date.now().toString(36);
    const ideas: UniqueIdea[] = [];
    data.ideas.forEach((raw, i) => {
      if (!raw || typeof raw !== "object") return;
      const r = raw as Record<string, unknown>;
      const title = str(r.title, 90);
      if (!title) return;
      const type = TYPES.includes(String(r.type)) ? String(r.type) : "Produit";
      const cost = Math.min(3, Math.max(1, Math.round(Number(r.cost) || 1))) as 1 | 2 | 3;
      const effect = Math.min(5, Math.max(1, Math.round(Number(r.effect) || 3))) as 1 | 2 | 3 | 4 | 5;
      const difficulty = (DIFF as readonly string[]).includes(String(r.difficulty)) ? (String(r.difficulty) as UniqueIdea["difficulty"]) : "Moyen";
      ideas.push({
        id: `${stamp}-${i}`,
        title,
        summary: str(r.summary, 220),
        type,
        cost,
        effect,
        difficulty,
        why: str(r.why, 600),
        steps: strList(r.steps, 5, 220),
        risks: strList(r.risks, 3, 220),
        conclusion: str(r.conclusion, 400),
      });
    });
    return ideas.length > 0 ? ideas.slice(0, 12) : null;
  } catch (err) {
    console.error("[market-intel] Idées impossibles :", err);
    return null;
  }
}
