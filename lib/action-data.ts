import { db } from "./db";
import { FOUND_EVERY_DAYS, FOUND_STAGE, parseActionData, type ActionData } from "./action-types";

// Colonnes ajoutées à la main (voir SQL-actions.txt) :
//   "Quest"."actionData"   : le format riche d'une action (JSON)
//   "Idea"."lastActivityAt": dernière action faite ou terminée par Spark
// Si le SQL n'a pas encore été collé, tout continue de marcher : les actions
// s'affichent au format simple et l'analyse se base sur les dates des actions.

export async function readActionData(questIds: string[]): Promise<Map<string, ActionData>> {
  const out = new Map<string, ActionData>();
  if (questIds.length === 0) return out;
  try {
    const rows = await db.$queryRaw<{ id: string; actionData: string | null }[]>`
      SELECT "id", "actionData" FROM "Quest" WHERE "id" = ANY(${questIds}::text[])`;
    for (const r of rows) {
      const d = parseActionData(r.actionData);
      if (d) out.set(r.id, d);
    }
  } catch {
    // colonne absente : format simple
  }
  return out;
}

export async function writeActionData(questId: string, data: ActionData): Promise<boolean> {
  try {
    await db.$executeRaw`UPDATE "Quest" SET "actionData" = ${JSON.stringify(data)} WHERE "id" = ${questId}`;
    return true;
  } catch {
    return false;
  }
}

export async function touchActivity(ideaId: string): Promise<void> {
  await db.$executeRaw`UPDATE "Idea" SET "lastActivityAt" = NOW() WHERE "id" = ${ideaId}`.catch(() => 0);
}

export async function lastActivityAt(ideaId: string): Promise<Date | null> {
  try {
    const rows = await db.$queryRaw<{ lastActivityAt: Date | null }[]>`
      SELECT "lastActivityAt" FROM "Idea" WHERE "id" = ${ideaId}`;
    if (rows[0]?.lastActivityAt) return new Date(rows[0].lastActivityAt);
  } catch {
    // colonne absente : on se rabat sur la dernière action faite
  }
  const q = await db.quest.findFirst({
    where: { ideaId, status: "DONE", completedAt: { not: null } },
    orderBy: { completedAt: "desc" },
    select: { completedAt: true },
  });
  return q?.completedAt ?? null;
}

// Le cadeau de ce mois (Pro) ou de cette fête (Starter) a-t-il déjà servi ?
export async function giftUsed(userId: string, key: string): Promise<boolean> {
  try {
    const rows = await db.$queryRaw<{ n: bigint | number }[]>`
      SELECT COUNT(*) AS n FROM "Quest" q JOIN "Idea" i ON i."id" = q."ideaId"
      WHERE i."userId" = ${userId} AND q."actionData" LIKE ${`%"gift":"${key}"%`}`;
    return Number(rows[0]?.n ?? 0) > 0;
  } catch {
    return true; // sans la colonne, on ne peut pas suivre le cadeau : pas de cadeau
  }
}

// Ce que Spark a fait sur un projet, pour la page Analyse.
export async function sparkReports(ideaId: string, limit = 8) {
  try {
    const rows = await db.$queryRaw<{ id: string; title: string; actionData: string | null }[]>`
      SELECT "id", "title", "actionData" FROM "Quest"
      WHERE "ideaId" = ${ideaId} AND "actionData" LIKE '%"result":{%'
      ORDER BY "createdAt" DESC LIMIT 40`;
    return rows
      .map((r) => ({ id: r.id, title: r.title, data: parseActionData(r.actionData) }))
      .filter((r) => r.data?.result)
      .map((r) => ({ id: r.id, title: r.title, result: r.data!.result! }))
      .sort((a, b) => b.result.at.localeCompare(a.result.at))
      .slice(0, limit);
  } catch {
    return [];
  }
}

// « Spark a trouvé pour toi » : est-ce le moment de chercher à nouveau ?
export async function foundIsDue(ideaId: string, level: number): Promise<boolean> {
  const every = FOUND_EVERY_DAYS[level];
  if (!every) return false;
  const last = await db.quest.findFirst({
    where: { ideaId, stageLabel: FOUND_STAGE },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return !last || Date.now() - last.createdAt.getTime() >= every * 24 * 3600 * 1000;
}

// Quand la carte du projet change : on remplace seulement les actions à faire
// devenues inutiles. On garde les actions faites, les trouvailles de Spark et
// les actions où Spark a déjà travaillé (son résultat reste visible), et
// celles choisies dans le Business plan (23/12).
export async function clearStalePending(ideaId: string): Promise<void> {
  try {
    await db.$executeRaw`
      DELETE FROM "Quest"
      WHERE "ideaId" = ${ideaId}
        AND "status" = 'PENDING'
        AND "stageLabel" <> ${FOUND_STAGE}
        AND "stageLabel" <> 'Business plan'
        AND ("actionData" IS NULL OR "actionData" NOT LIKE '%"result":{%')`;
  } catch {
    // Colonne actionData absente : ancien comportement, sans toucher aux trouvailles.
    await db.quest.deleteMany({ where: { ideaId, status: "PENDING", stageLabel: { notIn: [FOUND_STAGE, "Business plan"] } } });
  }
}
