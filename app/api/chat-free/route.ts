import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { answerChatMessage, type SchemaResult } from "@/lib/ai/schema-generator";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";
import { limitOrTest } from "@/lib/test-mode";

// Chat du résultat gratuit. Avant, la limite de messages n'existait que dans
// le navigateur : n'importe qui pouvait s'en servir comme d'une IA gratuite et
// illimitée. Maintenant : 12 messages par jour et par connexion, comptés côté
// serveur, et un schéma de taille raisonnable (pas de texte géant envoyé à l'IA).
const BodySchema = z.object({
  schema: z.object({
    projectTitle: z.string().max(80),
    overallScore: z.number(),
    criteria: z.record(z.string(), z.object({ score: z.number(), note: z.string().max(600) })),
    nodes: z
      .array(z.object({ id: z.string().max(40), type: z.string().max(10), label: z.string().max(160), comment: z.string().max(800), detail: z.string().max(3000) }).passthrough())
      .max(10),
  }).passthrough(),
  message: z.string().min(1).max(500),
  lang: z.enum(["fr", "en"]).optional(),
});

export async function POST(req: NextRequest) {
  const limit = await rateLimit(`chat-free:${clientIp(req)}`, limitOrTest(12), 24 * 3600);
  if (!limit.ok) {
    return tooMany("Tu as atteint la limite de messages gratuits. Crée ton compte pour continuer la conversation.", limit.retryAfterSeconds);
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success || JSON.stringify(parsed.data.schema).length > 40_000) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  try {
    const result = await answerChatMessage(parsed.data.schema as unknown as SchemaResult, parsed.data.message, [], undefined, null, { language: parsed.data.lang });
    return NextResponse.json(result);
  } catch (err) {
    console.error("Erreur chat gratuit :", err);
    return NextResponse.json({ error: "Spark n'a pas pu répondre." }, { status: 500 });
  }
}
