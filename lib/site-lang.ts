// Langue du site : français par défaut, anglais au choix via le bouton
// FR / EN. Mémorisée sur l'appareil pendant 1 an, comme le thème. Couvre
// les pages publiques (accueil, forfaits) et le tableau de bord. Les 4
// pages légales (CGV, confidentialité, cookies, mentions légales) restent
// en français uniquement, par choix délibéré.
export type SiteLang = "fr" | "en";
export const SITE_LANG_COOKIE = "spark_lang";

export function toSiteLang(value: string | null | undefined): SiteLang {
  return value === "en" ? "en" : "fr";
}
