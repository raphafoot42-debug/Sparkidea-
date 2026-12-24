import Anthropic from "@anthropic-ai/sdk";
import { trackedAnthropic } from "@/lib/ai-usage";
import type { NewsFeed, NewsItem } from "./news-types";

// ---------------------------------------------------------------------------
// « Actus & règles » : les actualités OFFICIELLES pour les entreprises
// (Service-Public Entreprendre, publié par la Direction de l'information
// légale et administrative), triées pour CE projet.
//
// Règles :
// - on n'affiche que des actus du flux officiel, avec leur lien d'origine :
//   l'IA choisit lesquelles concernent le projet, elle n'en invente aucune ;
// - « ce que ça change pour toi » est une explication, présentée comme telle,
//   jamais un conseil juridique ; le lien officiel fait foi ;
// - en cas d'échec (flux indisponible, IA en panne), on renvoie null, jamais
//   d'erreur qui casse la page.
// ---------------------------------------------------------------------------

const FEED_URL = "https://www.service-public.gouv.fr/abonnements/rss/actu-actu-pro.rss";
export const NEWS_SOURCE = "Service-Public Entreprendre (service-public.gouv.fr), actualités pour les professionnels";
const MAX_CANDIDATES = 60;

// Délai maximal : la veille tourne aussi dans la tâche automatique du matin,
// qui doit finir à temps.
const anthropic = trackedAnthropic(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 25_000, maxRetries: 1 }));

function decodeEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function plainText(html: string): string {
  return decodeEntities(decodeEntities(html))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return match ? match[1] : "";
}

