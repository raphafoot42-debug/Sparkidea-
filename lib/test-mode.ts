// ---------------------------------------------------------------------------
// MODE TEST (demandé par Raphaël le 06/12) : pendant les tests avec son frère,
// on coupe les protections qui empêchent de refaire des essais gratuits :
// - 1 analyse gratuite par appareil tous les 5 jours (lib/device-lock.ts) ;
// - 1 essai de 7 jours par appareil, 5 par connexion (lib/trial-guard.ts) ;
// - les plafonds quotidiens par connexion (analyses, affinages, chat gratuit,
//   inscriptions), qui passent à TEST_LIMIT.
// Les protections de sécurité (connexion, code admin) restent actives.
//
// Le mode test S'ARRÊTE TOUT SEUL à la date ci-dessous : les protections se
// remettent en place automatiquement, rien à oublier. Pour l'arrêter plus
// tôt, mettre une date passée.
// ---------------------------------------------------------------------------
export const TEST_MODE_UNTIL = "2026-12-20T23:59:59+01:00";

export function isTestMode(): boolean {
  const until = Date.parse(TEST_MODE_UNTIL);
  return Number.isFinite(until) && Date.now() < until;
}

const TEST_LIMIT = 200;

// Plafond à appliquer : normal hors mode test, très large pendant.
export function limitOrTest(normal: number): number {
  return isTestMode() ? Math.max(normal, TEST_LIMIT) : normal;
}
