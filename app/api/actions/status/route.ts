import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { hasDashboardAccess } from "@/lib/trial";
import { rateLimit } from "@/lib/rate-limit";
import { ensureNextBatchForQuestTrack } from "@/lib/quests";
import { touchActivity } from "@/lib/action-data";

// Changer l'état d'une action depuis la page Actions :
//  - "PENDING"   : remettre à faire une action cochée par erreur, ou
//                  garder une trouvaille de Spark (« Je m'en occupe »)
//  - "DISMISSED" : « Pas pour moi » ou « Pas intéressé »
// (cocher une action passe toujours par /api/quests/complete.)
const BodySchema = z.object({
  questId: z.string().min(1).max(64),
  status: z.enum(["PENDING", "DISMISSED"]),
});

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
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const quest = await db.quest.findUnique({ where: { id: parsed.data.questId }, include: { idea: { select: { userId: true } } } });
  if (!quest || quest.idea.userId !== user.id) {
    return NextResponse.json({ error: "Action introuvable." }, { status: 404 });
  }
  if (!(await isProjectOpen(quest.ideaId))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  // Chaque refus peut faire générer une nouvelle action : on limite.
  const limit = await rateLimit(`action-status:${user.id}`, 40, 24 * 3600);
  if (!limit.ok) return NextResponse.json({ error: "Trop de changements aujourd'hui. Réessaie demain." }, { status: 429 });

  const { status } = parsed.data;
  if (status === "PENDING") {
    if (quest.status !== "DONE" && quest.status !== "FOUND") return NextResponse.json({ ok: true });
    await db.quest.update({ where: { id: quest.id }, data: { status: "PENDING", completedAt: null } });
  } else {
    if (quest.status === "DONE" || quest.status === "DISMISSED") return NextResponse.json({ ok: true });
    await db.quest.update({ where: { id: quest.id }, data: { status: "DISMISSED" } });
    if (quest.status === "PENDING") {
      try {
        await ensureNextBatchForQuestTrack(quest.id);
      } catch (err) {
        console.error("[actions/status] Erreur nouvelle action :", err);
      }
    }
  }
  await touchActivity(quest.ideaId);
  return NextResponse.json({ ok: true });
}
