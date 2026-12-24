// ---------------------------------------------------------------------------
// Paramètres → Général → Profil (26/12) : les choix possibles, sans accès à la
// base (ce fichier sert aussi au navigateur). Les couleurs ont une teinte pour
// le thème sombre et une pour le thème clair, toujours lisibles.
// ---------------------------------------------------------------------------

export type ProfileColor = { id: string; fr: string; en: string; dark: string | null; light: string | null };

// « spark » = le dégradé de Spark (pas de couleur fixe).
export const PROFILE_COLORS: ProfileColor[] = [
  { id: "spark", fr: "Spark", en: "Spark", dark: null, light: null },
  { id: "cyan", fr: "Cyan", en: "Cyan", dark: "#22d3ee", light: "#0e7490" },
  { id: "violet", fr: "Violet", en: "Violet", dark: "#a78bfa", light: "#6d28d9" },
  { id: "blue", fr: "Bleu", en: "Blue", dark: "#60a5fa", light: "#1d4ed8" },
  { id: "green", fr: "Vert", en: "Green", dark: "#4ade80", light: "#15803d" },
  { id: "amber", fr: "Ambre", en: "Amber", dark: "#fbbf24", light: "#b45309" },
  { id: "rose", fr: "Rose", en: "Pink", dark: "#fb7185", light: "#be123c" },
  { id: "slate", fr: "Gris", en: "Grey", dark: "#94a3b8", light: "#475569" },
];

// Couleur du prénom : « default » = couleur du texte, « avatar » = comme le rond.
export const NAME_COLOR_EXTRA = [
  { id: "default", fr: "Par défaut", en: "Default" },
  { id: "avatar", fr: "Comme le rond", en: "Like the circle" },
];

export const WORK_OPTIONS: { id: string; fr: string; en: string; brief: string }[] = [
  { id: "first", fr: "Je lance mon premier projet", en: "I'm launching my first project", brief: "lance son tout premier projet" },
  { id: "owner", fr: "J'ai déjà une entreprise", en: "I already run a business", brief: "a déjà une entreprise" },
  { id: "side", fr: "Je prépare un projet à côté de mon travail", en: "I'm building a project alongside my job", brief: "prépare son projet à côté de son travail" },
  { id: "student", fr: "Je suis étudiant", en: "I'm a student", brief: "est étudiant" },
  { id: "coach", fr: "J'accompagne d'autres créateurs", en: "I support other founders", brief: "accompagne d'autres créateurs d'entreprise" },
  { id: "other", fr: "Autre", en: "Other", brief: "" },
];

export const ABOUT_MAX = 500;
export const FIRST_NAME_MAX = 30;

export function isAvatarColor(id: unknown): id is string {
  return typeof id === "string" && PROFILE_COLORS.some((c) => c.id === id);
}

export function isNameColor(id: unknown): id is string {
  return typeof id === "string" && (id === "default" || id === "avatar" || PROFILE_COLORS.some((c) => c.id === id));
}

export function isWork(id: unknown): id is string {
  return typeof id === "string" && WORK_OPTIONS.some((w) => w.id === id);
}

function colorOf(id: string | null | undefined): ProfileColor | null {
  return PROFILE_COLORS.find((c) => c.id === id) ?? null;
}

/**
 * Le rond : variables CSS pour les deux thèmes, lues par la classe « pf-av »
 * (voir PROFILE_CSS). Rien de défini = le dégradé de Spark, comme avant.
 */
export function avatarVars(avatarColor: string | null | undefined): Record<string, string> {
  const c = colorOf(avatarColor);
  if (!c || !c.dark || !c.light) return {};
  return {
    "--pf-bg-d": `${c.dark}2e`,
    "--pf-bd-d": `${c.dark}88`,
    "--pf-bg-l": `${c.light}24`,
    "--pf-bd-l": `${c.light}80`,
  };
}

/** Le prénom : classe + variables CSS (voir PROFILE_CSS). */
export function nameLook(
  nameColor: string | null | undefined,
  avatarColor: string | null | undefined
): { className: string; vars: Record<string, string> } {
  const id = nameColor === "avatar" ? avatarColor || "spark" : nameColor;
  if (!id || id === "default") return { className: "", vars: {} };
  if (id === "spark") return { className: "pf-grad", vars: {} };
  const c = colorOf(id);
  if (!c || !c.dark || !c.light) return { className: "", vars: {} };
  return { className: "pf-nm", vars: { "--pf-nm-d": c.dark, "--pf-nm-l": c.light } };
}

// À poser une fois dans la page (balise <style>) là où le rond ou le prénom
// sont affichés. Le thème vient de <html data-theme="dark|light">.
export const PROFILE_CSS = `
.pf-av[style*="--pf-bg-d"]{background:var(--pf-bg-d)!important;border-color:var(--pf-bd-d)!important}
[data-theme="light"] .pf-av[style*="--pf-bg-l"]{background:var(--pf-bg-l)!important;border-color:var(--pf-bd-l)!important}
.pf-nm.pf-nm{color:var(--pf-nm-d)}
[data-theme="light"] .pf-nm.pf-nm{color:var(--pf-nm-l)}
.pf-grad.pf-grad{background:linear-gradient(90deg,var(--line),var(--line2));-webkit-background-clip:text;background-clip:text;color:transparent}
`;
