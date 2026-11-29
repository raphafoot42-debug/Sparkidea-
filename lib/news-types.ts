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
};

export type WithNews = { news?: NewsFeed };