// Lit le flux officiel (mis en cache 30 min par Next.js).
export async function fetchOfficialNews(): Promise<NewsItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(FEED_URL, {
      headers: { "User-Agent": "SparkIdea/1.0 (+https://spark-idea-two.vercel.app)", Accept: "application/rss+xml" },
      next: { revalidate: 1800 },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items: NewsItem[] = [];
    for (const block of xml.split("<item>").slice(1)) {
      const title = plainText(tag(block, "title"));
      const link = decodeEntities(tag(block, "link")).trim().replace(/\?xtor=[^#]*$/, "");
      const rawDate = tag(block, "dc:date") || tag(block, "pubDate");
      const date = new Date(rawDate.trim());
      if (!title || !/^https:\/\/(www\.)?service-public\.(gouv\.)?fr\//.test(link) || !Number.isFinite(date.getTime())) continue;
      items.push({ title, link, date: date.toISOString(), summary: plainText(tag(block, "description")).slice(0, 400) });
      if (items.length >= MAX_CANDIDATES) break;
    }
    return items;
  } catch (err) {
    console.error("[news] Flux officiel indisponible :", err);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// L'IA choisit, parmi les actus officielles, celles qui concernent ce projet.
export async function selectNewsForProject(
  projectText: string,
  options: { count: number; explain: boolean },
  preloaded?: NewsItem[]
): Promise<NewsFeed | null> {
  const candidates = preloaded ?? (await fetchOfficialNews());
  if (candidates.length === 0) return null;

  const list = candidates
    .map((c, i) => `[${i}] (${c.date.slice(0, 10)}) ${c.title} — ${c.summary.slice(0, 220)}`)
    .join("\n");

  const system = `Tu fais la veille officielle d'un créateur d'entreprise en France. On te donne son projet et une liste numérotée d'actualités officielles (service-public.gouv.fr). Choisis au maximum ${options.count} actualités qui le concernent VRAIMENT : son statut probable, son activité, ses futurs salariés, ses impôts et cotisations, les aides auxquelles il peut prétendre, ses obligations. Écarte celles qui ne le concernent pas, même si la liste est alors plus courte.

Réponds UNIQUEMENT en JSON, sans texte autour :
{"picks":[{"index":0${options.explain ? ',"why":"Une ou deux phrases, à la deuxième personne, sur ce que ça change concrètement pour ce projet."' : ""}}]}

Règles : n'utilise QUE les numéros de la liste ; n'invente aucune règle, aucun montant ni aucune date qui ne figure pas dans l'actualité ; ${options.explain ? "dans « why », reste prudent (« si tu embauches… », « vérifie si… ») : c'est une explication, pas un conseil juridique ; " : ""}classe de la plus importante à la moins importante pour ce projet.`;

  try {
    const message = await anthropic.messages.create({
      // Tri d'actualités : le modèle standard suffit (plus rapide, moins
      // cher) ; le modèle le plus puissant reste réservé au chat et au plan.
      model: "claude-sonnet-4-6",
      max_tokens: 4000,
      system,
      messages: [{ role: "user", content: `PROJET :\n${projectText.slice(0, 2500)}\n\nACTUALITÉS OFFICIELLES :\n${list}` }],
    });
    const block = message.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") return null;
    const start = block.text.indexOf("{");
    const end = block.text.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(block.text.slice(start, end + 1)) as { picks?: { index?: unknown; why?: unknown }[] };
    const seen = new Set<number>();
    const items: NewsItem[] = [];
    for (const pick of parsed.picks ?? []) {
      const i = typeof pick.index === "number" ? pick.index : -1;
      if (i < 0 || i >= candidates.length || seen.has(i)) continue;
      seen.add(i);
      const why = options.explain && typeof pick.why === "string" ? pick.why.trim().slice(0, 400) : undefined;
      items.push({ ...candidates[i], ...(why ? { why } : {}) });
      if (items.length >= options.count) break;
    }
    return { fetchedAt: new Date().toISOString(), items, source: NEWS_SOURCE };
  } catch (err) {
    console.error("[news] Sélection impossible :", err);
    return null;
  }
}

// Veille des actus (alerte « Du nouveau pour ton projet ») : relit le flux
// officiel (gratuit) et ne relance la sélection par l'IA QUE si
// l'administration a publié quelque chose depuis la dernière fois. Sinon,
// aucun coût. Les actus nouvelles pour ce projet sont repérées dans newLinks.
//
// force (24/12) : le client a changé son projet (empreinte différente, voir
// app/api/news/refresh) — on retrie alors tout de suite avec la nouvelle
// description, même si l'administration n'a rien publié de neuf.
export async function refreshProjectNews(
  previous: NewsFeed | null,
  projectText: string,
  options: { count: number; explain: boolean },
  force = false
): Promise<NewsFeed | null> {
  const candidates = await fetchOfficialNews();
  if (candidates.length === 0) return null;
  if (previous && !force) {
    const since = previous.fetchedAt;
    const published = candidates.some((c) => c.date > since);
    if (!published) return { ...previous, fetchedAt: new Date().toISOString() };
  }
  const next = await selectNewsForProject(projectText, options, candidates);
  if (!next) return null;
  if (previous) {
    const before = new Set(previous.items.map((n) => n.link));
    const present = new Set(next.items.map((n) => n.link));
    const found = next.items.filter((n) => !before.has(n.link)).map((n) => n.link);
    const carried = !previous.newSeen && previous.newLinks ? previous.newLinks.filter((l) => present.has(l)) : [];
    next.newLinks = Array.from(new Set([...carried, ...found]));
    next.newSeen = next.newLinks.length === 0;
    next.emailedLinks = (previous.emailedLinks ?? []).filter((l) => next.newLinks!.includes(l));
  }
  return next;
}

// Actus nouvelles pas encore vues (alerte du tableau de bord).
export function unseenNews(feed: NewsFeed | null | undefined): NewsItem[] {
  if (!feed || feed.newSeen || !feed.newLinks || feed.newLinks.length === 0) return [];
  const wanted = new Set(feed.newLinks);
  return feed.items.filter((n) => wanted.has(n.link));
}

// Pour l'IA personnelle (VIP) : les dernières actus retenues pour le projet.
export function newsBriefForChat(feed: NewsFeed | null | undefined): string {
  if (!feed || feed.items.length === 0) return "";
  const lines = feed.items
    .slice(0, 8)
    .map((n) => `- (${n.date.slice(0, 10)}) ${n.title} — ${n.link}${n.why ? `\n  Pour ce projet : ${n.why}` : ""}`)
    .join("\n");
  return `\n\nACTUALITÉS OFFICIELLES RÉCENTES POUR CE PROJET (service-public.gouv.fr) :
${lines}
Si l'utilisateur parle de règles, d'aides, d'impôts ou d'obligations, appuie-toi sur ces actualités et donne le lien officiel. N'invente aucune règle qui n'y figure pas ; au moindre doute, renvoie vers le lien officiel ou un professionnel.`;
}
