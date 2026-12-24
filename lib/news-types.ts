// Types des « Actus & règles » (lib/news.ts), partagés serveur / affichage.

export type NewsItem = {
  title: string;
  link: string; // page officielle (service-public.gouv.fr)
  date: string; // date de publication (ISO)
  summary: string; // résumé officiel, texte brut
  why?: string; // « ce que ça change pour toi » (forfaits Pro et plus)
};

export type NewsFeed = {
  fetchedAt: string; // date ISO de la dernière actualisation
  items: NewsItem[];
  source: string;
  // Alerte « Du nouveau pour ton projet » : actus apparues depuis la
  // sélection précédente, pas encore vues par le client.
  newLinks?: string[];
  newSeen?: boolean;
  // Actus déjà annoncées par e-mail (jamais deux fois).
  emailedLinks?: string[];
  // Empreinte du projet au moment du tri (lib/ai/analysis-generator.ts,
  // schemaHashOf) : si le client a changé son plan depuis, l'empreinte ne
  // correspond plus et Spark retrie automatiquement (24/12).
  newsHash?: string;
};

export type WithNews = { news?: NewsFeed };
