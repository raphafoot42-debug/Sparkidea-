// Analyse d'un projet (page /dashboard/analyse), format 2 — décidé le 19/12
// avec Raphaël. Fichier PUR (aucun accès base ni réseau) : serveur ET page.
//
// Ce qui change avec le forfait (même échelle que la Concurrence, voir
// lib/market-watch.ts) :
//   0 Starter (et l'essai) · 1 Pro · 2 Élite · 3 Veille (150 €) · 4 VIP (250 €)
// Plus le forfait est haut, plus il y a de tests, de sources et d'étapes dans
// l'analyse complète. Le VIP reçoit en plus « la méthode exacte » (le pas à
// pas précis) et une astuce de terrain pour chaque test. Les forfaits plus
// petits ont toujours une technique qui marche, jamais une page vide.

export type AnalysisLevel = 0 | 1 | 2 | 3 | 4;

export const LEVEL_NAMES: Record<AnalysisLevel, string> = { 0: "Starter", 1: "Pro", 2: "Élite", 3: "Veille", 4: "VIP" };

export const TESTS_BY_LEVEL: Record<AnalysisLevel, number> = { 0: 3, 1: 5, 2: 8, 3: 8, 4: 10 };
export const SEARCHES_BY_LEVEL: Record<AnalysisLevel, number> = { 0: 1, 1: 2, 2: 3, 3: 3, 4: 5 };
export const SOURCES_BY_LEVEL: Record<AnalysisLevel, number> = { 0: 1, 1: 3, 2: 4, 3: 5, 4: 6 };

export type Point = { title: string; why: string[]; todo: string; method: string[] };
export type Test = {
  q: string;
  why: string;
  how: string[];
  ok: string;
  time: string;
  cost: string;
  tip: string;
  track: "marketing" | "technique";
  status: 0 | 1 | 2; // 0 à tester · 1 validé · 2 faux
};
export type Figure = { value: string; label: string; src: number | null };
export type Section = {
  key: string;
  title: string;
  sub: string;
  summary: string[];
  figures: Figure[];
  meaning: string;
  template: string;
  method: string[];
};
export type ReportStep = { title: string; paragraphs: string[]; quote: string };
export type Source = { url: string; title: string; domain: string; kind: string; date: string; quote: string };
export type UsefulLink = { url: string; title: string; domain: string; kind: string; desc: string };
export type Goal = { metric: "clients" | "revenue" | "audience"; target: number; label: string };

export type AnalysisV2 = {
  v: 2;
  level: AnalysisLevel;
  schemaHash: string;
  generatedAt: string;
  forces: Point[];
  freins: Point[];
  priority: { title: string; detail: string; track: "marketing" | "technique" };
  goal: Goal | null;
  tests: Test[];
  sections: Section[];
  report: ReportStep[];
  sources: Source[];
  links: UsefulLink[];
  progress?: { hash: string; text: string };
};

// Les sections de « Ton projet en profondeur », dans l'ordre de la page.
export const SECTION_DEFS: { key: string; title: string; sub: string; icon: string }[] = [
  { key: "marche", title: "Le marché", sub: "Taille, demande et tendance", icon: "market" },
  { key: "clients", title: "Tes clients", sub: "Qui achète et comment les convaincre", icon: "people" },
  { key: "probleme", title: "Le problème que tu résous", sub: "Pourquoi ils ont besoin de toi", icon: "bolt" },
  { key: "unique", title: "Ce qui te rend unique", sub: "Ton avantage face aux autres", icon: "star" },
  { key: "argent", title: "Comment gagner de l'argent", sub: "Prix, marge et revenus possibles", icon: "euro" },
  { key: "budget", title: "Ton budget et ta rentabilité", sub: "Ce qu'il faut pour démarrer, quand tu gagnes", icon: "wallet" },
  { key: "acquisition", title: "Comment trouver tes clients", sub: "Les canaux qui marchent pour toi", icon: "mega" },
  { key: "demarches", title: "Les démarches et les règles", sub: "Ce qu'il faut faire pour vendre en règle", icon: "doc" },
  { key: "occasions", title: "Les occasions à saisir", sub: "Ce qui peut accélérer ton projet", icon: "spark" },
];

