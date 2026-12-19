import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { hasDashboardAccess } from "@/lib/trial";
import { patchAnalysis } from "@/lib/analysis-store";

// « À vérifier avant d'investir » : le client note où en est chaque test
// (à tester, validé, faux). Aucun appel IA.
const BodySchema = z.object({
  ideaId: z.string().min(1).max(64),
  generatedAt: z.string().min(1).max(40),
  index: z.number().int().min(0).max(19),
  status: z.union([z.literal(0), z.literal(1), z.literal(2)]),
});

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
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id }, select: { id: true } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  const { index, status, generatedAt } = parsed.data;
  const next = await patchAnalysis(idea.id, generatedAt, (a) => ({
    ...a,
    tests: a.tests.map((t, i) => (i === index ? { ...t, status } : t)),
  }));
  if (!next) return NextResponse.json({ error: "Ton analyse vient d'être mise à jour. Recharge la page." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
