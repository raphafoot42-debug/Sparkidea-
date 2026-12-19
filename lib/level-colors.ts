// Couleur de la barre de progression selon le palier (19/12) : couleurs du
// site de 0 à 100 %, puis rouge (100-200 %), violet (200-300 %), ambre,
// vert… et on recommence. Une seule couleur à la fois sur la barre. Sans accès à la base : importable côté navigateur.
// [début du dégradé, fin du dégradé]
export const LEVEL_COLORS: [string, string][] = [
  ["var(--line)", "var(--line2)"], // 0-100 % : couleurs du site
  ["#e11d48", "#fb7185"], // 100-200 % : rouge
  ["#7c3aed", "#a78bfa"], // 200-300 % : violet
  ["#d97706", "#fbbf24"], // 300-400 % : ambre
  ["#059669", "#34d399"], // 400-500 % : vert
];

export function levelColors(level: number): [string, string] {
  const n = LEVEL_COLORS.length;
  return LEVEL_COLORS[((level % n) + n) % n];
}
