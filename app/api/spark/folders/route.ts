import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { hasDashboardAccess } from "@/lib/trial";
import { db } from "@/lib/db";
import { TIER_NAMES, tierLevelFor } from "@/lib/plan-rights";
import { createFolder, deleteFolder, renameFolder, SPARK_WORKSPACE_RIGHTS } from "@/lib/spark-workspace";

const BodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ideaId: z.string(), name: z.string().trim().min(1).max(40) }),
  z.object({ action: z.literal("rename"), ideaId: z.string(), id: z.string(), name: z.string().trim().min(1).max(40) }),
  z.object({ action: z.literal("delete"), ideaId: z.string(), id: z.string() }),
]);

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Ton abonnement est terminé : cette fonction est en pause." }, { status: 403 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nom de dossier invalide (40 caractères maximum)." }, { status: 400 });
  const body = parsed.data;
  const idea = await db.idea.findFirst({ where: { id: body.ideaId, userId: user.id }, select: { id: true } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  const level = tierLevelFor(user);
  const rights = SPARK_WORKSPACE_RIGHTS[level];
  const notReady = NextResponse.json({ error: "Les dossiers arrivent dans quelques minutes, réessaie plus tard." }, { status: 503 });

  if (body.action === "create") {
    const folder = await createFolder(idea.id, body.name, rights.maxFolders);
    if (folder === "limit") {
      return NextResponse.json(
        {
          error:
            level < 2
              ? `Ton forfait ${TIER_NAMES[level]} permet ${rights.maxFolders} dossiers. Passe au forfait supérieur pour en créer plus.`
              : `Tu as atteint ${rights.maxFolders} dossiers.`,
          limitReached: true,
        },
        { status: 403 }
      );
    }
    return folder ? NextResponse.json({ ok: true, folder }) : notReady;
  }
  if (body.action === "rename") {
    return (await renameFolder(idea.id, body.id, body.name)) ? NextResponse.json({ ok: true }) : notReady;
  }
  return (await deleteFolder(idea.id, body.id)) ? NextResponse.json({ ok: true }) : notReady;
}
