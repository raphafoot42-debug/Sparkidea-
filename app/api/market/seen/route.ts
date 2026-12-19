import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { MarketScan } from "@/lib/market-types";
import type { NewsFeed } from "@/lib/news-types";

// « OK, vu » sur l'alerte « Du nouveau pour ton projet » du tableau de bord :
// l'alerte disparaît (nouveaux concurrents ET nouvelles actus). Les
// entreprises restent marquées « Nouveau » dans l'espace Concurrence.
const BodySchema = z.object({ ideaId: z.string().min(1) });

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) {
    return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  }
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  try {
    const schema = JSON.parse(idea.schemaData) as Record<string, unknown>;
    const market = schema.market as MarketScan | undefined;
    const news = schema.news as NewsFeed | undefined;
    if (market || news) {
      await db.idea.update({
        where: { id: idea.id },
        data: {
          schemaData: JSON.stringify({
            ...schema,
            ...(market ? { market: { ...market, newSeen: true } } : {}),
            ...(news ? { news: { ...news, newSeen: true } } : {}),
          }),
        },
      });
    }
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
