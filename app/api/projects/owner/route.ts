import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { setOwnerName } from "@/lib/project-owner";

// Paramètres → projet → « Propriétaire » : le petit nom affiché sur la
// carte du projet dans l'Historique (ex. « Max »). Vide = rien d'affiché.
const Body = z.object({
  ideaId: z.string().min(1).max(64),
  name: z
    .string()
    .trim()
    .max(20, "20 caractères maximum.")
    .regex(/^[\p{L}\p{N} .'-]*$/u, "Lettres, chiffres, espaces et tirets uniquement."),
});

export async function POST(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Requête invalide." }, { status: 400 });
  }
  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id }, select: { id: true } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  if (!(await setOwnerName(idea.id, parsed.data.name))) {
    return NextResponse.json({ error: "Fonction pas encore disponible." }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
