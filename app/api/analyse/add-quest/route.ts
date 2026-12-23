import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { hasDashboardAccess } from "@/lib/trial";
import { rateLimit } from "@/lib/rate-limit";

// « Ajouter aux actions » depuis la page Analyse : la priorité, un test ou un
// conseil devient une action à faire. Aucun appel IA.
const BodySchema = z.object({
  ideaId: z.string().min(1).max(64),
  title: z.string().trim().min(3).max(200),
  detail: z.string().trim().max(800).optional(),
  track: z.enum(["marketing", "technique"]),
});

const MAX_PENDING = 40;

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

  const limit = await rateLimit(`analyse-quest:${user.id}`, 30, 24 * 3600);
  if (!limit.ok) return NextResponse.json({ error: "Tu as ajouté beaucoup d'actions aujourd'hui. Réessaie demain." }, { status: 429 });

  const { title, track } = parsed.data;
  const already = await db.quest.findFirst({ where: { ideaId: idea.id, status: "PENDING", title } , select: { id: true } });
  if (already) return NextResponse.json({ ok: true });

  const pending = await db.quest.count({ where: { ideaId: idea.id, status: "PENDING" } });
  if (pending >= MAX_PENDING) {
    return NextResponse.json({ error: "Tu as déjà beaucoup d'actions en cours. Termine-en quelques-unes d'abord." }, { status: 409 });
  }

  const last = await db.quest.findFirst({ where: { ideaId: idea.id, track, stageLabel: { not: "Trouvé par Spark" } }, orderBy: { createdAt: "desc" }, select: { stageLabel: true } });
  const maxOrder = await db.quest.aggregate({ where: { ideaId: idea.id, track }, _max: { order: true } });
  await db.quest.create({
    data: {
      ideaId: idea.id,
      track,
      stageLabel: last?.stageLabel ?? "Depuis ton analyse",
      title,
      detail: parsed.data.detail || "Ajoutée depuis ton analyse.",
      order: (maxOrder._max.order ?? 0) + 1,
    },
  });
  return NextResponse.json({ ok: true });
}
