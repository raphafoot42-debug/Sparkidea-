// Format riche d'une action (page Actions, 23/12). Fichier pur : utilisable
// côté serveur et côté navigateur. Le texte complet reste dans Quest.detail
// (« Voir le guide complet ») ; le reste est rangé dans la colonne
// Quest.actionData (voir lib/action-data.ts).

export type ActionLink = { name: string; desc: string; url: string };

export type ActionResultItem = { title: string; sub: string; status: "yes" | "no" | null; url: string };

export type ActionResult = {
  at: string; // date ISO
  summary: string;
  items: ActionResultItem[];
  next: string; // la suite à faire, une phrase
  gift: string; // clé du cadeau utilisé ("pro-2026-12", "starter-noel-2026"), vide sinon
};

export type ActionData = {
  v: 2;
  why: string;
  minutes: number;
  steps: string[];
  links: ActionLink[];
  ok: string;
  spark: string; // ce que Spark ferait, une phrase courte
  effort: "small" | "medium" | "big";
  label: string; // pour « Spark a trouvé pour toi » : Partenaire, Client, Occasion
  step?: string; // id de l'étape de la Carte du projet que l'action fait avancer
  result: ActionResult | null;
};

// Étape réservée aux trouvailles de Spark (statut FOUND tant que le client
// n'a pas choisi).
export const FOUND_STAGE = "Trouvé par Spark";

// Tokens affichés sous « Laisser Spark faire », selon la taille de la tâche.
export const EFFORT_TOKENS: Record<ActionData["effort"], number> = { small: 10_000, medium: 25_000, big: 45_000 };

export function formatTokens(n: number): string {
  return n.toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ");
}

// Niveaux : 0 Starter, 1 Pro, 2 Élite, 3 Veille, 4 VIP (comme l'Analyse).
export function sparkCanDo(level: number): boolean {
  return level >= 2;
}

// « Spark a trouvé pour toi » : tous les combien de jours, et combien.
export const FOUND_EVERY_DAYS: Record<number, number> = { 2: 30, 3: 14, 4: 7 };
export const FOUND_COUNT: Record<number, number> = { 2: 1, 3: 2, 4: 3 };

// Actions que Spark peut faire par jour (filet de sécurité, en plus des tokens).
export const SPARK_DAILY: Record<number, number> = { 0: 1, 1: 1, 2: 8, 3: 15, 4: 30 };

// Le cadeau de Spark pour Starter et Pro : Spark fait une action offerte.
// Pro : une par mois. Starter : une par fête. Ne compte pas dans les tokens.
const OCCASIONS: { key: string; label: string; from: [number, number]; to: [number, number] }[] = [
  { key: "noel", label: "Cadeau de Noël", from: [12, 1], to: [12, 31] },
  { key: "nouvel-an", label: "Cadeau du Nouvel An", from: [1, 1], to: [1, 10] },
  { key: "saint-valentin", label: "Cadeau de la Saint-Valentin", from: [2, 7], to: [2, 14] },
  { key: "printemps", label: "Cadeau de printemps", from: [4, 1], to: [4, 15] },
  { key: "fete-meres", label: "Cadeau de la fête des mères", from: [5, 20], to: [5, 31] },
  { key: "ete", label: "Cadeau de l'été", from: [7, 1], to: [7, 15] },
  { key: "rentree", label: "Cadeau de la rentrée", from: [9, 1], to: [9, 15] },
  { key: "black-friday", label: "Cadeau du Black Friday", from: [11, 20], to: [11, 30] },
];

export function giftFor(level: number, now = new Date()): { key: string; label: string } | null {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if (level === 1) return { key: `pro-${y}-${String(m).padStart(2, "0")}`, label: "Offert ce mois-ci" };
  if (level === 0) {
    const md = m * 100 + d;
    const o = OCCASIONS.find((x) => md >= x.from[0] * 100 + x.from[1] && md <= x.to[0] * 100 + x.to[1]);
    return o ? { key: `starter-${o.key}-${y}`, label: o.label } : null;
  }
  return null;
}

function s(x: unknown, max: number): string {
  return typeof x === "string" ? x.trim().slice(0, max) : "";
}
function list(x: unknown, n: number, max: number): string[] {
  return Array.isArray(x) ? x.map((v) => s(v, max)).filter(Boolean).slice(0, n) : [];
}
function safeUrl(x: unknown): string {
  const u = s(x, 400);
  try {
    const p = new URL(u);
    return p.protocol === "https:" || p.protocol === "http:" ? p.toString() : "";
  } catch {
    return "";
  }
}
export function domainOfUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function cleanLinks(x: unknown): ActionLink[] {
  if (!Array.isArray(x)) return [];
  return x
    .map((l) => (l && typeof l === "object" ? (l as Record<string, unknown>) : {}))
    .map((l) => ({ name: s(l.name, 80), desc: s(l.desc, 120), url: safeUrl(l.url) }))
    .filter((l) => l.name && l.url)
    .slice(0, 4);
}

export function cleanResult(x: unknown): ActionResult | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const items = Array.isArray(r.items)
    ? r.items
        .map((i) => (i && typeof i === "object" ? (i as Record<string, unknown>) : {}))
        .map((i) => ({
          title: s(i.title, 120),
          sub: s(i.sub, 400),
          status: i.status === "yes" || i.status === "no" ? (i.status as "yes" | "no") : null,
          url: safeUrl(i.url),
        }))
        .filter((i) => i.title)
        .slice(0, 12)
    : [];
  const summary = s(r.summary, 600);
  if (!summary && items.length === 0) return null;
  return { at: s(r.at, 40) || new Date().toISOString(), summary, items, next: s(r.next, 300), gift: s(r.gift, 60) };
}

export function cleanActionData(x: unknown): ActionData | null {
  if (!x || typeof x !== "object") return null;
  const d = x as Record<string, unknown>;
  if (d.v !== 2) return null;
  const effort = d.effort === "small" || d.effort === "big" ? d.effort : "medium";
  const minutes = typeof d.minutes === "number" && d.minutes > 0 ? Math.min(240, Math.round(d.minutes)) : 0;
  return {
    v: 2,
    why: s(d.why, 400),
    minutes,
    steps: list(d.steps, 6, 220),
    links: cleanLinks(d.links),
    ok: s(d.ok, 220),
    spark: s(d.spark, 160),
    effort,
    label: s(d.label, 30),
    step: s(d.step, 20) || undefined,
    result: cleanResult(d.result),
  };
}

export function parseActionData(raw: string | null | undefined): ActionData | null {
  if (!raw) return null;
  try {
    return cleanActionData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function minutesLabel(m: number): string {
  if (!m) return "";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r}` : `${h} h`;
}
