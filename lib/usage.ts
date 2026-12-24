import crypto from "crypto";
import { db } from "./db";
import { startOfCurrentMonth } from "./plan-limits";
import { extraTokensThisMonth } from "./token-packs";

// ---------------------------------------------------------------------------
// Quota IA en TOKENS (19/12, avant : en messages) — UN SEUL compteur par mois
// pour tout Spark (chat du projet, chat des actions, fiches du plan…).
// Chaque action IA est notée dans UsageLog avec le nombre exact de tokens
// consommés (colonne "tokens", ajoutée à la main dans Supabase : voir
// SQL-a-coller-dans-Supabase.txt). Tant que la colonne n'existe pas, chaque
// action compte pour TOKENS_ESTIMATE, comme les anciennes lignes du mois.
// Fichier serveur uniquement (accès base de données).
// ---------------------------------------------------------------------------
export const AI_USAGE_SOURCES = ["schema", "quest"];

// Réservation avant l'appel IA (corrigée ensuite par le vrai chiffre), et
// valeur d'une ancienne ligne sans tokens notés : un échange moyen.
export const TOKENS_ESTIMATE = 5_000;

export async function countAiTokensThisMonth(userId: string): Promise<number> {
  const since = startOfCurrentMonth();
  try {
    const rows = await db.$queryRaw<{ total: bigint | number | null }[]>`
      SELECT COALESCE(SUM(COALESCE("tokens", ${TOKENS_ESTIMATE})), 0) AS total
      FROM "UsageLog"
      WHERE "userId" = ${userId} AND "source" = ANY(${AI_USAGE_SOURCES}) AND "createdAt" >= ${since}`;
    return Number(rows[0]?.total ?? 0);
  } catch {
    const count = await db.usageLog.count({
      where: { userId, source: { in: AI_USAGE_SOURCES }, createdAt: { gte: since } },
    });
    return count * TOKENS_ESTIMATE;
  }
}

type Reservation =
  | { ok: true; commit: (tokens: number) => Promise<void>; release: () => Promise<void> }
  | { ok: false };

async function insertUsage(userId: string, source: string, ideaId?: string): Promise<string> {
  const id = crypto.randomBytes(12).toString("hex");
  // 25/12 : on note aussi le projet, pour « Par projet » dans Utilisation
  // (colonne "ideaId" ajoutée par le fichier SQL du 25/12).
  if (ideaId) {
    try {
      await db.$executeRaw`
        INSERT INTO "UsageLog" ("id", "userId", "source", "tokens", "ideaId", "createdAt")
        VALUES (${id}, ${userId}, ${source}, ${TOKENS_ESTIMATE}, ${ideaId}, NOW())`;
      return id;
    } catch {
      // Colonne "ideaId" pas encore créée : ligne sans le projet.
    }
  }
  try {
    await db.$executeRaw`
      INSERT INTO "UsageLog" ("id", "userId", "source", "tokens", "createdAt")
      VALUES (${id}, ${userId}, ${source}, ${TOKENS_ESTIMATE}, NOW())`;
    return id;
  } catch {
    // Colonne "tokens" pas encore créée : ligne à l'ancienne.
    const row = await db.usageLog.create({ data: { userId, source } });
    return row.id;
  }
}

// Réserve une action IA AVANT l'appel, de façon atomique (un script qui
// envoie 100 requêtes en parallèle ne peut pas dépasser le quota) :
//  - Essai gratuit : incrément conditionnel du compteur de tokens de l'essai.
//  - Forfait payant : on note la réservation PUIS on recompte ; si le compte
//    était déjà au plafond, on retire la ligne et on refuse.
// commit(tokens) remplace la réservation par le vrai nombre de tokens.
// release() annule tout si l'appel IA échoue (le client ne paie rien).
// monthlyLimit = les tokens du FORFAIT (tokenLimitFor) : les tokens en plus
// achetés ce mois-ci (lib/token-packs.ts) sont ajoutés ici, pour tous.
export async function reserveAiTokens(params: {
  userId: string;
  isTrial: boolean;
  source: "schema" | "quest";
  monthlyLimit: number;
  trialLimit: number;
  ideaId?: string;
}): Promise<Reservation> {
  const { userId, isTrial, source, monthlyLimit, trialLimit, ideaId } = params;

  if (isTrial) {
    const claimed = await db.user.updateMany({
      where: { id: userId, trialMessagesUsed: { lt: trialLimit } },
      data: { trialMessagesUsed: { increment: TOKENS_ESTIMATE } },
    });
    if (claimed.count === 0) return { ok: false };
  }

  // Les actions de l'essai sont notées à part ("schema-trial"…) : elles ne
  // comptent pas dans le premier mois payé.
  const usageId = await insertUsage(userId, isTrial ? `${source}-trial` : source, ideaId);

  if (!isTrial) {
    const total = await countAiTokensThisMonth(userId);
    const limit = monthlyLimit + (await extraTokensThisMonth(userId));
    if (total - TOKENS_ESTIMATE >= limit) {
      await db.usageLog.delete({ where: { id: usageId } }).catch(() => undefined);
      return { ok: false };
    }
  }

  return {
    ok: true,
    commit: async (tokens: number) => {
      const real = Math.max(1, Math.round(tokens || TOKENS_ESTIMATE));
      await db.$executeRaw`UPDATE "UsageLog" SET "tokens" = ${real} WHERE "id" = ${usageId}`.catch(() => 0);
      if (isTrial && real !== TOKENS_ESTIMATE) {
        await db.user
          .update({ where: { id: userId }, data: { trialMessagesUsed: { increment: real - TOKENS_ESTIMATE } } })
          .catch(() => undefined);
      }
    },
    release: async () => {
      await db.usageLog.delete({ where: { id: usageId } }).catch(() => undefined);
      if (isTrial) {
        await db.user
          .update({ where: { id: userId }, data: { trialMessagesUsed: { decrement: TOKENS_ESTIMATE } } })
          .catch(() => undefined);
      }
    },
  };
}

/**
 * Tokens utilisés par projet (25/12) : ce mois-ci et depuis le début du suivi.
 * Seules les lignes notées avec leur projet comptent (depuis le SQL du 25/12).
 */
export async function aiTokensByProject(userId: string): Promise<{ ideaId: string; month: number; total: number }[]> {
  const since = startOfCurrentMonth();
  try {
    const rows = await db.$queryRaw<{ ideaId: string; month: bigint | number | null; total: bigint | number | null }[]>`
      SELECT "ideaId",
        COALESCE(SUM(CASE WHEN "createdAt" >= ${since} THEN COALESCE("tokens", ${TOKENS_ESTIMATE}) ELSE 0 END), 0) AS month,
        COALESCE(SUM(COALESCE("tokens", ${TOKENS_ESTIMATE})), 0) AS total
      FROM "UsageLog"
      WHERE "userId" = ${userId} AND "ideaId" IS NOT NULL AND "source" = ANY(${AI_USAGE_SOURCES})
      GROUP BY "ideaId"`;
    return rows.map((r) => ({ ideaId: r.ideaId, month: Number(r.month ?? 0), total: Number(r.total ?? 0) }));
  } catch {
    return [];
  }
}
