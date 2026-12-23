import crypto from "crypto";
import Anthropic from "@anthropic-ai/sdk";
import { trackedAnthropic } from "@/lib/ai-usage";
import type { SchemaResult } from "./schema-generator";
import {
  REPORT_STEPS,
  SEARCHES_BY_LEVEL,
  SECTION_DEFS,
  SOURCES_BY_LEVEL,
  TESTS_BY_LEVEL,
  type AnalysisLevel,
  type AnalysisV2,
  type Figure,
  type Point,
  type ReportStep,
  type Section,
  type Source,
  type Test,
  type UsefulLink,
} from "@/lib/analysis-types";

// ---------------------------------------------------------------------------
// ANALYSE D'UN PROJET, format 2 (19/12, décidé avec Raphaël).
// Deux appels lancés en même temps, pour que l'attente reste courte :
//  A. « Ton projet en profondeur » : Spark cherche sur le web (le nombre de
//     recherches monte avec le forfait) et rédige les 9 sections, avec des
//     chiffres reliés à leurs sources ;
//  B. atouts, freins, priorité, objectif du mois, tests et analyse complète,
//     à partir du schéma du projet (pas de recherche).
// Règle stricte : aucun chiffre inventé. Une source n'est gardée que si son
// adresse a vraiment été lue par la recherche web ; sa citation est celle que
// la recherche renvoie, jamais un texte écrit par l'IA.
// Starter et Pro : Claude Sonnet 4.6 · Élite et au-dessus : Claude Opus 5.5.
// Les tokens consommés sont comptés sur le forfait du client (route appelante).
// ---------------------------------------------------------------------------

const anthropic = trackedAnthropic(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 270_000, maxRetries: 0 }));

function modelFor(level: AnalysisLevel): string {
  return level >= 2 ? "claude-opus-5-5" : "claude-sonnet-4-6";
}

// Empreinte du projet : seulement ce qui change le fond de l'analyse (pas les
// données de la Concurrence, rangées elles aussi dans schemaData).
export function schemaHashOf(schema: SchemaResult, rawInput: string): string {
  const core = {
    t: schema.projectTitle,
    s: schema.overallScore,
    c: schema.criteria,
    n: schema.nodes.filter((n) => !n.auto).map((n) => [n.type, n.label, n.comment]),
    r: rawInput,
  };
  return crypto.createHash("sha256").update(JSON.stringify(core)).digest("hex").slice(0, 32);
}

// --- lecture prudente de la réponse ----------------------------------------

