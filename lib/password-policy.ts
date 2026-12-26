import { z } from "zod";

// Règles des mots de passe (19/12, demandé par Raphaël) : 12 caractères
// minimum, avec une majuscule, une minuscule, un chiffre et un caractère
// spécial (point, tiret, @, !…). Partagées entre le serveur (zod) et les
// formulaires (ligne « Il manque : … » sous le champ, components/PasswordRules.tsx).

export const PASSWORD_RULES: { id: string; label: string; labelEn: string; test: (p: string) => boolean }[] = [
  { id: "length", label: "12 caractères", labelEn: "12 characters", test: (p) => p.length >= 12 },
  { id: "upper", label: "une majuscule", labelEn: "an uppercase letter", test: (p) => /[A-Z]/.test(p) },
  { id: "lower", label: "une minuscule", labelEn: "a lowercase letter", test: (p) => /[a-z]/.test(p) },
  { id: "digit", label: "un chiffre", labelEn: "a digit", test: (p) => /[0-9]/.test(p) },
  { id: "special", label: "un caractère spécial", labelEn: "a special character", test: (p) => /[^A-Za-z0-9]/.test(p) },
];

/** Les règles pas encore respectées, ex. ["une majuscule", "un chiffre"]. */
export function missingRules(p: string, en?: boolean): string[] {
  return PASSWORD_RULES.filter((r) => !r.test(p)).map((r) => (en ? r.labelEn : r.label));
}

export function isStrongPassword(p: string): boolean {
  return p.length <= 128 && PASSWORD_RULES.every((r) => r.test(p));
}

export const strongPassword = z
  .string()
  .max(128, "128 caractères maximum.")
  .refine((p) => p.length >= 12, "12 caractères minimum.")
  .refine((p) => /[A-Z]/.test(p), "Il faut au moins une majuscule.")
  .refine((p) => /[a-z]/.test(p), "Il faut au moins une minuscule.")
  .refine((p) => /[0-9]/.test(p), "Il faut au moins un chiffre.")
  .refine((p) => /[^A-Za-z0-9]/.test(p), "Il faut au moins un caractère spécial (. - @ ! …).");
