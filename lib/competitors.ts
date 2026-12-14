import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { MarketBusiness, MarketGroup, MarketQuery, MarketScan } from "./market-types";

// ---------------------------------------------------------------------------
// Concurrence RÉELLE près de chez le client, à partir de sources publiques :
// - geo.api.gouv.fr : la commune (code INSEE, département) ;
// - recherche-entreprises.api.gouv.fr : l'annuaire officiel des entreprises
//   (données INSEE / RNE), filtré par code d'activité (NAF) et par lieu.
//
// Règles (voir PLAN-COMPLET-SPARK-IDEA.md, section D) :
// - on n'affiche QUE ce que l'annuaire renvoie : aucun nom inventé ;
// - jamais de nom de personne (on ignore les dirigeants), et on écarte les
//   entreprises dont la diffusion est restreinte (statut_diffusion ≠ « O ») ;
// - la source est toujours affichée ;
// - en cas d'échec ou de doute (projet 100 % en ligne, ville introuvable),
//   on renvoie null : l'analyse continue sans ce bloc, jamais d'erreur.
// ---------------------------------------------------------------------------

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = "claude-sonnet-4-6";
const SOURCE = "Annuaire des entreprises (recherche-entreprises.api.gouv.fr, données INSEE et RNE)";
const MAX_ITEMS_PER_GROUP = 25;

const ResolutionSchema = z.object({
  local: z.boolean(),
  city: z.string().max(80).nullable(),
  activities: z
    .array(z.object({ naf: z.string().regex(/^\d{2}\.\d{2}[A-Z]$/), label: z.string().max(120) }))
    .max(2),
  keyword: z.string().max(40).nullable(),
});
type Resolution = z.infer<typeof ResolutionSchema>;

async function resolveMarket(projectText: string): Promise<Resolution | null> {
  const system = `Tu identifies, pour un projet de création d'entreprise en France, où et parmi quelles entreprises chercher ses concurrents directs dans l'annuaire officiel des entreprises.

Réponds UNIQUEMENT en JSON, sans texte autour :
{"local": true, "city": "Saint-Étienne", "activities": [{"naf": "47.64Z", "label": "Commerce de détail d'articles de sport en magasin spécialisé"}], "keyword": "plongée"}

Règles :
- "local" = false si le projet est 100 % en ligne ou n'a aucun lieu précis en France ; sinon true.
- "city" = la commune française principale où le projet s'installe ou exerce, telle que citée ; null si aucune.
- "activities" = 1 ou 2 codes NAF rév. 2 (format 00.00X) des entreprises qui vendent la même chose au même public, c'est-à-dire ses vrais concurrents directs, avec le libellé officiel du code. Mets d'abord le code de l'activité PRINCIPALE du projet (ce qu'il vend surtout), puis éventuellement celui de son principal service annexe. Tableau vide si tu n'es pas sûr.
- "keyword" = UN SEUL mot, le plus distinctif du métier, tel qu'il apparaîtrait dans le nom d'une entreprise du secteur (ex. « plongée », « boulangerie », « vélo », « coiffure »), sans article ni pluriel ; null si aucun mot ne distingue ce métier.`;

  const message = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 250,
    // Température 0 : la même description de projet donne la même recherche
    // d'une analyse à l'autre (résultats réguliers, pas au hasard).
    temperature: 0,
    system,
    messages: [{ role: "user", content: projectText.slice(0, 3000) }],
  });
  const block = message.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") return null;
  const text = block.text;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return ResolutionSchema.parse(JSON.parse(text.slice(start, end + 1)));
  } catch {
    return null;
  }
}

