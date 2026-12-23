import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { hasDashboardAccess } from "@/lib/trial";
import { rateLimit } from "@/lib/rate-limit";
import { progressBrief } from "@/lib/analysis-store";
import { generateMapQuestion } from "@/lib/ai/map-ai";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Carte du projet : Spark pose une question à choix (QCM).
// Haiku, environ 0,005 € la question, payée par Spark. Au plus 3 par jour et
// par projet (la page en demande une par visite au maximum).
export const maxDuration = 60;

const BodySchema = z.object({
  ideaId: z.string().min(1).max(64),
  asked: z.array(z.string().max(220)).max(10).optional(),
});

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  // Essai : la carte ne pose pas de question générée par l'IA.
  if (!hasDashboardAccess(user) || user.subscriptionStatus === "TRIAL") return NextResponse.json({ question: null });
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) return NextResponse.json({ question: null });

  const daily = await rateLimit(`carte-q:${idea.id}`, 3, 24 * 3600);
  if (!daily.ok) return NextResponse.json({ question: null });

  try {
    const { q } = await generateMapQuestion({
      schema: JSON.parse(idea.schemaData) as SchemaResult,
      rawInput: idea.rawInput ?? "",
      progress: await progressBrief(idea.id),
      asked: parsed.data.asked ?? [],
      language: user.language,
    });
    return NextResponse.json({ question: q });
  } catch (err) {
    console.error("[carte/question]", err);
    return NextResponse.json({ question: null });
  }
}