export function lastJson(text: string): Record<string, unknown> | null {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const t = fence ? fence[1] : text;
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(t.slice(start, end + 1));
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function textOf(content: unknown[]): string {
  return content
    .map((b) => (b && typeof b === "object" && (b as { type?: unknown }).type === "text" ? String((b as { text?: unknown }).text ?? "") : ""))
    .join("");
}

function str(x: unknown, max: number): string {
  return typeof x === "string" ? x.replace(/\[\d+\]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function strList(x: unknown, max: number, each: number): string[] {
  return Array.isArray(x) ? x.map((v) => str(v, each)).filter(Boolean).slice(0, max) : [];
}

function arr(x: unknown): Record<string, unknown>[] {
  return Array.isArray(x) ? x.filter((v): v is Record<string, unknown> => !!v && typeof v === "object") : [];
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Pages réellement lues : adresse, titre, date et passages cités.
type ReadPage = { title: string; date: string; quote: string };
export function pagesRead(content: unknown[]): Map<string, ReadPage> {
  const pages = new Map<string, ReadPage>();
  const add = (url: unknown, title: unknown, date: unknown, quote: unknown) => {
    if (typeof url !== "string" || !/^https?:\/\//.test(url)) return;
    const cur = pages.get(url) ?? { title: "", date: "", quote: "" };
    if (!cur.title && typeof title === "string") cur.title = title.slice(0, 160);
    if (!cur.date && typeof date === "string") cur.date = date.slice(0, 40);
    if (!cur.quote && typeof quote === "string" && quote.trim()) cur.quote = quote.replace(/\s+/g, " ").trim().slice(0, 220);
    pages.set(url, cur);
  };
  const walk = (node: unknown, depth: number) => {
    if (depth > 7 || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((n) => walk(n, depth + 1));
      return;
    }
    const o = node as Record<string, unknown>;
    if (typeof o.url === "string") add(o.url, o.title, o.page_age, o.cited_text);
    for (const k of ["content", "citations", "results"]) if (k in o) walk(o[k], depth + 1);
  };
  for (const b of content) {
    if (!b || typeof b !== "object") continue;
    const type = (b as { type?: unknown }).type;
    if (type === "text") walk((b as { citations?: unknown }).citations, 0);
    else if (typeof type === "string" && type.endsWith("_tool_result")) walk(b, 0);
  }
  return pages;
}

export async function createWithSearch(model: string, system: string, user: string, maxUses: number, maxTokens: number) {
  // Recherche web récente, puis version de base, puis sans recherche (la page
  // reste utile, simplement sans sources).
  const attempts: (string | null)[] = maxUses > 0 ? ["web_search_20260318", "web_search_20250305", null] : [null];
  let lastErr: unknown = null;
  for (const type of attempts) {
    try {
      return await anthropic.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: "user", content: user }],
        ...(type ? { tools: [{ type, name: "web_search", max_uses: maxUses, user_location: { type: "approximate", country: "FR" } }] as never } : {}),
      });
    } catch (err) {
      lastErr = err;
      if ((err as { status?: number }).status !== 400) break;
    }
  }
  throw lastErr;
}

// Ce que le client a déjà fait (actions, résultats de Spark, chiffres) :
// ajouté à la fiche du projet pour que l'analyse parle de son avancement.
function projectBrief(schema: SchemaResult, rawInput: string, progress = ""): string {
  return projectBriefBase(schema, rawInput) + (progress ? `\n\nOÙ EN EST LE CLIENT (à prendre en compte : dis ce qui avance, ce qui bloque, et adapte la suite) :\n${progress.slice(0, 3000)}` : "");
}
function projectBriefBase(schema: SchemaResult, rawInput: string): string {
  const criteria = Object.entries(schema.criteria)
    .map(([k, c]) => `- ${k} : ${c.score}/5 — ${c.note}`)
    .join("\n");
  const nodes = schema.nodes.map((n) => `- [${n.type}] ${n.label} : ${n.comment}`).join("\n");
  return `PROJET : « ${schema.projectTitle} »
DESCRIPTION DU FONDATEUR : ${rawInput.slice(0, 1500)}
NOTE GLOBALE : ${schema.overallScore}/10
CRITÈRES :
${criteria}
POINTS DU SCHÉMA :
${nodes}`;
}

const STYLE = `Style : français simple, phrases courtes, deuxième personne (« tu »). Concret et propre à CE projet, jamais une phrase qui irait à n'importe quelle idée. Pas d'emoji, pas de phrase motivante creuse.
Règle absolue : n'invente aucun chiffre, aucun prix de marché, aucun nom d'entreprise. Un ordre de grandeur que tu proposes toi-même (prix à tester, budget, nombre de clients visé) est présenté comme une estimation à vérifier.`;

// --- A. Ton projet en profondeur (avec recherche web) ------------------------

async function generateSections(schema: SchemaResult, rawInput: string, level: AnalysisLevel, search: boolean, progress: string) {
  const vip = level >= 4;
  const sections = SECTION_DEFS.map((s) => `"${s.key}" (${s.title})`).join(", ");
  const system = `Tu es Spark, le conseiller d'un créateur d'entreprise. Tu prépares « Ton projet en profondeur » : 9 fiches courtes et utiles pour avancer et gagner de l'argent.

${projectBrief(schema, rawInput, progress)}

${search ? `Commence par chercher sur le web des informations fiables et récentes sur ce marché en France (taille, demande, prix pratiqués, règles à respecter). ${level >= 2 ? "Privilégie les études, les statistiques officielles et la presse économique." : "Reste sur l'essentiel."}` : "Tu n'as pas accès au web : \"sources\" et \"links\" restent vides et chaque chiffre est une estimation de ta part (\"src\": null)."}

${STYLE}
Un chiffre de marché n'est donné que s'il vient d'une page que tu as lue : indique alors le numéro de cette source dans "src". Sinon "src" vaut null et le chiffre doit être une estimation de ta part, présentée comme telle dans "label".

Réponds uniquement en JSON, sans texte autour :
{
  "sources": [{"n": 1, "url": "adresse exacte d'une page lue", "kind": "Étude | Presse | Statistiques officielles | Site officiel | Article | Rapport sectoriel"}],
  "links": [{"url": "adresse exacte d'une page lue, utile pour agir (démarches, outil officiel, annuaire)", "title": "titre court", "kind": "Site officiel | Guide | Outil", "desc": "à quoi elle sert, une phrase"}],
  "sections": {
    "<clé>": {
      "summary": ["2 ou 3 paragraphes de 2 à 3 phrases"],
      "figures": [{"value": "chiffre court (ex : 4 sur 10, ≈ 150 €)", "label": "ce qu'il veut dire", "src": 1}],
      "meaning": "Ce que ça veut dire pour toi : une action concrète, une ou deux phrases",
      "template": ${level >= 1 ? '"pour la clé clients uniquement : un message prêt à envoyer à un premier client, 2 à 4 phrases ; vide pour les autres"' : '""'},
      "method": ${vip ? '["la méthode exacte, pas à pas : 2 à 4 étapes très précises (quoi, quand, combien, quelle phrase dire)"]' : "[]"}
    }
  }
}
Les 9 clés de "sections", toutes obligatoires : ${sections}.
"figures" : 0 à 4 par fiche, seulement quand ils aident à décider. Pour "budget" : ce qu'il faut pour démarrer, le seuil de rentabilité et la marge par vente, en estimations. Pour "demarches" : statut, règles propres à cette activité, assurance ; renvoie vers l'organisme officiel compétent plutôt que d'affirmer un détail incertain.
"sources" : au plus ${SOURCES_BY_LEVEL[level]}. "links" : au plus 3.`;

  const res = await createWithSearch(modelFor(level), system, "Prépare les 9 fiches de ce projet.", search ? SEARCHES_BY_LEVEL[level] : 0, level >= 2 ? 12_000 : 9_000);
  const content = (res as unknown as { content: unknown[] }).content;
  const data = lastJson(textOf(content));
  if (!data) throw new Error("Fiches illisibles");
  const read = pagesRead(content);

  // Sources : seulement les pages vraiment lues, renumérotées dans l'ordre.
  const renum = new Map<number, number>();
  const sources: Source[] = [];
  for (const s of arr(data.sources)) {
    const url = typeof s.url === "string" ? s.url : "";
    const page = read.get(url);
    if (!page || sources.some((x) => x.url === url) || sources.length >= SOURCES_BY_LEVEL[level]) continue;
    sources.push({
      url,
      title: page.title || domainOf(url),
      domain: domainOf(url),
      kind: str(s.kind, 40) || "Article",
      date: page.date,
      quote: page.quote,
    });
    if (typeof s.n === "number") renum.set(s.n, sources.length);
  }
  const links: UsefulLink[] = [];
  for (const l of arr(data.links)) {
    const url = typeof l.url === "string" ? l.url : "";
    if (!read.has(url) || links.some((x) => x.url === url) || links.length >= 3) continue;
    links.push({ url, title: str(l.title, 90) || read.get(url)!.title || domainOf(url), domain: domainOf(url), kind: str(l.kind, 30), desc: str(l.desc, 160) });
  }

  const raw = (data.sections && typeof data.sections === "object" ? data.sections : {}) as Record<string, unknown>;
  const out: Section[] = SECTION_DEFS.map((def) => {
    const s = (raw[def.key] && typeof raw[def.key] === "object" ? raw[def.key] : {}) as Record<string, unknown>;
    const figures: Figure[] = arr(s.figures)
      .map((f) => {
        const n = typeof f.src === "number" ? renum.get(f.src) ?? null : null;
        // Un chiffre annoncé comme sourcé dont la source n'a pas été lue est retiré.
        if (typeof f.src === "number" && n === null) return null;
        return { value: str(f.value, 30), label: str(f.label, 110), src: n };
      })
      .filter((f): f is Figure => !!f && !!f.value && !!f.label)
      .slice(0, 4);
    return {
      key: def.key,
      title: def.title,
      sub: def.sub,
      summary: strList(s.summary, 3, 600),
      figures,
      meaning: str(s.meaning, 400),
      template: def.key === "clients" && level >= 1 ? str(s.template, 600) : "",
      method: vip ? strList(s.method, 4, 400) : [],
    };
  });
  if (out.filter((s) => s.summary.length > 0).length < 5) throw new Error("Fiches incomplètes");
  return { sections: out, sources, links };
}

// --- B. Atouts, freins, tests et analyse complète -----------------------------

async function generateCore(schema: SchemaResult, rawInput: string, level: AnalysisLevel, progress: string) {
  const vip = level >= 4;
  const nTests = TESTS_BY_LEVEL[level];
  const steps = REPORT_STEPS[level].map((t, i) => `${i + 1}. ${t}`).join("\n");
  const system = `Tu es Spark, le conseiller d'un créateur d'entreprise. Tu rédiges son analyse : ce qui joue pour lui, ce qui peut le freiner, ce qu'il doit vérifier avant d'investir, et un plan pour avancer et gagner ses premiers euros.

${projectBrief(schema, rawInput, progress)}

${STYLE}

Réponds uniquement en JSON, sans texte autour :
{
  "forces": [3 objets {"title": "titre court (8 mots max)", "why": ["1 ou 2 paragraphes de 2 à 3 phrases"], "todo": "Ce que tu peux faire : une action concrète", "method": ${vip ? '["la méthode exacte : 1 à 3 étapes très précises"]' : "[]"}}],
  "freins": [3 objets du même format, sur les vrais risques],
  "priority": {"title": "LA chose à faire cette semaine, en une phrase", "detail": "pourquoi et comment, deux phrases", "track": "marketing ou technique"},
  "goal": {"metric": "clients | revenue | audience", "target": nombre entier réaliste pour le mois prochain, "label": "l'objectif en une phrase, ex : 5 clients, soit environ 450 € par mois"},
  "tests": [${nTests} objets {"q": "l'hypothèse sous forme de question", "why": "pourquoi c'est important, une phrase", "how": ["2 ou 3 étapes pour le tester"], "ok": "c'est validé si… (un critère chiffré)", "time": "durée", "cost": "coût estimé", "track": "marketing ou technique", "tip": ${vip ? '"l\'astuce de terrain qui fait la différence, une phrase précise"' : '""'}}],
  "report": [une étape par titre ci-dessous, dans cet ordre : {"title": "le titre exact", "paragraphs": ["2 à 4 paragraphes de 2 à 4 phrases"], "quote": "une phrase clé à retenir, ou vide"}]
}
Les tests vont du plus important au moins important.
Étapes de "report" :
${steps}
Dans « Comprendre ton idée », explique la note de ${schema.overallScore}/10 et dis ce qu'il faut prouver pour la faire monter.${vip ? " L'étape « La méthode exacte… » est un vrai pas à pas, jour par jour." : ""}`;

  const res = await anthropic.messages.create({
    model: modelFor(level),
    max_tokens: level >= 2 ? 12_000 : 9_000,
    system,
    messages: [{ role: "user", content: "Rédige l'analyse de ce projet." }],
  });
  const data = lastJson(textOf((res as unknown as { content: unknown[] }).content));
  if (!data) throw new Error("Analyse illisible");

  const point = (p: Record<string, unknown>): Point => ({
    title: str(p.title, 90),
    why: strList(p.why, 2, 600),
    todo: str(p.todo, 300),
    method: vip ? strList(p.method, 3, 400) : [],
  });
  const track = (x: unknown): "marketing" | "technique" => (x === "technique" ? "technique" : "marketing");
  const forces = arr(data.forces).map(point).filter((p) => p.title).slice(0, 3);
  const freins = arr(data.freins).map(point).filter((p) => p.title).slice(0, 3);
  const tests: Test[] = arr(data.tests)
    .map((t) => ({
      q: str(t.q, 200),
      why: str(t.why, 300),
      how: strList(t.how, 3, 220),
      ok: str(t.ok, 220),
      time: str(t.time, 30),
      cost: str(t.cost, 40),
      tip: vip ? str(t.tip, 300) : "",
      track: track(t.track),
      status: 0 as const,
    }))
    .filter((t) => t.q && t.ok)
    .slice(0, nTests);
  const wanted = REPORT_STEPS[level];
  const report: ReportStep[] = arr(data.report)
    .map((s, i) => ({ title: wanted[i] ?? "", paragraphs: strList(s.paragraphs, 5, 900), quote: str(s.quote, 200) }))
    .filter((s) => s.title && s.paragraphs.length > 0);
  const pr = (data.priority && typeof data.priority === "object" ? data.priority : {}) as Record<string, unknown>;
  const g = (data.goal && typeof data.goal === "object" ? data.goal : {}) as Record<string, unknown>;
  const metric = g.metric === "revenue" || g.metric === "audience" ? g.metric : "clients";
  const target = typeof g.target === "number" && g.target > 0 ? Math.round(g.target) : 0;

  if (forces.length < 2 || freins.length < 2 || tests.length < Math.min(3, nTests) || report.length < 2) throw new Error("Analyse incomplète");
  return {
    forces,
    freins,
    priority: { title: str(pr.title, 200), detail: str(pr.detail, 400), track: track(pr.track) },
    goal: target ? { metric: metric as "clients" | "revenue" | "audience", target, label: str(g.label, 160) } : null,
    tests,
    report,
  };
}

// search = false pendant l'essai gratuit : la recherche web gonfle beaucoup
// les tokens lus, et l'essai n'en a que 80 000.
export async function generateAnalysis(
  schema: SchemaResult,
  rawInput: string,
  level: AnalysisLevel,
  search: boolean,
  progress = ""
): Promise<AnalysisV2> {
  const [a, b] = await Promise.all([
    generateSections(schema, rawInput, level, search, progress),
    generateCore(schema, rawInput, level, progress),
  ]);
  return {
    v: 2,
    level,
    schemaHash: schemaHashOf(schema, rawInput),
    generatedAt: new Date().toISOString(),
    ...b,
    ...a,
  };
}

// --- L'avis de Spark sur les chiffres ----------------------------------------
// Court, sur Claude Haiku (quelques centimes pour mille avis), et gardé en
// mémoire : il n'est réécrit que quand les actions ou les chiffres changent
// (avant : un appel à CHAQUE visite de la page).
export async function generateProgressSummary(
  projectTitle: string,
  stats: { totalDone: number; marketingDone: number; techniqueDone: number; clients: number; revenue: number; audience: number; checkIns: number }
): Promise<string | null> {
  const system = `Tu es Spark. En 2 ou 3 phrases courtes, en français, à la deuxième personne, donne une lecture honnête de la progression du projet « ${projectTitle} » : ce qui avance, ce qui traîne, et une seule chose à faire maintenant. Pas de titre, pas de liste, pas d'emoji.
Chiffres : ${stats.totalDone} actions faites (${stats.marketingDone} marketing, ${stats.techniqueDone} technique). Dernier check-in : ${stats.clients} clients, ${stats.revenue} € de revenu, ${stats.audience} d'audience. ${stats.checkIns} check-ins au total.`;
  try {
    const res = await anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 250,
      system,
      messages: [{ role: "user", content: "Ton avis." }],
    });
    const t = textOf((res as unknown as { content: unknown[] }).content).trim();
    return t ? t.slice(0, 600) : null;
  } catch (err) {
    console.error("[analyse] avis indisponible :", err);
    return null;
  }
}
