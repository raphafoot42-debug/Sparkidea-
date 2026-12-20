// Types de la « concurrence réelle » (lib/competitors.ts), partagés entre le
// serveur et les composants d'affichage. Aucun import serveur ici.

export type MarketBusiness = {
  name: string; // nom commercial ou enseigne, sinon dénomination
  address: string; // adresse de l'établissement local
  created: string | null; // date de création de l'établissement (AAAA-MM-JJ)
  naf: string | null; // code d'activité (NAF)
  siret: string;
  // Position GPS de l'établissement (annuaire officiel). Absente sur les
  // anciennes recherches : complétée au passage (voir ensureMarketExtras).
  lat?: number;
  lng?: number;
};

export type GeoPoint = { lat: number; lng: number };

// Ce que les pages publiques disent d'un concurrent (lu par Spark avec la
// recherche web). Tout est généré une fois, puis on n'envoie au navigateur
// que ce que le forfait inclut (voir profileForLevel).
export type CompetitorProfile = {
  offer: string; // ce qu'elle propose aux clients
  distinct: string; // ce qui la distingue
  weak: string[]; // points faibles relevés dans les avis publics
  beat: string; // comment la battre (VIP)
  website: string | null;
  sources: string[]; // pages lues
  noInfo?: boolean; // rien de fiable trouvé en ligne
  at: string; // date ISO
  level?: number; // niveau du forfait au moment de la lecture (on ne garde que ce qu'il inclut)
};

// Photos, note et horaires (Google Places, si la clé est configurée).
export type PlaceInfo = {
  rating: number | null;
  count: number | null;
  openNow: boolean | null;
  hours: string[]; // « lundi: 07:00 – 19:30 »…
  photos: string[]; // noms de photos Google (servies par /api/market/photo)
  website: string | null;
  mapsUrl: string | null;
  at: string;
  found: boolean;
};

// « Ce qui te rendra unique » : une série d'idées générée d'un coup, pour
// que « autre idée » change tout de suite, sans attendre.
export type UniqueIdea = {
  id: string;
  title: string;
  summary: string;
  type: string; // Produit, Service, Horaires, Lieu, Prix, Expérience
  cost: 1 | 2 | 3; // € / €€ / €€€
  effect: 1 | 2 | 3 | 4 | 5;
  difficulty: "Facile" | "Moyen" | "Exigeant";
  why: string;
  steps: string[];
  risks: string[];
  conclusion: string;
};

// Idée ajoutée au plan depuis « Ce qui te rendra unique » : rangée dans le
// schéma du projet, elle guide les actions et Spark.
export type Differentiator = { id: string; title: string; summary: string; addedAt: string };

export function differentiatorsBrief(list: unknown): string {
  if (!Array.isArray(list) || list.length === 0) return "";
  const lines = (list as Differentiator[])
    .filter((d) => d && typeof d.title === "string")
    .slice(0, 6)
    .map((d) => `- ${d.title}${d.summary ? ` : ${d.summary}` : ""}`);
  return lines.length
    ? `\n\nCE QUI DOIT RENDRE CE PROJET UNIQUE (choisi par le client, à intégrer dans tes conseils et tes actions) :\n${lines.join("\n")}`
    : "";
}

export type MarketGroup = {
  label: string; // ex. « Commerce de détail d'articles de sport à Saint-Étienne »
  total: number; // nombre réel d'entreprises trouvées par l'annuaire
  items: MarketBusiness[]; // échantillon (25 max), vide ou réduit en gratuit
  wide?: boolean; // groupe « zone élargie » (tout le département)
};

// Ce qu'on a cherché, gardé pour pouvoir relancer exactement la même
// recherche plus tard (veille), sans redemander à l'IA.
export type MarketQuery = {
  activities: { naf: string; label: string }[];
  keyword: string | null;
  commune: { code: string; nom: string; codeDepartement: string };
};

export type MarketScan = {
  city: string;
  department: string;
  groups: MarketGroup[];
  source: string;
  fetchedAt: string; // date ISO de la recherche
  locked?: boolean; // version gratuite : liste réduite, le reste est scellé
  query?: MarketQuery;
  // Veille : entreprises apparues depuis la recherche précédente.
  newSirets?: string[];
  previousFetchedAt?: string;
  // Le client a vu l'alerte « nouveaux concurrents » (bouton « OK, vu »).
  newSeen?: boolean;
  // Liste des SIRET déjà annoncés par e-mail (évite d'envoyer deux fois).
  emailedSirets?: string[];
  // Chiffres du marché local et événements officiels chez les concurrents.
  figures?: LocalFigures;
  events?: CompetitorEvent[];
  eventsCheckedAt?: string; // date ISO de la dernière lecture du BODACC
  lockedEventCount?: number; // affichage seulement : nombre d'annonces masquées (forfait sans ce suivi)
  // Carte : centre de la commune (INSEE) et, si le client l'a indiquée,
  // l'adresse de son futur local. Les distances partent de home, sinon du centre.
  center?: GeoPoint;
  home?: GeoPoint & { label: string };
  geoAt?: string; // positions GPS complétées (anciennes recherches)
  profiles?: Record<string, CompetitorProfile>;
  places?: Record<string, PlaceInfo>;
  ideas?: UniqueIdea[];
  ideasAt?: string;
  keptIdeas?: string[];
};

