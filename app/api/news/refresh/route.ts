import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { selectNewsForProject } from "@/lib/news";
import { NEWS_RIGHTS, tierLevelFor } from "@/lib/plan-rights";
import type { NewsFeed } from "@/lib/news-types";

// « Actus & règles » : sélectionne, dans le flux officiel, les actualités qui
// concernent ce projet. Plus le forfait est élevé, plus l'actualisation est
// fréquente (lib/plan-rights.ts). Le résultat est rangé dans le schéma du
// projet, comme la concurrence.
export const maxDuration = 60;

const BodySchema = z.object({ ideaId: z.string().min(1) });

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

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });

  let schema: Record<string, unknown>;
  try {
    schema = JSON.parse(idea.schemaData) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }

  const rights = NEWS_RIGHTS[tierLevelFor(user)];
  const previous = (schema.news as NewsFeed | undefined) ?? null;
  if (previous) {
    const next = new Date(new Date(previous.fetchedAt).getTime() + rights.refreshEveryHours * 3600 * 1000);
    if (next.getTime() > Date.now()) {
      return NextResponse.json(
        { error: `Prochaine actualisation possible le ${next.toLocaleDateString("fr-FR")} à ${next.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`, nextRefreshAt: next.toISOString() },
        { status: 429 }
      );
    }
  }

  const projectText = `${typeof schema.projectTitle === "string" ? schema.projectTitle : idea.title}\n${idea.rawInput}`;
  const news = await selectNewsForProject(projectText, { count: rights.items, explain: rights.explain });
  if (!news) {
    return NextResponse.json({ error: "Les actualités officielles sont indisponibles pour le moment, réessaie plus tard." }, { status: 503 });
  }

  await db.idea.update({ where: { id: idea.id }, data: { schemaData: JSON.stringify({ ...schema, news }) } });
  return NextResponse.json({ news });
}
