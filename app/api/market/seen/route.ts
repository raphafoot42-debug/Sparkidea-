import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { MarketScan } from "@/lib/market-types";

// « OK, vu » sur l'alerte nouveaux concurrents du tableau de bord : l'alerte
// disparaît, les entreprises restent marquées « Nouveau » dans l'espace
// Concurrence jusqu'à la prochaine veille.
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
  try {
    const schema = JSON.parse(idea.schemaData) as Record<string, unknown>;
    const market = schema.market as MarketScan | undefined;
    if (market) {
      await db.idea.update({
        where: { id: idea.id },
        data: { schemaData: JSON.stringify({ ...schema, market: { ...market, newSeen: true } }) },
      });
    }
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