async function fetchJson(url: string, timeoutMs = 6000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

type Commune = { code: string; nom: string; codeDepartement: string };

async function findCommune(city: string): Promise<Commune | null> {
  const url = `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(city)}&fields=code,nom,codeDepartement&boost=population&limit=1`;
  const data = await fetchJson(url);
  if (!Array.isArray(data) || data.length === 0) return null;
  const c = data[0] as Partial<Commune>;
  if (typeof c.code !== "string" || typeof c.nom !== "string" || typeof c.codeDepartement !== "string") return null;
  return { code: c.code, nom: c.nom, codeDepartement: c.codeDepartement };
}

type DirectoryEstablishment = {
  adresse?: string;
  siret?: string;
  nom_commercial?: string | null;
  liste_enseignes?: string[] | null;
  date_creation?: string | null;
  activite_principale?: string | null;
  etat_administratif?: string;
};
type DirectoryResult = {
  nom_complet?: string;
  statut_diffusion?: string;
  date_creation?: string | null;
  activite_principale?: string | null;
  matching_etablissements?: DirectoryEstablishment[];
};

type DirectoryPage = { total_results?: number; results?: DirectoryResult[] } | null;

async function fetchDirectoryPage(params: Record<string, string>, page: number): Promise<DirectoryPage> {
  const qs = new URLSearchParams({ ...params, etat_administratif: "A", per_page: "25", page: String(page) });
  return (await fetchJson(`https://recherche-entreprises.api.gouv.fr/search?${qs.toString()}`)) as DirectoryPage;
}

function toBusinesses(results: DirectoryResult[]): MarketBusiness[] {
  const items: MarketBusiness[] = [];
  for (const r of results) {
    if (r.statut_diffusion !== "O") continue; // diffusion restreinte : on n'affiche pas
    const etab = (r.matching_etablissements ?? []).find((e) => e.etat_administratif === "A" && e.siret && e.adresse);
    if (!etab || !etab.siret || !etab.adresse) continue;
    const name = etab.nom_commercial || etab.liste_enseignes?.[0] || r.nom_complet;
    if (!name) continue;
    items.push({
      name,
      address: etab.adresse,
      created: etab.date_creation ?? r.date_creation ?? null,
      naf: etab.activite_principale ?? r.activite_principale ?? null,
      siret: etab.siret,
    });
  }
  return items;
}

// `since` (veille) : l'annuaire ne trie pas par date et n'affiche que 25
// entreprises par page. Pour ne rater AUCUNE nouvelle ouverture, on parcourt
// les pages suivantes (une à la fois, l'annuaire limite le débit) et on
// remonte en tête toutes celles créées depuis `since`.
async function searchDirectory(
  params: Record<string, string>,
  since?: string,
  maxPages = 1
): Promise<{ total: number; items: MarketBusiness[] } | null> {
  const data = await fetchDirectoryPage(params, 1);
  if (!data || !Array.isArray(data.results)) return null;

  const items = toBusinesses(data.results).slice(0, MAX_ITEMS_PER_GROUP);
  const total = typeof data.total_results === "number" ? data.total_results : items.length;

  if (since && total > 25 && maxPages > 1) {
    const known = new Set(items.map((b) => b.siret));
    const fresh: MarketBusiness[] = [];
    const pages = Math.min(maxPages, Math.ceil(total / 25));
    for (let page = 2; page <= pages; page++) {
      const next = await fetchDirectoryPage(params, page);
      if (!next || !Array.isArray(next.results)) break;
      for (const b of toBusinesses(next.results)) {
        if (!known.has(b.siret) && b.created && b.created >= since) {
          known.add(b.siret);
          fresh.push(b);
        }
      }
    }
    if (fresh.length > 0) items.unshift(...fresh);
  }
  return { total, items };
}

type ScanOptions = { wideZone?: boolean; since?: string };

// Lance la recherche dans l'annuaire à partir d'une requête déjà connue
// (activités, mot-clé, commune). Toutes les recherches partent EN MÊME TEMPS,
// puis on assemble les groupes dans l'ordre : activités dans la ville, mot-clé
// dans le département, puis (zone élargie) activités dans tout le département.
async function runQuery(query: MarketQuery, options: ScanOptions = {}): Promise<MarketScan | null> {
  const { commune, keyword, activities } = query;
  const groups: MarketGroup[] = [];
  const seen = new Set<string>();
  const since = options.since;

  const [activityResults, keywordResult, wideResults] = await Promise.all([
    Promise.all(
      activities.map((a) => searchDirectory({ activite_principale: a.naf, code_commune: commune.code }, since, 8))
    ),
    keyword ? searchDirectory({ q: keyword, departement: commune.codeDepartement }, since, 3) : Promise.resolve(null),
    options.wideZone
      ? Promise.all(
          activities.map((a) =>
            searchDirectory({ activite_principale: a.naf, departement: commune.codeDepartement }, since, 6)
          )
        )
      : Promise.resolve([]),
  ]);

  activities.forEach((activity, i) => {
    const found = activityResults[i];
    if (!found || found.total === 0) return;
    found.items.forEach((b) => seen.add(b.siret));
    groups.push({ label: `${activity.label} à ${commune.nom}`, total: found.total, items: found.items });
  });

  if (keyword && keywordResult && keywordResult.total > 0) {
    const items = keywordResult.items.filter((b) => !seen.has(b.siret));
    items.forEach((b) => seen.add(b.siret));
    groups.push({
      label: `Entreprises et structures liées à « ${keyword} » dans le département (${commune.codeDepartement})`,
      total: keywordResult.total,
      items,
    });
  }

  activities.forEach((activity, i) => {
    const found = wideResults[i];
    if (!found || found.total === 0) return;
    groups.push({
      label: `${activity.label} dans tout le département (${commune.codeDepartement})`,
      total: found.total,
      items: found.items.filter((b) => !seen.has(b.siret)),
      wide: true,
    });
  });

  if (groups.length === 0) return null;
  return {
    city: commune.nom,
    department: commune.codeDepartement,
    groups,
    source: SOURCE,
    fetchedAt: new Date().toISOString(),
    query,
  };
}

async function resolveQuery(projectText: string): Promise<MarketQuery | null> {
  const resolution = await resolveMarket(projectText);
  if (!resolution || !resolution.local || !resolution.city) return null;
  const commune = await findCommune(resolution.city);
  if (!commune) return null;
  return { activities: resolution.activities, keyword: resolution.keyword?.trim() || null, commune };
}

async function scan(projectText: string, options: ScanOptions = {}): Promise<MarketScan | null> {
  const query = await resolveQuery(projectText);
  return query ? runQuery(query, options) : null;
}

function withTimeout<T>(promise: Promise<T | null>, ms: number): Promise<T | null> {
  return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

// Point d'entrée : ne lève jamais d'erreur et ne bloque jamais plus de 12 s
// (l'analyse l'attend avant d'écrire le plan).
export async function findLocalCompetitors(projectText: string, options: ScanOptions = {}): Promise<MarketScan | null> {
  try {
    return await withTimeout(scan(projectText, options), 12000);
  } catch (err) {
    console.error("[competitors] Recherche de concurrence impossible (non bloquant) :", err);
    return null;
  }
}

// Veille : relance la MÊME recherche que la précédente (sans repasser par
// l'IA quand la requête est connue) et repère les entreprises apparues depuis.
// Si la recherche précédente n'avait pas de requête enregistrée (projets plus
// anciens), on la reconstruit à partir du texte du projet.
export async function refreshMarket(
  previous: MarketScan | null | undefined,
  projectText: string,
  options: ScanOptions = {}
): Promise<MarketScan | null> {
  try {
    const since = previous && previous.groups.length > 0 ? previous.fetchedAt.slice(0, 10) : undefined;
    const next = await withTimeout(
      previous?.query ? runQuery(previous.query, { ...options, since }) : scan(projectText, options),
      25000
    );
    if (!next) return null;
    if (previous && previous.groups.length > 0 && since) {
      const before = new Set(previous.groups.flatMap((g) => g.items.map((b) => b.siret)));
      const present = new Set(next.groups.flatMap((g) => g.items.map((b) => b.siret)));
      // Une entreprise n'est « nouvelle » que si elle a été créée après la
      // recherche précédente : évite de signaler comme nouvelle une entreprise
      // ancienne qui n'apparaissait simplement pas dans l'échantillon.
      const found = next.groups
        .flatMap((g) => g.items)
        .filter((b) => !before.has(b.siret) && !!b.created && b.created >= since)
        .map((b) => b.siret);
      // Les nouveautés que le client n'a pas encore vues restent signalées
      // (tant qu'elles sont toujours en activité).
      const carried =
        !previous.newSeen && previous.newSirets ? previous.newSirets.filter((s) => present.has(s)) : [];
      next.newSirets = Array.from(new Set([...carried, ...found]));
      next.previousFetchedAt =
        carried.length > 0 && previous.previousFetchedAt ? previous.previousFetchedAt : previous.fetchedAt;
      next.newSeen = next.newSirets.length === 0;
      // Mémoire des e-mails déjà envoyés, pour ne jamais annoncer deux fois.
      next.emailedSirets = (previous.emailedSirets ?? []).filter((s) => next.newSirets!.includes(s));
    }
    return next;
  } catch (err) {
    console.error("[competitors] Actualisation impossible :", err);
    return null;
  }
}

// Pour l'IA personnelle (forfait VIP) : la liste détaillée, pour qu'elle
// puisse parler des concurrents réels par leur nom quand on lui pose la
// question. Uniquement ce que l'annuaire a renvoyé.
export function marketDetailForChat(market: MarketScan | null | undefined): string {
  if (!market || market.groups.length === 0) return "";
  const date = new Date(market.fetchedAt).toLocaleDateString("fr-FR");
  const blocks = market.groups.map((g) => {
    const items = g.items
      .slice(0, 15)
      .map((b) => `  • ${b.name} — ${b.address}${b.created ? ` (ouvert en ${b.created.slice(0, 4)})` : ""}`)
      .join("\n");
    return `- ${g.label} : ${g.total} au total\n${items}`;
  });
  return `\n\nCONCURRENCE RÉELLE (annuaire officiel des entreprises, recherche du ${date}) :
${blocks.join("\n")}
Utilise ces données quand l'utilisateur parle de concurrence ou d'emplacement. Ce sont des entreprises enregistrées sous ce code d'activité : toutes ne sont pas des concurrents directs. Ne cite AUCUNE autre entreprise comme si elle existait, et n'invente aucun chiffre d'affaires, avis ou prix.`;
}

// Résumé des données RÉELLES à donner à l'IA AVANT qu'elle écrive le plan et
// le verdict : elle s'appuie sur les vrais chiffres au lieu de deviner (avant,
// elle pouvait écrire « aucun magasin spécialisé à Saint-Étienne » sans
// source, juste à côté d'une liste qui disait autre chose). Seulement des
// totaux, aucun nom : les noms restent dans le bloc « Concurrence réelle ».
export function marketBriefForAI(market: MarketScan | null): string {
  const date = new Date().toLocaleDateString("fr-FR");
  if (!market || market.groups.length === 0) {
    return `\n\nCONCURRENCE : aucune donnée vérifiée n'a pu être obtenue pour ce projet. N'affirme donc NI qu'il existe des concurrents précis, NI qu'il n'en existe aucun : dis seulement ce qu'il faut aller vérifier, et comment.`;
  }
  const lines = market.groups
    .map((g) => `- ${g.label} : ${g.total.toLocaleString("fr-FR")} entreprise${g.total > 1 ? "s" : ""} en activité`)
    .join("\n");
  return `\n\nDONNÉES RÉELLES — annuaire officiel des entreprises (INSEE / RNE), recherche du ${date} :
${lines}

Règles pour ces données :
- Appuie la note du critère « concurrence » et les fiches concernées sur ces chiffres, en précisant qu'ils viennent de l'annuaire officiel des entreprises.
- Ce sont des entreprises enregistrées sous ce code d'activité ou ce mot : toutes ne sont pas forcément des concurrents directs. Dis-le quand tu t'en sers.
- N'affirme JAMAIS qu'il n'existe aucun concurrent ou aucun commerce d'un certain type : tu ne le sais pas.
- Ne cite AUCUN nom d'entreprise concurrente : la liste détaillée est affichée à part.`;
}
