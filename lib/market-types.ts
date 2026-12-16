// Types de la « concurrence réelle » (lib/competitors.ts), partagés entre le
// serveur et les composants d'affichage. Aucun import serveur ici.

export type MarketBusiness = {
  name: string; // nom commercial ou enseigne, sinon dénomination
  address: string; // adresse de l'établissement local
  created: string | null; // date de création de l'établissement (AAAA-MM-JJ)
  naf: string | null; // code d'activité (NAF)
  siret: string;
};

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
};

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
