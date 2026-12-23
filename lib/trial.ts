// Essai gratuit après inscription, avant tout paiement : 4 jours (7 avant le
// 14/12, réduit avec Raphaël pour économiser la clé API), avec toutes
// les fonctionnalités débloquées (export PDF, suivi...), mais l'IA est
// plafonnée en tokens pour garder le coût par essai très bas
// (cible : moins de 1 € par essai, voir lib/plan-limits.ts).
// Démarre à l'inscription (subscriptionStatus = "TRIAL" + trialStartedAt).
// Le vrai garde-fou de coût, c'est TRIAL_TOKEN_LIMIT : une fois atteint,
// le chat IA est bloqué même s'il reste des jours d'essai. La durée, elle,
// ne coûte rien de plus toute seule.
// Pour ajuster : change UNIQUEMENT ces deux constantes, tout le reste de
// l'application (bannière, quota affiché, API) les lit d'ici.
export const TRIAL_DURATION_DAYS = 4;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;
// 80 000 tokens (19/12, avant : 12 messages) : à peu près le même coût d'IA,
// moins de 50 centimes par essai. Compteur : User.trialMessagesUsed, qui
// compte désormais des tokens (nom de colonne gardé pour ne rien casser).
// 23/12 : l'essai compte maintenant 8 MESSAGES (lib/trial-messages.ts). Ce
// plafond en tokens reste en filet de sécurité, assez haut pour ne jamais
// couper avant le 8e message : au pire environ 0,40 € par essai.
export const TRIAL_TOKEN_LIMIT = 120_000;
// Plafond d'actions générées PAR PISTE (marketing / technique) pendant l'essai.
// Chaque nouveau lot d'actions est un appel IA payant (~4 centimes) qui ne
// passe pas par le compteur de messages : sans plafond, un utilisateur très
// actif (ou un script) pouvait en déclencher un nombre illimité pendant l'essai.
// Un lot contient 1 à 5 actions : 6 par piste = environ 2 lots par piste
// (10 avant le 14/12, réduit avec l'essai de 4 jours).
export const TRIAL_MAX_QUESTS_PER_TRACK = 6;
// Messages avec Spark pendant tout l'essai (23/12), partagés entre Spark et
// la carte du projet. Compteur : lib/trial-messages.ts.
export const TRIAL_MESSAGE_LIMIT = 8;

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

export function trialTokensRemaining(trialTokensUsed: number): number {
  return Math.max(0, TRIAL_TOKEN_LIMIT - trialTokensUsed);
}

// Pendant l'essai, seuls les 8 messages de Spark appellent l'IA (voir
// lib/trial-messages.ts). Tout le reste répond ce message, sans rien coûter.
export function trialLockedText(language?: string | null): string {
  return language === "en"
    ? "Included with a plan. During your free trial, Spark answers your 8 messages."
    : "Inclus avec un forfait. Pendant ton essai, Spark répond à tes 8 messages.";
}
