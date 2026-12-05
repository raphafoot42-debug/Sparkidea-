// Recherche d'image d'illustration via Pexels (gratuit, sans validation
// compliquée contrairement à d'autres banques d'images). Utilisé pour
// donner un visage visuel concret au schéma généré — avant, tout était
// uniquement du texte, ce qui pouvait donner une impression de "vite
// fait" à un client qui découvre le produit.
//
// Nécessite la variable d'environnement PEXELS_API_KEY (clé gratuite sur 
// https://www.pexels.com/api/, aucune carte bancaire demandée).
//
// Comportement en cas d'absence de clé ou d'échec : retourne null plutôt
// que de faire planter la génération du schéma — une image manquante ne
// doit jamais empêcher le client d'obtenir son plan.
export async function searchIllustrationImage(query: string): Promise<string | null> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=1&orientation=landscape`,
      { headers: { Authorization: apiKey } }
    );
    if (!res.ok) {
      console.error(`[searchIllustrationImage] Pexels a répondu ${res.status} pour "${query}"`);
      return null;
    }
    const data = await res.json();
    const photo = data.photos?.[0];
    // "medium" est un bon compromis poids/qualité pour une vignette de nœud.
    return photo?.src?.medium ?? null;
  } catch (err) {
    console.error(`[searchIllustrationImage] Échec de la recherche pour "${query}" :`, err);
    return null;
  }
}

// Plusieurs photos d'exemple pour une fiche (banque d'images Pexels, gratuite,
// clé PEXELS_API_KEY dans Vercel). Recherche en anglais : bien plus de
// résultats pertinents qu'en français. Renvoie [] si pas de clé ou en cas
// d'échec — jamais bloquant.
export async function searchIllustrationImages(query: string, count = 3): Promise<string[]> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey || !query.trim()) return [];
  try {
    const res = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${count}&orientation=landscape`,
      { headers: { Authorization: apiKey } }
    );
    if (!res.ok) {
      console.error(`[searchIllustrationImages] Pexels a répondu ${res.status} pour "${query}"`);
      return [];
    }
    const data = (await res.json()) as { photos?: { src?: { medium?: string } }[] };
    return (data.photos ?? []).map((p) => p.src?.medium).filter((u): u is string => typeof u === "string").slice(0, count);
  } catch (err) {
    console.error(`[searchIllustrationImages] Échec pour "${query}" :`, err);
    return [];
  }
}

// Photos d'exemple d'une fiche, avec leur crédit (obligatoire pour les photos
// sous licence libre). Pexels si la clé PEXELS_API_KEY est réglée ; sinon
// Openverse (banque publique d'images sous licence Creative Commons, sans
// clé), en ne gardant QUE les licences qui autorisent un usage commercial.
export type ExamplePhoto = { url: string; credit: string };

export async function searchExamplePhotos(query: string, count = 3): Promise<ExamplePhoto[]> {
  const q = query.trim();
  if (!q) return [];
  const pexelsKey = process.env.PEXELS_API_KEY;
  try {
    if (pexelsKey) {
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=${count}&orientation=landscape`,
        { headers: { Authorization: pexelsKey } }
      );
      if (res.ok) {
        const data = (await res.json()) as { photos?: { photographer?: string; src?: { medium?: string } }[] };
        const photos = (data.photos ?? [])
          .filter((p) => p.src?.medium)
          .map((p) => ({ url: p.src!.medium!, credit: `Photo : ${p.photographer ?? "Pexels"} / Pexels` }));
        if (photos.length > 0) return photos.slice(0, count);
      }
    }
    // Openverse ne trouve rien si la recherche est trop précise : on essaie la
    // recherche complète, puis ses 2 premiers mots, puis le premier. À chaque
    // fois on ne garde que les photos dont le titre ou les mots-clés parlent
    // vraiment du sujet : pas de photo hors sujet (mieux vaut aucune photo).
    const allWords = q.split(/\s+/).filter(Boolean);
    const attempts = Array.from(new Set([q, allWords.slice(0, 2).join(" "), allWords[0]].filter((s) => s && s.length > 2)));
    for (const attempt of attempts) {
      const res = await fetch(
        `https://api.openverse.org/v1/images/?q=${encodeURIComponent(attempt)}&page_size=20&license_type=commercial&mature=false`,
        { headers: { "User-Agent": "SparkIdea/1.0 (+https://spark-idea-two.vercel.app)" } }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        results?: { thumbnail?: string; title?: string; creator?: string; license?: string; license_version?: string; tags?: { name?: string }[] }[];
      };
      const words = attempt.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
      const relevant = (r: { title?: string; tags?: { name?: string }[] }) => {
        const text = `${r.title ?? ""} ${(r.tags ?? []).map((t) => t.name ?? "").join(" ")}`.toLowerCase();
        return words.filter((w) => text.includes(w)).length >= Math.min(2, words.length);
      };
      const photos = (data.results ?? [])
        .filter((r) => r.thumbnail && relevant(r))
        .map((r) => ({
          url: r.thumbnail!,
          credit: `${r.title ? `« ${r.title.slice(0, 60)} » ` : ""}par ${r.creator ?? "auteur inconnu"}, licence CC ${String(r.license ?? "").toUpperCase()} ${r.license_version ?? ""}`.trim(),
        }))
        .slice(0, count);
      if (photos.length > 0) return photos;
    }
    return [];
  } catch (err) {
    console.error(`[searchExamplePhotos] Échec pour "${q}" :`, err);
    return [];
  }
}
