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
  items: MarketBusiness[]; // échantillon (12 max), vide ou réduit en gratuit
};

export type MarketScan = {
  city: string;
  department: string;
  groups: MarketGroup[];
  source: string;
  fetchedAt: string; // date ISO de la recherche
  locked?: boolean; // version gratuite : liste réduite, le reste est scellé
};

// Le schéma enregistré peut porter cette recherche en plus des fiches.
export type WithMarket = { market?: MarketScan };
