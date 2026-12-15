// Langue des pages publiques (accueil + forfaits) : français par défaut,
// anglais au choix via le bouton FR / EN. Mémorisée sur l'appareil pendant
// 1 an, comme le thème. Le reste du site (tableau de bord, analyse) reste
// en français ; Spark peut répondre en anglais (voir lib/ai/spark-persona.ts).
export type SiteLang = "fr" | "en";
export const SITE_LANG_COOKIE = "spark_lang";

export function toSiteLang(value: string | null | undefined): SiteLang {
  return value === "en" ? "en" : "fr";
}
