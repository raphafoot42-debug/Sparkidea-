import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureNextBatchForQuestTrack } from "@/lib/quests";
import { hasDashboardAccess } from "@/lib/trial";
import { touchActivity } from "@/lib/action-data";

const BodySchema = z.object({
  questId: z.string(),
});

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  // Confirmer une action peut déclencher la génération (payante) du lot
  // suivant : on exige donc un accès valide (forfait actif ou essai en cours),
  // comme le reste du dashboard.
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Un forfait actif est nécessaire." }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  // On vérifie que l'action appartient bien à une idée de l'utilisateur —
  // sinon n'importe qui pourrait confirmer l'action de quelqu'un d'autre en
  // devinant un id.
  const quest = await db.quest.findUnique({
    where: { id: parsed.data.questId },
    include: { idea: true },
  });
  if (!quest || quest.idea.userId !== user.id) {
    return NextResponse.json({ error: "Action introuvable." }, { status: 404 });
  }
  if (!(await isProjectOpen(quest.ideaId))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  if (quest.status === "DONE" || quest.status === "DISMISSED") {
    return NextResponse.json({ error: "Cette action est déjà confirmée." }, { status: 400 });
  }

  await db.quest.update({
    where: { id: quest.id },
    data: { status: "DONE", completedAt: new Date() },
  });
  await touchActivity(quest.ideaId);

  // Si c'était la dernière action PENDING de CETTE piste, on enchaîne direct
  // sur le lot suivant de CETTE piste seulement — l'autre piste (marketing
  // ou technique) n'est pas touchée, elles avancent indépendamment.
  try {
    await ensureNextBatchForQuestTrack(quest.id);
  } catch (err) {
    // Si la génération du prochain lot échoue, on ne fait pas échouer la
    // confirmation elle-même — l'utilisateur verra juste "pas d'action pour
    // l'instant" sur cette piste et pourra recharger la page pour réessayer.
    console.error("[api/quests/complete] Erreur génération du lot suivant :", err);
  }

  return NextResponse.json({ ok: true });
}
