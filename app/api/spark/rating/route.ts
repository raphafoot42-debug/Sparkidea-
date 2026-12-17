import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { saveRating } from "@/lib/spark-workspace";

// Pouce levé / baissé sous une réponse de Spark : aide à repérer les
// réponses qui déçoivent. Gratuit, ne compte pas dans les messages.
const BodySchema = z.object({
  conversationId: z.string().nullable(),
  useful: z.boolean(),
  excerpt: z.string().max(2000),
});

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  let conversationId = parsed.data.conversationId;
  if (conversationId) {
    const own = await db.conversation.findFirst({ where: { id: conversationId, idea: { userId: user.id } }, select: { id: true } });
    if (!own) conversationId = null;
  }
  const ok = await saveRating(user.id, conversationId, parsed.data.useful, parsed.data.excerpt);
  return NextResponse.json({ ok });
}
