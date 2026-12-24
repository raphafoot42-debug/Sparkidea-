// ---------------------------------------------------------------------------
// TOKENS EN PLUS (26/12, demandé par Raphaël) — les trois packs, sans accès à
// la base : ce fichier sert aussi à la page Paramètres (côté navigateur).
// Grille « zéro risque » : jamais à perte, même dans le pire cas (tout en
// Claude Fable 5.2). Un pack s'ajoute au total du MOIS EN COURS et s'arrête
// à la fin du mois. Le serveur (lib/token-packs.ts) ne fait confiance qu'à
// cette grille, jamais à un prix envoyé par le navigateur.
// ---------------------------------------------------------------------------

export type PackId = "s" | "m" | "l";

export type TokenPack = { id: PackId; name: string; nameEn: string; cents: number; tokens: number };

export const TOKEN_PACKS: TokenPack[] = [
  { id: "s", name: "Petit", nameEn: "Small", cents: 299, tokens: 90_000 },
  { id: "m", name: "Moyen", nameEn: "Medium", cents: 899, tokens: 340_000 },
  { id: "l", name: "Grand", nameEn: "Large", cents: 1799, tokens: 700_000 },
];

// 60 € au maximum par mois et par client (vérifié côté serveur).
export const PACKS_MONTHLY_CAP_CENTS = 6000;

export function isPackId(value: unknown): value is PackId {
  return value === "s" || value === "m" || value === "l";
}

export function packById(id: PackId): TokenPack {
  return TOKEN_PACKS.find((p) => p.id === id) ?? TOKEN_PACKS[0];
}

/** Tokens en plus par euro, comparé au petit pack (+26 %, +29 %). */
export function packBonusPercent(pack: TokenPack): number {
  const base = TOKEN_PACKS[0];
  return Math.round(((pack.tokens / pack.cents) / (base.tokens / base.cents) - 1) * 100);
}
