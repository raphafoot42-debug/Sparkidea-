import Anthropic from "@anthropic-ai/sdk";
import { trackedAnthropic } from "@/lib/ai-usage";
import { z } from "zod";
import type {
  GeoPoint,
  CompetitorEvent,
  LocalFigures,
  MarketBusiness,
  MarketGroup,
  MarketQuery,
  MarketScan,
} from "./market-types";
import { EVENT_LABELS, readFigures } from "./market-types";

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

const anthropic = trackedAnthropic(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }));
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
  latitude?: string | number | null;
  longitude?: string | number | null;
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
    const lat = Number(etab.latitude);
    const lng = Number(etab.longitude);
    const hasGeo = etab.latitude != null && etab.longitude != null && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
    items.push({
      name,
      address: etab.adresse,
      created: etab.date_creation ?? r.date_creation ?? null,
      naf: etab.activite_principale ?? r.activite_principale ?? null,
      siret: etab.siret,
      ...(hasGeo ? { lat, lng } : {}),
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

// Centre de la commune (point de départ de la carte et des distances tant
// que le client n'a pas indiqué l'adresse de son local). Gratuit, INSEE.
async function fetchCenter(communeCode: string): Promise<GeoPoint | null> {
  const data = (await fetchJson(
    `https://geo.api.gouv.fr/communes/${encodeURIComponent(communeCode)}?fields=centre`,
    5000
  )) as { centre?: { coordinates?: unknown } } | null;
  const c = data?.centre?.coordinates;
  if (!Array.isArray(c) || c.length < 2) return null;
  const lng = Number(c[0]);
  const lat = Number(c[1]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

// Adresse du futur local → position GPS (Base Adresse Nationale, gratuite).
export async function geocodeAddress(address: string, near?: GeoPoint | null): Promise<(GeoPoint & { label: string }) | null> {
  const qs = new URLSearchParams({ q: address.slice(0, 200), limit: "1" });
  if (near) {
    qs.set("lat", String(near.lat));
    qs.set("lon", String(near.lng));
  }
  const data = (await fetchJson(`https://api-adresse.data.gouv.fr/search/?${qs.toString()}`, 5000)) as {
    features?: { geometry?: { coordinates?: unknown }; properties?: { label?: unknown; score?: unknown } }[];
  } | null;
  const f = data?.features?.[0];
  const c = f?.geometry?.coordinates;
  if (!f || !Array.isArray(c) || c.length < 2) return null;
  const score = typeof f.properties?.score === "number" ? f.properties.score : 0;
  if (score < 0.4) return null;
  const lng = Number(c[0]);
  const lat = Number(c[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const label = typeof f.properties?.label === "string" ? f.properties.label : address;
  return { lat, lng, label };
}

// ---------------------------------------------------------------------------
// « Ton marché en chiffres » : population de la commune et du département
// (geo.api.gouv.fr, chiffres INSEE) et nombre d'entreprises de l'activité
// principale dans le département (annuaire). Gratuit, sans IA, sans clé.
// ---------------------------------------------------------------------------
const FIGURES_SOURCE =
  "Populations INSEE (geo.api.gouv.fr) et Annuaire des entreprises (recherche-entreprises.api.gouv.fr)";

async function fetchFigures(query: MarketQuery, cityCount: number | null): Promise<LocalFigures | null> {
  const activity = query.activities[0];
  if (!activity) return null;
  const { commune } = query;
  const [city, deptCommunes, dept] = await Promise.all([
    fetchJson(`https://geo.api.gouv.fr/communes/${encodeURIComponent(commune.code)}?fields=population,surface`, 5000),
    fetchJson(`https://geo.api.gouv.fr/departements/${encodeURIComponent(commune.codeDepartement)}/communes?fields=population`, 5000),
    fetchJson(
      `https://recherche-entreprises.api.gouv.fr/search?${new URLSearchParams({
        activite_principale: activity.naf,
        departement: commune.codeDepartement,
        etat_administratif: "A",
        per_page: "1",
      }).toString()}`,
      5000
    ),
  ]);
  const c = (city ?? {}) as { population?: unknown; surface?: unknown };
  const population = typeof c.population === "number" && c.population > 0 ? c.population : null;
  // surface : en hectares dans geo.api.gouv.fr.
  const areaKm2 = typeof c.surface === "number" && c.surface > 0 ? Math.round(c.surface) / 100 : null;
  let deptPopulation: number | null = null;
  if (Array.isArray(deptCommunes)) {
    const sum = deptCommunes.reduce(
      (acc: number, x) => acc + (typeof (x as { population?: unknown }).population === "number" ? ((x as { population: number }).population) : 0),
      0
    );
    deptPopulation = sum > 0 ? sum : null;
  }
  const d = (dept ?? {}) as { total_results?: unknown };
  const deptCount = typeof d.total_results === "number" ? d.total_results : null;
  if (population === null && deptCount === null) return null;
  return {
    population,
    areaKm2,
    deptPopulation,
    activityLabel: activity.label,
    cityCount,
    deptCount,
    source: FIGURES_SOURCE,
  };
}

// ---------------------------------------------------------------------------
// Événements officiels chez les concurrents de la liste, sur 12 mois, lus
// dans le BODACC (journal officiel des annonces commerciales, gratuit) :
// procédures collectives, ventes de fonds, fermetures. On cherche par numéro
// SIREN des entreprises déjà affichées, et on n'affiche que le nom de NOTRE
// liste (jamais le nom d'une personne publié au BODACC).
// ---------------------------------------------------------------------------
const BODACC_URL =
  "https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records";
const EVENT_KINDS: CompetitorEvent["kind"][] = ["collective", "vente", "radiation", "conciliation"];


async function fetchEvents(market: MarketScan): Promise<CompetitorEvent[] | null> {
  const bySiren = new Map<string, MarketBusiness>();
  for (const g of market.groups) {
    for (const b of g.items) {
      const siren = b.siret.slice(0, 9);
      if (/^\d{9}$/.test(siren) && !bySiren.has(siren)) bySiren.set(siren, b);
    }
  }
  if (bySiren.size === 0) return [];
  const sirens = Array.from(bySiren.keys()).slice(0, 80);
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const where =
    `registre in (${sirens.map((s) => `"${s}"`).join(",")})` +
    ` and familleavis in (${EVENT_KINDS.map((k) => `"${k}"`).join(",")})` +
    ` and dateparution >= date'${since}'`;
  const qs = new URLSearchParams({
    where,
    select: "dateparution,familleavis,registre,url_complete",
    order_by: "dateparution desc",
    limit: "50",
  });
  const data = (await fetchJson(`${BODACC_URL}?${qs.toString()}`, 6000)) as {
    results?: { dateparution?: string; familleavis?: string; registre?: string[]; url_complete?: string }[];
  } | null;
  if (!data || !Array.isArray(data.results)) return null;
  const events: CompetitorEvent[] = [];
  const seen = new Set<string>();
  for (const r of data.results) {
    const kind = r.familleavis as CompetitorEvent["kind"];
    if (!EVENT_KINDS.includes(kind)) continue;
    const siren = (r.registre ?? []).map((x) => x.replace(/\s/g, "")).find((x) => bySiren.has(x));
    const url = typeof r.url_complete === "string" && r.url_complete.startsWith("https://www.bodacc.fr/") ? r.url_complete : null;
    if (!siren || !url || typeof r.dateparution !== "string") continue;
    const key = `${siren}-${kind}-${r.dateparution}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const b = bySiren.get(siren)!;
    events.push({ siret: b.siret, name: b.name, kind, date: r.dateparution.slice(0, 10), url });
  }
  return events;
}

const EVENTS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// Paris, Lyon et Marseille : l'annuaire range les entreprises par
// arrondissement, la recherche sur la commune entière renvoie donc 0. On ne
// donne pas ce faux zéro (ni à l'écran, ni à Spark).
const COMMUNES_BY_ARRONDISSEMENT = new Set(["75056", "69123", "13055"]);
function cityCountOrNull(communeCode: string, count: number | null): number | null {
  if (count === null) return null;
  if (count === 0 && COMMUNES_BY_ARRONDISSEMENT.has(communeCode)) return null;
  return count;
}

// Complète une recherche existante avec les chiffres du marché (s'ils
// manquent) et les événements BODACC (relus au plus une fois par semaine).
// Gratuit, sans IA. Renvoie null si rien n'a changé ; ne lève jamais d'erreur.
export async function ensureMarketExtras(market: MarketScan | null | undefined): Promise<MarketScan | null> {
  if (!market || market.groups.length === 0) return null;
  try {
    const needFigures = !market.figures && !!market.query;
    const checked = market.eventsCheckedAt ? new Date(market.eventsCheckedAt).getTime() : 0;
    const needEvents = !Number.isFinite(checked) || Date.now() - checked > EVENTS_MAX_AGE_MS;
    const needCenter = !market.center && !!market.query;
    const needGeo =
      !market.geoAt && !!market.query && !market.groups.some((g) => g.items.some((b) => typeof b.lat === "number"));
    if (!needFigures && !needEvents && !needCenter && !needGeo) return null;
    // Carte : centre de la commune et positions GPS des anciennes recherches
    // (on relance la même recherche une fois, juste pour les positions).
    const geoPromise: Promise<{ center: GeoPoint | null; coords: Map<string, GeoPoint> | null }> = (async () => {
      const q0 = market.query;
      if (!q0 || (!needCenter && !needGeo)) return { center: null, coords: null };
      const [center, again] = await Promise.all([
        needCenter ? withTimeout(fetchCenter(q0.commune.code), 5000) : Promise.resolve(null),
        needGeo ? withTimeout(runQuery(q0, { wideZone: market.groups.some((g) => g.wide) }), 9000) : Promise.resolve(null),
      ]);
      let coords: Map<string, GeoPoint> | null = null;
      if (again) {
        coords = new Map();
        for (const g of again.groups) for (const b of g.items) if (typeof b.lat === "number" && typeof b.lng === "number") coords.set(b.siret, { lat: b.lat, lng: b.lng });
      }
      return { center, coords };
    })().catch(() => ({ center: null, coords: null }));
    const q = market.query;
    const first = q?.activities[0];
    const cityGroup = q && first ? market.groups.find((g) => !g.wide && g.label === `${first.label} à ${q.commune.nom}`) : undefined;
    const cityCount = q ? cityCountOrNull(q.commune.code, cityGroup ? cityGroup.total : null) : null;
    const [figures, events] = await Promise.all([
      needFigures && market.query
        ? withTimeout(fetchFigures(market.query, cityCount), 6000)
        : Promise.resolve(null),
      needEvents ? withTimeout(fetchEvents(market), 7000) : Promise.resolve(null),
    ]);
    const geo = await geoPromise;
    if (!figures && events === null && !geo.center && !geo.coords) return null;
    const next: MarketScan = { ...market };
    if (figures) next.figures = figures;
    if (geo.center) next.center = geo.center;
    if (geo.coords) {
      const coords = geo.coords;
      next.groups = market.groups.map((g) => ({
        ...g,
        items: g.items.map((b) => {
          const p = coords.get(b.siret);
          return p && typeof b.lat !== "number" ? { ...b, lat: p.lat, lng: p.lng } : b;
        }),
      }));
      next.geoAt = new Date().toISOString();
    }
    if (events !== null) {
      next.events = events;
      next.eventsCheckedAt = new Date().toISOString();
    }
    return next;
  } catch (err) {
    console.error("[competitors] Chiffres / BODACC indisponibles (non bloquant) :", err);
    return null;
  }
}

// Lance la recherche dans l'annuaire à partir d'une requête déjà connue
// (activités, mot-clé, commune). Toutes les recherches partent EN MÊME TEMPS,
// puis on assemble les groupes dans l'ordre : activités dans la ville, mot-clé
// dans le département, puis (zone élargie) activités dans tout le département.
async function runQuery(query: MarketQuery, options: ScanOptions = {}): Promise<MarketScan | null> {
  const { commune, keyword, activities } = query;
  const groups: MarketGroup[] = [];
  const seen = new Set<string>();
  const since = options.since;

  // Chiffres du marché lancés en même temps, mais on ne les attend que 1,5 s
  // de plus que l'annuaire : ils ne doivent jamais faire perdre la recherche.
  const figuresPromise = withTimeout(fetchFigures(query, null), 6000).catch(() => null);
  const centerPromise = withTimeout(fetchCenter(commune.code), 5000).catch(() => null);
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
  const figures = await withTimeout(figuresPromise, 1500);
  const center = await withTimeout(centerPromise, 1500);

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
  const cityTotal = cityCountOrNull(commune.code, activities.length > 0 ? activityResults[0]?.total ?? null : null);
  return {
    city: commune.nom,
    department: commune.codeDepartement,
    groups,
    source: SOURCE,
    fetchedAt: new Date().toISOString(),
    query,
    geoAt: new Date().toISOString(),
    ...(center ? { center } : {}),
    ...(figures ? { figures: { ...figures, cityCount: cityTotal } } : {}),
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
    // Ce que le client a ajouté (adresse du local, idées gardées) et ce qui a
    // déjà été lu (fiches, photos) reste d'une veille à l'autre.
    if (previous) {
      if (previous.home) next.home = previous.home;
      if (!next.center && previous.center) next.center = previous.center;
      if (previous.profiles) next.profiles = previous.profiles;
      if (previous.places) next.places = previous.places;
      if (previous.ideas) next.ideas = previous.ideas;
      if (previous.ideasAt) next.ideasAt = previous.ideasAt;
      if (previous.keptIdeas) next.keptIdeas = previous.keptIdeas;
    }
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
    // Événements BODACC relus à chaque veille (gratuit) ; sinon on garde les
    // précédents.
    const withExtras = await ensureMarketExtras(next);
    if (withExtras) {
      if (!withExtras.eventsCheckedAt && previous?.events) {
        withExtras.events = previous.events;
        withExtras.eventsCheckedAt = previous.eventsCheckedAt;
      }
      return withExtras;
    }
    if (previous?.events) {
      next.events = previous.events;
      next.eventsCheckedAt = previous.eventsCheckedAt;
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
  const r = readFigures(market.figures);
  const figureLines: string[] = [];
  if (market.figures?.population) figureLines.push(`- Population de ${market.city} : ${market.figures.population.toLocaleString("fr-FR")} habitants (INSEE)`);
  if (r.cityPerBusiness) figureLines.push(`- ${market.figures!.activityLabel} : 1 entreprise pour ${r.cityPerBusiness.toLocaleString("fr-FR")} habitants dans la commune`);
  if (r.deptPerBusiness) figureLines.push(`- Moyenne du département : 1 pour ${r.deptPerBusiness.toLocaleString("fr-FR")} habitants`);
  const lines = market.groups
    .map((g) => `- ${g.label} : ${g.total.toLocaleString("fr-FR")} entreprise${g.total > 1 ? "s" : ""} en activité`)
    .concat(figureLines)
    .join("\n");
  return `\n\nDONNÉES RÉELLES — annuaire officiel des entreprises (INSEE / RNE), recherche du ${date} :
${lines}

Règles pour ces données :
- Appuie la note du critère « concurrence » et les fiches concernées sur ces chiffres, en précisant qu'ils viennent de l'annuaire officiel des entreprises.
- Ce sont des entreprises enregistrées sous ce code d'activité ou ce mot : toutes ne sont pas forcément des concurrents directs. Dis-le quand tu t'en sers.
- N'affirme JAMAIS qu'il n'existe aucun concurrent ou aucun commerce d'un certain type : tu ne le sais pas.
- Ne cite AUCUN nom d'entreprise concurrente : la liste détaillée est affichée à part.`;
}

// Pour Spark (tous les forfaits) : les chiffres du marché local, en quelques
// lignes. Coût minime : une poignée de mots ajoutés au message.
export function marketFiguresForChat(market: MarketScan | null | undefined): string {
  const f = market?.figures;
  if (!f) return "";
  const r = readFigures(f);
  const lines: string[] = [];
  if (f.population) lines.push(`- ${market!.city} : ${f.population.toLocaleString("fr-FR")} habitants`);
  if (f.cityCount !== null) lines.push(`- ${f.activityLabel} à ${market!.city} : ${f.cityCount.toLocaleString("fr-FR")} entreprises en activité`);
  if (r.cityPerBusiness) lines.push(`- Soit 1 entreprise pour ${r.cityPerBusiness.toLocaleString("fr-FR")} habitants dans la commune`);
  if (r.deptPerBusiness) lines.push(`- Moyenne du département : 1 pour ${r.deptPerBusiness.toLocaleString("fr-FR")} habitants`);
  if (lines.length === 0) return "";
  return `\n\nCHIFFRES RÉELS DU MARCHÉ LOCAL (INSEE et annuaire officiel des entreprises) :
${lines.join("\n")}
Utilise-les pour des calculs concrets (clientèle potentielle, saturation, panier moyen x clients) quand c'est utile, en disant d'où ils viennent. Ce sont des entreprises enregistrées sous ce code d'activité : toutes ne sont pas des concurrents directs, ce ratio ne dit rien de leur taille, et une grande ville attire aussi les clients des alentours (un peu plus d'entreprises par habitant y est normal).`;
}

// Pour Spark (dès l'Élite) : les événements officiels chez les concurrents.
export function marketEventsForChat(market: MarketScan | null | undefined): string {
  const events = market?.events;
  if (!events || events.length === 0) return "";
  const lines = events
    .slice(0, 10)
    .map((e) => `- ${e.name} : ${EVENT_LABELS[e.kind]}, publié le ${new Date(e.date).toLocaleDateString("fr-FR")}`);
  return `\n\nÉVÉNEMENTS OFFICIELS CHEZ SES CONCURRENTS (BODACC, 12 derniers mois) :
${lines.join("\n")}
Tu peux en parler s'il demande où en est sa concurrence. Reste factuel : une vente peut concerner l'entreprise comme vendeuse OU comme acheteuse, et une radiation n'est pas forcément une fermeture (déménagement, fermeture d'un autre établissement). Renvoie vers l'annonce officielle pour le détail.`;
}
