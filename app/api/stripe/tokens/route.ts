import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { stripe, ensureStripeCustomer, livePaymentsBlocked, PAYMENTS_SOON_MESSAGE } from "@/lib/stripe";
import { PACKS_MONTHLY_CAP_CENTS, packById } from "@/lib/token-pack-catalog";
import { packsSpentThisMonthCents, tokenPacksReady } from "@/lib/token-packs";
import { rateLimit, tooMany } from "@/lib/rate-limit";

// ---------------------------------------------------------------------------
// TOKENS EN PLUS (26/12) — ouvre la page de paiement sécurisée de Stripe pour
// un des trois packs. Les tokens ne sont ajoutés qu'une fois le paiement
// confirmé par Stripe (webhook, ou retour sur Paramètres), jamais au clic.
// Réservé aux abonnés actifs ; 60 € au maximum par mois, vérifié ici.
// ---------------------------------------------------------------------------

const BodySchema = z.object({
  pack: z.enum(["s", "m", "l"]),
  // Case « J'accepte les CGV… » cochée (renonciation au droit de rétractation).
  acceptTerms: z.boolean().optional(),
  // Projet d'où viennent les Paramètres, pour y revenir après le paiement.
  idea: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
});

export async function POST(req: NextRequest) {
  if (livePaymentsBlocked()) {
    return NextResponse.json({ error: PAYMENTS_SOON_MESSAGE, paymentsSoon: true }, { status: 503 });
  }
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  const limit = await rateLimit(`tokens-checkout:${user.id}`, 10, 900);
  if (!limit.ok) return tooMany("Trop d'essais. Réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (user.subscriptionStatus !== "ACTIVE") {
    return NextResponse.json({ error: "Les tokens en plus sont réservés aux abonnés." }, { status: 403 });
  }
  if (parsed.data.acceptTerms !== true) {
    return NextResponse.json(
      { error: "Coche la case d'acceptation des conditions générales de vente avant de payer.", needsTerms: true },
      { status: 400 }
    );
  }
  // Sans la table (SQL du 26/12 pas encore lancé), on refuse AVANT tout
  // paiement : personne ne paie sans recevoir ses tokens.
  if (!(await tokenPacksReady())) {
    return NextResponse.json({ error: "Cette fonction arrive bientôt." }, { status: 503 });
  }

  const pack = packById(parsed.data.pack);
  const spent = await packsSpentThisMonthCents(user.id);
  if (spent + pack.cents > PACKS_MONTHLY_CAP_CENTS) {
    return NextResponse.json({ error: "Tu as atteint la limite de 60 € ce mois-ci.", capped: true }, { status: 409 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || req.headers.get("origin") || "";
  if (!baseUrl) {
    return NextResponse.json({ error: "Configuration du paiement incomplète, réessaie dans un instant." }, { status: 500 });
  }
  const ideaQ = parsed.data.idea ? `&idea=${encodeURIComponent(parsed.data.idea)}` : "";
  const month = new Date().toLocaleDateString("fr-FR", { month: "long" });

  try {
    const customer = await ensureStripeCustomer(user);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      // Carte uniquement : paiement confirmé tout de suite.
      payment_method_types: ["card"],
      customer,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: pack.cents,
            product_data: {
              name: `Spark Idea — ${pack.tokens.toLocaleString("fr-FR")} tokens en plus (${month})`,
            },
          },
        },
      ],
      success_url: `${baseUrl}/dashboard/settings?section=usage&tokens=ok&session_id={CHECKOUT_SESSION_ID}${ideaQ}`,
      cancel_url: `${baseUrl}/dashboard/settings?section=usage${ideaQ}`,
      metadata: {
        kind: "tokens",
        userId: user.id,
        pack: pack.id,
        // Preuve de l'accord exprès (CGV + renonciation à la rétractation).
        termsAcceptedAt: new Date().toISOString(),
      },
      payment_intent_data: { metadata: { kind: "tokens", userId: user.id, pack: pack.id } },
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("[stripe/tokens] Erreur Stripe :", err);
    return NextResponse.json({ error: "Le paiement n'a pas pu démarrer, réessaie dans un instant." }, { status: 500 });
  }
}
