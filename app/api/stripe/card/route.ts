import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { stripe } from "@/lib/stripe";
import { rateLimit, tooMany } from "@/lib/rate-limit";

// Paramètres → Abonnement → Moyen de paiement (26/12) : ouvre la page
// sécurisée de Stripe pour enregistrer une nouvelle carte (aucun paiement).
// La carte devient celle de l'abonnement une fois enregistrée (lib/billing.ts).

const BodySchema = z.object({
  idea: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
});

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const limit = await rateLimit(`card-change:${user.id}`, 6, 900);
  if (!limit.ok) return tooMany("Trop d'essais. Réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  if (!user.stripeCustomerId || !user.stripeSubscriptionId) {
    return NextResponse.json({ error: "Aucun abonnement à mettre à jour." }, { status: 400 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || req.headers.get("origin") || "";
  if (!baseUrl) {
    return NextResponse.json({ error: "Configuration du paiement incomplète, réessaie dans un instant." }, { status: 500 });
  }
  const ideaQ = parsed.data.idea ? `&idea=${encodeURIComponent(parsed.data.idea)}` : "";

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "setup",
      payment_method_types: ["card"],
      customer: user.stripeCustomerId,
      success_url: `${baseUrl}/dashboard/settings?section=plan&card=ok&session_id={CHECKOUT_SESSION_ID}${ideaQ}`,
      cancel_url: `${baseUrl}/dashboard/settings?section=plan${ideaQ}`,
      metadata: { kind: "card", userId: user.id },
      setup_intent_data: { metadata: { kind: "card", userId: user.id } },
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("[stripe/card] Erreur Stripe :", err);
    return NextResponse.json({ error: "La page de Stripe n'a pas pu s'ouvrir, réessaie dans un instant." }, { status: 500 });
  }
}