// Étapes de l'analyse complète, par forfait. « Le marché en chiffres » n'est
// pas rédigé par l'IA : la page l'assemble avec les chiffres sourcés de la
// section Marché (aucun appel en plus).
export const REPORT_STEPS: Record<AnalysisLevel, string[]> = {
  0: ["Comprendre ton idée", "Tes clients et comment les convaincre", "Gagner de l'argent", "Ton plan pour les 30 prochains jours"],
  1: ["Comprendre ton idée", "Le marché et la demande", "Tes clients et comment les convaincre", "Gagner de l'argent", "Les risques à surveiller", "Ton plan pour les 30 prochains jours"],
  2: ["Comprendre ton idée", "Le marché et la demande", "Tes clients et comment les convaincre", "Gagner de l'argent", "Les risques à surveiller", "Ton plan pour les 30 prochains jours"],
  3: ["Comprendre ton idée", "Le marché et la demande", "Tes clients et comment les convaincre", "Gagner de l'argent", "Les risques à surveiller", "Ton plan pour les 30 prochains jours", "Ton plan sur 90 jours"],
  4: ["Comprendre ton idée", "Le marché et la demande", "Tes clients et comment les convaincre", "Gagner de l'argent", "Les risques à surveiller", "Ton plan pour les 30 prochains jours", "Ton plan sur 90 jours", "La méthode exacte pour signer tes 10 premiers clients"],
};

export function verdictFor(score: number): string {
  if (score >= 8) return "Très prometteur";
  if (score >= 6.5) return "Prometteur";
  if (score >= 5) return "À consolider";
  return "Fragile";
}

export function isAnalysisV2(x: unknown): x is AnalysisV2 {
  return !!x && typeof x === "object" && (x as { v?: unknown }).v === 2 && Array.isArray((x as { sections?: unknown }).sections);
}

// Ce que la page reçoit : rien de ce que le forfait actuel n'inclut (si le
// client est descendu de forfait depuis la génération, le contenu VIP n'est
// pas envoyé au navigateur).
export function analysisForLevel(a: AnalysisV2, level: AnalysisLevel): AnalysisV2 {
  const vip = level >= 4;
  return {
    ...a,
    forces: a.forces.map((p) => ({ ...p, method: vip ? p.method : [] })),
    freins: a.freins.map((p) => ({ ...p, method: vip ? p.method : [] })),
    tests: a.tests.slice(0, TESTS_BY_LEVEL[level]).map((t) => ({ ...t, tip: vip ? t.tip : "" })),
    sections: a.sections.map((s) => ({ ...s, method: vip ? s.method : [], template: level >= 1 ? s.template : "" })),
    report: a.report.filter((s) => REPORT_STEPS[level].includes(s.title)),
    sources: a.sources.slice(0, SOURCES_BY_LEVEL[level]),
    progress: a.progress,
  };
}

// Essai gratuit (23/12) : l'analyse montrée pendant l'essai, tirée du plan
// déjà fait (notes des critères, risques, première étape), SANS appel à l'IA.
type PlanNode = { type?: string; label?: string; comment?: string };
type PlanCriteria = Record<string, { score?: number; note?: string }>;
function shortTitle(note: string): string {
  const first = note.split(/[:.;]/)[0].trim();
  return first.length > 90 ? first.slice(0, 88).trimEnd() + "…" : first;
}
export function trialAnalysisFromSchema(schema: { nodes?: PlanNode[]; criteria?: PlanCriteria }): AnalysisV2 {
  const nodes = (schema.nodes ?? []).filter((n) => typeof n.label === "string" && n.label.trim());
  const crit = Object.values(schema.criteria ?? {})
    .filter((c) => typeof c?.note === "string" && c.note.trim() && typeof c.score === "number")
    .sort((a, b) => (b.score as number) - (a.score as number));
  const fromCrit = (c: { note?: string }): Point => ({ title: shortTitle(c.note as string), why: [c.note as string], todo: "", method: [] });
  const risks = nodes.filter((n) => n.type === "risk").slice(0, 2);
  const first = nodes.find((n) => n.type === "todo");
  return {
    v: 2,
    level: 0,
    schemaHash: "trial",
    generatedAt: new Date().toISOString(),
    forces: crit.slice(0, 2).map(fromCrit),
    freins: risks.length
      ? risks.map((n) => ({ title: (n.label as string).trim(), why: typeof n.comment === "string" && n.comment ? [n.comment] : [], todo: "", method: [] }))
      : crit.slice(-2).reverse().map(fromCrit),
    priority: first
      ? { title: (first.label as string).trim(), detail: typeof first.comment === "string" ? first.comment : "", track: "technique" }
      : { title: "", detail: "", track: "technique" },
    goal: null,
    tests: [],
    sections: [],
    report: [],
    sources: [],
    links: [],
  };
}
