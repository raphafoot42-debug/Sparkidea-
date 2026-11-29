import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { MarketBusiness, MarketGroup, MarketScan } from "./market-types";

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
const MAX_ITEMS_PER_GROUP = 12;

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

async function searchDirectory(params: Record<string, string>): Promise<{ total: number; items: MarketBusiness[] } | null> {
  const qs = new URLSearchParams({ ...params, etat_administratif: "A", per_page: "25", page: "1" });
  const data = (await fetchJson(`https://recherche-entreprises.api.gouv.fr/search?${qs.toString()}`)) as {
    total_results?: number;
    results?: DirectoryResult[];
  } | null;
  if (!data || !Array.isArray(data.results)) return null;

  const items: MarketBusiness[] = [];
  for (const r of data.results) {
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
    if (items.length >= MAX_ITEMS_PER_GROUP) break;
  }
  return { total: typeof data.total_results === "number" ? data.total_results : items.length, items };
}

async function scan(projectText: string): Promise<MarketScan | null> {
  const resolution = await resolveMarket(projectText);
  if (!resolution || !resolution.local || !resolution.city) return null;

  const commune = await findCommune(resolution.city);
  if (!commune) return null;

  const groups: MarketGroup[] = [];
  const seen = new Set<string>();

  // Toutes les recherches de l'annuaire partent EN MÊME TEMPS (plus rapide),
  // puis on assemble les groupes dans l'ordre : activités, puis mot-clé.
  const keyword = resolution.keyword?.trim() || null;
  const [activityResults, keywordResult] = await Promise.all([
    Promise.all(
      resolution.activities.map((a) => searchDirectory({ activite_principale: a.naf, code_commune: commune.code }))
    ),
    keyword ? searchDirectory({ q: keyword, departement: commune.codeDepartement }) : Promise.resolve(null),
  ]);

  resolution.activities.forEach((activity, i) => {
    const found = activityResults[i];
    if (!found || found.total === 0) return;
    found.items.forEach((b) => seen.add(b.siret));
    groups.push({ label: `${activity.label} à ${commune.nom}`, total: found.total, items: found.items });
  });

  if (keyword) {
    const found = keywordResult;
    if (found && found.total > 0) {
      const items = found.items.filter((b) => !seen.has(b.siret));
      groups.push({
        label: `Entreprises et structures liées à « ${keyword} » dans le département (${commune.codeDepartement})`,
        total: found.total,
        items,
      });
    }
  }

  if (groups.length === 0) return null;
  return {
    city: commune.nom,
    department: commune.codeDepartement,
    groups,
    source: SOURCE,
    fetchedAt: new Date().toISOString(),
  };
}

// Point d'entrée : ne lève jamais d'erreur et ne bloque jamais plus de 12 s (l'analyse l'attend avant d'écrire le plan).
export async function findLocalCompetitors(projectText: string): Promise<MarketScan | null> {
  try {
    return await Promise.race([
      scan(projectText),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 12000)),
    ]);
  } catch (err) {
    console.error("[competitors] Recherche de concurrence impossible (non bloquant) :", err);
    return null;
  }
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
