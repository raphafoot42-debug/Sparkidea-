import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { hasDashboardAccess, TRIAL_TOKEN_LIMIT } from "@/lib/trial";
import { tokenLimitFor } from "@/lib/entitlements";
import { reserveAiTokens } from "@/lib/usage";
import { countTokens } from "@/lib/ai-usage";
import { clearLimit, rateLimit } from "@/lib/rate-limit";
import { analysisLevelFor } from "@/lib/analysis-store";
import { giftUsed, readActionData, touchActivity, writeActionData } from "@/lib/action-data";
import { giftFor, sparkCanDo, SPARK_DAILY, type ActionData } from "@/lib/action-types";
import { runSparkAction } from "@/lib/ai/action-runner";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// « Laisser Spark faire » : Spark fait l'action à la place du client.
// Élite, Veille et VIP : compté dans les tokens du forfait.
// Starter et Pro : seulement le cadeau du moment (une fête, ou une fois par
// mois), offert, sans toucher aux tokens.
export const maxDuration = 300;

const BodySchema = z.object({ questId: z.string().min(1).max(64) });
const SEARCHES: Record<number, number> = { 0: 2, 1: 2, 2: 3, 3: 4, 4: 5 };

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Un forfait actif est nécessaire." }, { status: 403 });
  }
  if (user.subscriptionStatus === "TRIAL") {
    return NextResponse.json({ error: "Disponible avec un forfait." }, { status: 403 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const quest = await db.quest.findUnique({ where: { id: parsed.data.questId }, include: { idea: true } });
  if (!quest || quest.idea.userId !== user.id) {
    return NextResponse.json({ error: "Action introuvable." }, { status: 404 });
  }
  if (!(await isProjectOpen(quest.ideaId))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  if (quest.status === "DONE" || quest.status === "DISMISSED") {
    return NextResponse.json({ error: "Cette action est déjà terminée." }, { status: 400 });
  }

  const current: ActionData = (await readActionData([quest.id])).get(quest.id) ?? {
    v: 2, why: "", minutes: 0, steps: [], links: [], ok: "", spark: "", effort: "medium", label: "", result: null,
  };
  if (current.result) return NextResponse.json({ result: current.result });

  const level = analysisLevelFor(user);
  let gift = "";
  if (!sparkCanDo(level)) {
    const g = giftFor(level);
    if (!g || (await giftUsed(user.id, g.key))) {
      return NextResponse.json({ error: "Tu fais cette action toi-même. Spark peut t'aider dans la conversation." }, { status: 403 });
    }
    gift = g.key;
  }

  const lockKey = `spark-do:${quest.id}`;
  const lock = await rateLimit(lockKey, 1, 300);
  if (!lock.ok) return NextResponse.json({ busy: true }, { status: 409 });
  const daily = await rateLimit(`spark-do-day:${user.id}`, SPARK_DAILY[level] ?? 1, 24 * 3600);
  if (!daily.ok) {
    await clearLimit(lockKey);
    return NextResponse.json({ error: "Spark a déjà fait beaucoup d'actions aujourd'hui. Il reprend demain." }, { status: 429 });
  }

  // Le cadeau ne touche pas aux tokens ; le reste est compté sur le forfait.
  const reservation = gift
    ? null
    : await reserveAiTokens({ userId: user.id, isTrial: false, source: "quest", monthlyLimit: tokenLimitFor(user), trialLimit: TRIAL_TOKEN_LIMIT, ideaId: quest.ideaId });
  if (reservation && !reservation.ok) {
    await clearLimit(lockKey);
    return NextResponse.json({ error: "Tu as utilisé tous tes tokens de ce mois-ci.", limitReached: true }, { status: 429 });
  }

  try {
    const schema = JSON.parse(quest.idea.schemaData) as SchemaResult;
    const { result, tokens } = await countTokens(() =>
      runSparkAction({
        schema,
        rawInput: quest.idea.rawInput,
        title: quest.title,
        detail: quest.detail,
        data: current,
        strong: !gift,
        searches: SEARCHES[level] ?? 2,
      })
    );
    if (reservation?.ok) await reservation.commit(tokens);
    const full = { ...result, gift };
    const saved = await writeActionData(quest.id, { ...current, result: full });
    if (!saved) throw new Error("Colonne actionData absente");
    // Une trouvaille confiée à Spark devient une action en cours.
    if (quest.status === "FOUND") await db.quest.update({ where: { id: quest.id }, data: { status: "PENDING" } });
    await touchActivity(quest.ideaId);
    return NextResponse.json({ result: full });
  } catch (err) {
    console.error("[actions/spark] Erreur :", err);
    if (reservation?.ok) await reservation.release();
    return NextResponse.json({ error: "Spark n'a pas pu finir. Réessaie dans un instant (aucun token décompté)." }, { status: 502 });
  } finally {
    await clearLimit(lockKey);
  }
}
