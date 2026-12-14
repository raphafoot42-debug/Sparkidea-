// Essai gratuit après inscription, avant tout paiement : 4 jours (7 avant le
// 14/12, réduit avec Raphaël pour économiser la clé API), avec toutes
// les fonctionnalités débloquées (export PDF, suivi...), mais l'IA est
// plafonnée en nombre de messages pour garder le coût par essai très bas
// (cible : moins de 1 € par essai, voir lib/plan-limits.ts).
// Démarre à l'inscription (subscriptionStatus = "TRIAL" + trialStartedAt).
// Le vrai garde-fou de coût, c'est TRIAL_MESSAGE_LIMIT : une fois atteint,
// le chat IA est bloqué même s'il reste des jours d'essai. La durée, elle,
// ne coûte rien de plus toute seule.
// Pour ajuster : change UNIQUEMENT ces deux constantes, tout le reste de
// l'application (bannière, quota affiché, API) les lit d'ici.
export const TRIAL_DURATION_DAYS = 4;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;
export const TRIAL_MESSAGE_LIMIT = 12; // 25 avant le 14/12
// Plafond de quêtes générées PAR PISTE (marketing / technique) pendant l'essai.
// Chaque nouveau lot de quêtes est un appel IA payant (~4 centimes) qui ne
// passe pas par le compteur de messages : sans plafond, un utilisateur très
// actif (ou un script) pouvait en déclencher un nombre illimité pendant l'essai.
// Un lot contient 1 à 5 quêtes : 6 par piste = environ 2 lots par piste
// (10 avant le 14/12, réduit avec l'essai de 4 jours).
export const TRIAL_MAX_QUESTS_PER_TRACK = 6;

type TrialUser = {
  subscriptionStatus: string;
  trialStartedAt: Date | null;
};

export function isTrialActive(user: TrialUser): boolean {
  if (user.subscriptionStatus !== "TRIAL") return false;
  if (!user.trialStartedAt) return false;
  return Date.now() - user.trialStartedAt.getTime() < TRIAL_DURATION_MS;
}

// Accès au dashboard : abonné actif OU essai en cours (temps ET quota non
// dépassés). Point d'entrée unique — remplace les anciens checks
// `subscriptionStatus !== "ACTIVE"` un peu partout dans le code.
export function hasDashboardAccess(user: TrialUser & { trialMessagesUsed?: number }): boolean {
  if (user.subscriptionStatus === "ACTIVE") return true;
  return isTrialActive(user);
}

export function trialMsRemaining(user: Pick<TrialUser, "trialStartedAt">): number {
  if (!user.trialStartedAt) return 0;
  return Math.max(0, TRIAL_DURATION_MS - (Date.now() - user.trialStartedAt.getTime()));
}

export function trialMessagesRemaining(trialMessagesUsed: number): number {
  return Math.max(0, TRIAL_MESSAGE_LIMIT - trialMessagesUsed);
}
