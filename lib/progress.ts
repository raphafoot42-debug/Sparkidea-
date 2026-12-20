import { db } from "./db";

// Barre de progression globale d'un projet (écran Historique), sur 0-100%.
//
// Volontairement PAS un simple ratio "actions cochées". Un client qui
// confirme toutes ses actions sans jamais déclarer de résultat réel ne doit
// jamais atteindre 100% — sinon la barre ne veut plus rien dire. 
//
// Répartition :
//   - Effort (actions confirmées, toutes pistes confondues) : plafonné à 40%.
//   - Résultat réel (dernier check-in vs l'objectif chiffré fixé)  : 60%.
// Sans objectif chiffré (targetMetric/targetValue), le résultat réel est
// impossible à évaluer : la barre reste plafonnée à la part effort (40%
// max) tant que l'utilisateur n'a pas fixé de cible chiffrée.
//
// Progression sans fin (19/12, demandé par Raphaël) : à 100 %, le client
// passe au palier suivant (bouton « niveau suivant », PrestigeClient). La
// barre continue (100 → 200 %, puis 200 → 300 %…) en changeant de couleur
// (voir lib/level-colors.ts) et ne compte que les actions et objectifs du
// palier en cours. Le numéro du palier vit dans des colonnes ajoutées à la
// main dans Supabase (SQL-a-coller-dans-Supabase.txt) : sans elles, palier 0
// pour tout le monde, exactement comme avant.
export type ProjectLevel = { level: number; startedAt: Date | null };

export async function getProjectLevel(ideaId: string): Promise<ProjectLevel> {
  try {
    const rows = await db.$queryRaw<{ prestigeLevel: number | null; levelStartedAt: Date | null }[]>`
      SELECT "prestigeLevel", "levelStartedAt" FROM "Idea" WHERE "id" = ${ideaId} LIMIT 1`;
    return { level: Number(rows[0]?.prestigeLevel ?? 0), startedAt: rows[0]?.levelStartedAt ?? null };
  } catch {
    return { level: 0, startedAt: null };
  }
}

/** Passe le projet au palier suivant. Renvoie false si les colonnes n'existent pas encore. */
export async function advanceProjectLevel(ideaId: string): Promise<boolean> {
  try {
    await db.$executeRaw`
      UPDATE "Idea" SET "prestigeLevel" = COALESCE("prestigeLevel", 0) + 1, "levelStartedAt" = ${new Date()}
      WHERE "id" = ${ideaId}`;
    return true;
  } catch {
    return false;
  }
}

export async function computeGlobalProgress(ideaId: string, startedAt?: Date | null): Promise<number> {
  const since = startedAt === undefined ? (await getProjectLevel(ideaId)).startedAt : startedAt;
  const inLevel = since ? { createdAt: { gte: since } } : {};
  const [doneQuestsCount, totalQuestsCount, latestGoal, latestCheckIn] = await Promise.all([
    db.quest.count({ where: { ideaId, status: "DONE", ...inLevel } }),
    db.quest.count({ where: { ideaId, ...inLevel } }),
    db.goal.findFirst({
      where: { ideaId, targetMetric: { not: null }, targetValue: { not: null }, ...inLevel },
      orderBy: { createdAt: "desc" },
    }),
    db.checkIn.findFirst({ where: { ideaId }, orderBy: { createdAt: "desc" } }),
  ]);

  const effortRatio = totalQuestsCount > 0 ? doneQuestsCount / totalQuestsCount : 0;
  const effortScore = Math.min(40, effortRatio * 40);

  if (!latestGoal || !latestGoal.targetMetric || !latestGoal.targetValue || latestGoal.targetValue <= 0) {
    return Math.round(effortScore);
  }

  const currentValue = latestCheckIn
    ? latestGoal.targetMetric === "clients"
      ? latestCheckIn.clients
      : latestGoal.targetMetric === "revenue"
        ? latestCheckIn.revenue
        : latestCheckIn.audience
    : 0;

  const resultRatio = Math.min(1, Math.max(0, currentValue / latestGoal.targetValue));
  const resultScore = resultRatio * 60;

  return Math.round(Math.min(100, effortScore + resultScore));
}

// Progression technique seule (écran Actions/Analyse) — un simple ratio de
// complétion sur la piste "technique", volontairement plus simple que la
// barre globale : ici on mesure juste l'effort d'affinage technique, pas
// un résultat business.
export async function computeTechnicalProgress(ideaId: string): Promise<number> {
  const [done, total] = await Promise.all([
    db.quest.count({ where: { ideaId, track: "technique", status: "DONE" } }),
    db.quest.count({ where: { ideaId, track: "technique" } }),
  ]);
  if (total === 0) return 0;
  return Math.round((done / total) * 100);
}
