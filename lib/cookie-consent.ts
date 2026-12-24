// Consentement cookies (26/12). Un seul cookie "spark_consent" (JSON), posé
// uniquement après un choix explicite (bandeau "Tout accepter" ou "Gérer mes
// choix"). Les cookies indispensables (session, sécurité, anti-abus — voir
// app/cookies/page.tsx) ne sont pas concernés : ils ne demandent pas de
// consentement et fonctionnent toujours. Le seul cookie concerné par un vrai
// choix aujourd'hui est "affitor_click_id" (attribution à un partenaire) :
// Spark Idea n'utilise aucun cookie de mesure d'audience ni de publicité
// ciblée tant qu'aucun n'est ajouté ici ET dans app/cookies/page.tsx.

const COOKIE_NAME = "spark_consent";

export type CookieConsent = { referral: boolean; at: string };

export function readConsent(): CookieConsent | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE_NAME}=([^;]*)`));
  if (!match) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(match[1]));
    return typeof parsed?.referral === "boolean" ? parsed : null;
  } catch {
    return null;
  }
}

export function writeConsent(consent: CookieConsent) {
  const expires = new Date();
  expires.setFullYear(expires.getFullYear() + 1);
  document.cookie = `${COOKIE_NAME}=${encodeURIComponent(JSON.stringify(consent))};expires=${expires.toUTCString()};path=/;samesite=lax`;
}

/** Vrai seulement si le visiteur a explicitement accepté le cookie de parrainage. */
export function hasReferralConsent(): boolean {
  return readConsent()?.referral === true;
}
