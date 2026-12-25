import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { stripe, ensureStripeCustomer, livePaymentsBlocked, PAYMENTS_SOON_MESSAGE, existingSubscriptionBlocksCheckout } from "@/lib/stripe";
import { db } from "@/lib/db";
import { restoreFullSchema } from "@/lib/redact";
import { CUSTOM_MAX_EUROS, CUSTOM_MIN_EUROS, summarizeCustomPlan } from "@/lib/custom-plan";

// Paiement de l'abonnement « Choisis ton prix ».
// Le navigateur n'envoie QUE le montant mensuel choisi et la périodicité :
// le serveur revalide le montant et recalcule lui-même le prix facturé, le
// niveau et les droits (lib/custom-plan.ts). Le prix Stripe est créé à la
// volée (price_data), aucun produit à configurer à l'avance dans Stripe.
const BodySchema = z.object({
  // Case « J'accepte les CGV… » cochée (renonciation au droit de rétractation).
  acceptTerms: z.boolean().optional(),
  amount: z.number().int().min(CUSTOM_MIN_EUROS).max(CUSTOM_MAX_EUROS),
  interval: z.enum(["monthly", "yearly"]).default("monthly"),
  pendingIdea: z
    .object({
      rawInput: z.string(),
      schemaData: z.unknown(),
      sealed: z.string().nullable().optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  // Avant même la connexion : un visiteur ne doit pas être envoyé à
  // l'inscription pour un paiement qui ne peut pas encore aboutir.
  if (livePaymentsBlocked()) {
    return NextResponse.json({ error: PAYMENTS_SOON_MESSAGE, paymentsSoon: true }, { status: 503 });
  }
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Choisis un montant entier entre ${CUSTOM_MIN_EUROS} et ${CUSTOM_MAX_EUROS} € par mois.` },
      { status: 400 }
    );
  }

  const { amount, interval, pendingIdea } = parsed.data;
  const summary = summarizeCustomPlan(amount, interval);


  if (parsed.data.acceptTerms !== true) {
    return NextResponse.json(
      { error: "Coche la case d'acceptation des conditions générales de vente avant de payer.", needsTerms: true },
      { status: 400 }
    );
  }
  const blockedMessage = await existingSubscriptionBlocksCheckout(user);
  if (blockedMessage) {
    return NextResponse.json({ error: blockedMessage }, { status: 409 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || req.headers.get("origin") || "";
  if (!baseUrl) {
    console.error("[stripe/checkout-custom] URL de base introuvable (NEXT_PUBLIC_BASE_URL absent et pas d'origin).");
    return NextResponse.json({ error: "Configuration du paiement incomplète, réessaie dans un instant." }, { status: 500 });
  }

  try {
    const stripeCustomerId = await ensureStripeCustomer(user);

    let token: string | undefined;
    if (pendingIdea) {
      token = crypto.randomUUID();
      await db.pendingCheckout.create({
        data: {
          token,
          userId: user.id,
          rawInput: pendingIdea.rawInput,
          schemaData: JSON.stringify(restoreFullSchema(pendingIdea.schemaData, pendingIdea.sealed)),
        },
      });
    }

    const clickId = req.cookies.get("affitor_click_id")?.value || "";
    const programId = process.env.AFFITOR_PROGRAM_ID || "MON_PROGRAM_ID_AFFITOR";
    const periodLabel = interval === "yearly" ? "annuel (3 mois offerts)" : "mensuel";

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      // Intégré (26/12) : même principe que app/api/stripe/checkout, le
      // client reste sur Spark Idea (app/checkout/page.tsx), jamais redirigé
      // vers checkout.stripe.com.
      ui_mode: "embedded",
      // Carte uniquement : paiement confirmé tout de suite, jamais de
      // prélèvement différé qui laisserait le compte inactif.
      payment_method_types: ["card"],
      // Champ "Code promo" natif de Stripe (26/12) : seulement à l'année.
      allow_promotion_codes: interval === "yearly",
      customer: stripeCustomerId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: summary.chargeCents,
            recurring: { interval: interval === "yearly" ? "year" : "month" },
            product_data: {
              name: `Spark Idea — Sur mesure ${summary.tierName} · ${amount} €/mois (${periodLabel})`,
              description: `Niveau ${summary.levelName} · ${summary.tokensPerMonth.toLocaleString("fr-FR")} tokens avec Spark par mois · ${summary.maxIdeas} projet(s)`,
            },
          },
        },
      ],
      return_url: `${baseUrl}/dashboard?payment=success`,
      metadata: {
        userId: user.id,
        // Preuve de l'accord exprès (CGV + renonciation à la rétractation).
        termsAcceptedAt: new Date().toISOString(),
        plan: summary.level,
        interval,
        customMonthlyAmount: String(amount * 100),
        ...(token ? { pendingCheckoutToken: token } : {}),
        affitor_click_id: clickId,
        affitor_customer_key: user.id,
        program_id: programId,
      },
      subscription_data: {
        metadata: {
          affitor_click_id: clickId,
          affitor_customer_key: user.id,
          program_id: programId,
        },
      },
    });

    return NextResponse.json({ clientSecret: session.client_secret });
  } catch (err) {
    console.error("[stripe/checkout-custom] Erreur Stripe :", err);
    return NextResponse.json({ error: "Le paiement n'a pas pu démarrer, réessaie dans un instant." }, { status: 500 });
  }
}
