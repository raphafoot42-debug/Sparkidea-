import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

// Génère un token de partage stable pour l'idée active de l'utilisateur —
// idempotent : si un token existe déjà, on le renvoie tel quel plutôt que
// d'en recréer un (sinon un ancien lien déjà partagé casserait).
export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch { 
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  // Le projet affiché à l'écran si on le précise, sinon le plus récent.
  const body = (await req.json().catch(() => ({}))) as { ideaId?: unknown };
  const ideaId = typeof body.ideaId === "string" && body.ideaId ? body.ideaId : null;
  const idea = await db.idea.findFirst({
    where: { userId: user.id, ...(ideaId ? { id: ideaId } : {}) },
    orderBy: { createdAt: "desc" },
  });
  if (!idea) {
    return NextResponse.json({ error: "Aucun projet à partager." }, { status: 404 });
  }
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  if (idea.shareToken) {
    return NextResponse.json({ shareToken: idea.shareToken });
  }

  const shareToken = crypto.randomUUID();
  await db.idea.update({ where: { id: idea.id }, data: { shareToken } });

  return NextResponse.json({ shareToken });
}