// Ce qui ne part JAMAIS tel quel au navigateur : les fiches lues par Spark
// sont filtrées selon le forfait (voir profileForLevel) et envoyées une par
// une, à l'ouverture d'une fiche.
export function stripPrivateMarket(market: MarketScan): MarketScan {
  const rest: MarketScan = { ...market };
  delete rest.profiles;
  return rest;
}

// On ne garde dans le projet QUE ce que le forfait inclut (le schéma passe
// par d'autres pages du site) : un forfait supérieur relira la fiche.
export function limitProfile(p: CompetitorProfile, level: number): CompetitorProfile {
  return { ...p, weak: level >= 2 ? p.weak : [], beat: level >= 4 ? p.beat : "", level };
}

// La fiche gardée a été lue avec un forfait plus petit que l'actuel ?
export function profileIncomplete(p: CompetitorProfile, level: number): boolean {
  const had = p.level ?? 4;
  return !p.noInfo && ((level >= 2 && had < 2) || (level >= 4 && had < 4));
}

// Niveau « Concurrence » (lib/market-watch.ts) → ce qu'on montre d'une fiche.
export function profileForLevel(p: CompetitorProfile, level: number): Partial<CompetitorProfile> {
  if (level < 1) return {};
  return {
    offer: p.offer,
    distinct: p.distinct,
    website: p.website,
    sources: p.sources,
    noInfo: p.noInfo,
    at: p.at,
    ...(level >= 2 ? { weak: p.weak } : {}),
    ...(level >= 4 ? { beat: p.beat } : {}),
  };
}

// Forfait sans le suivi BODACC : on n'envoie au navigateur que le NOMBRE
// d'annonces, jamais leur contenu.
export function hideLockedEvents(market: MarketScan, locked: boolean): MarketScan {
  if (!locked || !market.events) return market;
  return { ...market, events: [], lockedEventCount: market.events.length };
}

// « Ton marché en chiffres » : données publiques gratuites (aucune IA).
export type LocalFigures = {
  population: number | null; // habitants de la commune (INSEE, via geo.api.gouv.fr)
  areaKm2: number | null;
  deptPopulation: number | null; // habitants du département
  activityLabel: string; // activité principale comparée
  cityCount: number | null; // entreprises de cette activité dans la commune
  deptCount: number | null; // … dans tout le département
  source: string;
};

// Événement officiel publié au BODACC pour une entreprise de la liste.
export type CompetitorEvent = {
  siret: string;
  name: string; // nom tiré de NOTRE liste (annuaire), jamais celui du BODACC
  kind: "collective" | "vente" | "radiation" | "conciliation";
  date: string; // AAAA-MM-JJ
  url: string; // annonce officielle sur bodacc.fr
};

export const EVENT_LABELS: Record<CompetitorEvent["kind"], string> = {
  collective: "Procédure collective (redressement, liquidation…)",
  vente: "Vente ou achat de fonds de commerce",
  radiation: "Radiation publiée au BODACC",
  conciliation: "Procédure de conciliation (difficultés)",
};

// Le schéma enregistré peut porter cette recherche en plus des fiches.
export type WithMarket = { market?: MarketScan };

// Habitants pour une entreprise de l'activité, dans la commune et dans le
// département, et la comparaison des deux (calcul simple, sans IA).
export type FiguresReading = {
  cityPerBusiness: number | null;
  deptPerBusiness: number | null;
  verdict: "less" | "same" | "more" | null; // concurrence vs moyenne du département
};

export function readFigures(f: LocalFigures | null | undefined): FiguresReading {
  if (!f) return { cityPerBusiness: null, deptPerBusiness: null, verdict: null };
  const cityPer = f.population && f.cityCount ? Math.round(f.population / f.cityCount) : null;
  const deptPer = f.deptPopulation && f.deptCount ? Math.round(f.deptPopulation / f.deptCount) : null;
  let verdict: FiguresReading["verdict"] = null;
  if (cityPer && deptPer) {
    // Plus d'habitants par entreprise qu'en moyenne = moins de concurrence.
    if (cityPer > deptPer * 1.15) verdict = "less";
    else if (cityPer < deptPer * 0.85) verdict = "more";
    else verdict = "same";
  }
  return { cityPerBusiness: cityPer, deptPerBusiness: deptPer, verdict };
}
