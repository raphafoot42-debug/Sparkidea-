import { db } from "./db";
import { isTestMode } from "./test-mode";

// ---------------------------------------------------------------------------
// Les 8 messages de l'essai gratuit (23/12, décidé avec Raphaël).
//
// Pendant les 4 jours d'essai, Spark répond à 8 messages en tout, partagés
// entre le Spark (la page de discussion) et la carte du projet. Chaque
// message compte pour 1, quel que soit le modèle (Haiku ou Sonnet ; Opus
// reste réservé à l'Élite). Tout le reste de l'essai n'appelle pas l'IA.
// Coût d'un essai : environ 0,20 € au plus.
//
// Le compteur est rangé dans la table RateLimit (clé « trial-msgs:<id> »),
// sans fenêtre de temps : il ne repart jamais à zéro. Comme pour le budget
// gratuit (lib/free-budget.ts), si la base ne répond pas, on BLOQUE.
// Le plafond en tokens (TRIAL_TOKEN_LIMIT) reste en place en plus.
// ---------------------------------------------------------------------------

import { TRIAL_MESSAGE_LIMIT } from "./trial";
export { TRIAL_MESSAGE_LIMIT };

const key = (userId: string) => `trial-msgs:${userId}`;

export async function trialMessagesUsedCount(userId: string): Promise<number> {
  try {
    const rows = await db.$queryRaw<{ count: number }[]>`SELECT "count" FROM "RateLimit" WHERE "key" = ${key(userId)}`;
    return Math.max(0, Number(rows[0]?.count ?? 0));
  } catch {
    return TRIAL_MESSAGE_LIMIT;
  }
}

export async function trialMessagesLeft(userId: string): Promise<number> {
  return Math.max(0, TRIAL_MESSAGE_LIMIT - (await trialMessagesUsedCount(userId)));
}

/**
 * Réserve 1 message de l'essai AVANT l'appel à l'IA. Renvoie null si les 8
 * messages sont déjà utilisés (ou si la base ne répond pas). Sinon, `release`
 * rend le message si l'IA n'a pas répondu, et `left` dit combien il en reste.
 */
export async function reserveTrialMessage(
  userId: string
): Promise<{ left: number; release: () => Promise<void> } | null> {
  if (isTestMode()) return { left: TRIAL_MESSAGE_LIMIT, release: async () => {} };
  try {
    const rows = await db.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimit" ("key", "windowStart", "count")
      VALUES (${key(userId)}, NOW(), 1)
      ON CONFLICT ("key") DO UPDATE SET "count" = "RateLimit"."count" + 1
      RETURNING "count"`;
    const count = Number(rows[0]?.count ?? TRIAL_MESSAGE_LIMIT + 1);
    const release = async () => {
      await db.$executeRaw`UPDATE "RateLimit" SET "count" = GREATEST(0, "count" - 1) WHERE "key" = ${key(userId)}`.catch(() => {});
    };
    if (count > TRIAL_MESSAGE_LIMIT) {
      await release();
      return null;
    }
    return { left: TRIAL_MESSAGE_LIMIT - count, release };
  } catch (err) {
    console.error("[trial-messages] Base indisponible : message de l'essai bloqué par sécurité.", err);
    return null;
  }
}

export function trialMessagesDoneText(language?: string | null): string {
  return language === "en"
    ? `You've used the ${TRIAL_MESSAGE_LIMIT} messages of your free trial. Your conversations stay here. Choose a plan to keep talking with Spark.`
    : `Tu as utilisé les ${TRIAL_MESSAGE_LIMIT} messages de ton essai. Tes conversations restent ici. Choisis ton forfait pour continuer avec Spark.`;
}
