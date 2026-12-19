import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { requireUser } from "@/lib/auth";
import { hasDashboardAccess } from "@/lib/trial";
import { db } from "@/lib/db";
import { tierLevelFor } from "@/lib/plan-rights";
import { loadWorkspace, SPARK_WORKSPACE_RIGHTS } from "@/lib/spark-workspace";

// Liste des conversations et dossiers d'un projet pour Spark en pleine page.
export async function GET(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Ton abonnement est terminé : cette fonction est en pause." }, { status: 403 });
  }
  const ideaId = req.nextUrl.searchParams.get("ideaId");
  if (!ideaId) return NextResponse.json({ error: "ideaId manquant." }, { status: 400 });
  const idea = await db.idea.findFirst({ where: { id: ideaId, userId: user.id }, select: { id: true } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  const rights = SPARK_WORKSPACE_RIGHTS[tierLevelFor(user)];
  const data = await loadWorkspace(idea.id, rights);
  return NextResponse.json(data);
}
