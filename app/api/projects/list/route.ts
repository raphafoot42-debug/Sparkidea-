import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getLockedIds, getOpenedIds } from "@/lib/project-lock";

// Liste des projets pour le menu (23/12) : seulement les noms. Un projet
// protégé par un code PIN pas encore tapé sur cet appareil est marqué
// "hidden" : le menu l'ouvre en passant par la demande du code.
export const dynamic = "force-dynamic";

export async function GET() {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const ideas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, schemaData: true },
  });
  const locked = await getLockedIds(ideas.map((i) => i.id));
  const opened = await getOpenedIds(locked);
  const projects = ideas.map((i) => {
    let title = i.title;
    try {
      title = (JSON.parse(i.schemaData) as { projectTitle?: string }).projectTitle || i.title;
    } catch {
      // titre enregistré
    }
    return { id: i.id, title, hidden: locked.has(i.id) && !opened.has(i.id) };
  });
  return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store" } });
}
