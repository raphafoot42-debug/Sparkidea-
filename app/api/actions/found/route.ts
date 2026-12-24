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
import { foundIsDue, writeActionData } from "@/lib/action-data";
import { FOUND_COUNT, FOUND_STAGE } from "@/lib/action-types";
import { generateFound } from "@/lib/ai/action-runner";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// « Spark a trouvé pour toi » : Spark cherche de vraies occasions sur le web.
// Élite : une fois par mois. Veille : toutes les 2 semaines. VIP : chaque
// semaine. Appelée par la page Actions quand c'est le moment ; le serveur
// revérifie la date, donc rappeler cette adresse ne relance rien.
// Compté dans les tokens du forfait.
export const maxDuration = 300;

const BodySchema = z.object({ ideaId: z.string().min(1).max(64) });

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  if (!hasDashboardAccess(user) || user.subscriptionStatus === "TRIAL") {
    return NextResponse.json({ error: "Disponible avec un forfait." }, { status: 403 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  const level = analysisLevelFor(user);
  if (!(await foundIsDue(idea.id, level))) return NextResponse.json({ ok: true, fresh: false });

  const lockKey = `found-run:${idea.id}`;
  const lock = await rateLimit(lockKey, 1, 300);
  if (!lock.ok) return NextResponse.json({ busy: true }, { status: 409 });
  // En cas d'erreurs à répétition : 2 essais par jour au maximum.
  const daily = await rateLimit(`found-day:${idea.id}`, 2, 24 * 3600);
  if (!daily.ok) {
    await clearLimit(lockKey);
    return NextResponse.json({ ok: true, fresh: false });
  }

  const reservation = await reserveAiTokens({
    userId: user.id,
    isTrial: false,
    source: "quest",
    monthlyLimit: tokenLimitFor(user),
    trialLimit: TRIAL_TOKEN_LIMIT,
    ideaId: idea.id,
  });
  if (!reservation.ok) {
    await clearLimit(lockKey);
    return NextResponse.json({ ok: true, fresh: false, limitReached: true });
  }

  try {
    const schema = JSON.parse(idea.schemaData) as SchemaResult;
    const done = await db.quest.findMany({ where: { ideaId: idea.id, status: "DONE" }, orderBy: { completedAt: "asc" }, select: { title: true } });
    const { result: items, tokens } = await countTokens(() =>
      generateFound({ schema, rawInput: idea.rawInput, doneTitles: done.map((d) => d.title), count: FOUND_COUNT[level] ?? 1 })
    );
    await reservation.commit(tokens);
    // Même sans trouvaille, la date est notée : pas de nouvel essai avant la prochaine fois.
    const list = items;
    for (const [i, it] of list.entries()) {
      const q = await db.quest.create({
        data: { ideaId: idea.id, track: "marketing", stageLabel: FOUND_STAGE, title: it.title, detail: it.detail, status: "FOUND", order: i },
        select: { id: true },
      });
      await writeActionData(q.id, it.data);
    }
    if (list.length === 0) {
      await db.quest.create({
        data: { ideaId: idea.id, track: "marketing", stageLabel: FOUND_STAGE, title: "Aucune occasion sûre cette fois", detail: "", status: "DISMISSED", order: 0 },
      });
    }
    return NextResponse.json({ ok: true, fresh: list.length > 0 });
  } catch (err) {
    console.error("[actions/found] Erreur :", err);
    await reservation.release();
    return NextResponse.json({ ok: false }, { status: 502 });
  } finally {
    await clearLimit(lockKey);
  }
}
