import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rateLimit, tooMany } from "@/lib/rate-limit";

// Avis client (étoiles + commentaire), envoyé depuis le tableau de bord
// (components/FeedbackWidget.tsx) et lu par Raphaël dans /admin.
// Réservé aux comptes connectés, 5 avis par jour maximum par compte.

const BodySchema = z.object({
  rating: z.number().int().min(1).max(5),
  message: z.string().max(2000).optional(),
  page: z.string().max(120).optional(),
});

const PLAN_NAME: Record<string, string> = { STARTER: "Starter", PRO: "Pro", STUDIO: "Élite" };

function planLabel(user: { subscriptionStatus: string; plan: string | null; customMonthlyAmount: number | null }): string {
  if (user.subscriptionStatus === "TRIAL") return "Essai gratuit";
  if (user.subscriptionStatus !== "ACTIVE") return "Sans forfait";
  if (user.customMonthlyAmount && user.customMonthlyAmount > 0) return `Sur mesure ${Math.round(user.customMonthlyAmount / 100)} €`;
  return user.plan ? PLAN_NAME[user.plan] ?? user.plan : "Abonné";
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Connecte-toi pour donner ton avis." }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choisis une note de 1 à 5 étoiles." }, { status: 400 });
  }

  const limit = await rateLimit(`feedback:${user.id}`, 5, 24 * 60 * 60);
  if (!limit.ok) {
    return tooMany("Tu as déjà envoyé plusieurs avis aujourd'hui. Merci, on les lit tous !", limit.retryAfterSeconds);
  }

  try {
    await db.feedback.create({
      data: {
        userId: user.id,
        email: user.email,
        rating: parsed.data.rating,
        message: (parsed.data.message ?? "").trim(),
        page: parsed.data.page ?? null,
        plan: planLabel(user),
      },
    });
  } catch (err) {
    console.error("[feedback] Enregistrement impossible (table Feedback créée dans Supabase ?) :", err);
    return NextResponse.json({ error: "L'envoi n'a pas marché. Réessaie dans un moment." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
