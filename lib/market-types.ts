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
};

// Le schéma enregistré peut porter cette recherche en plus des fiches.
export type WithMarket = { market?: MarketScan };
