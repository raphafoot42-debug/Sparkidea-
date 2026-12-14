import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { stripe, livePaymentsBlocked, PAYMENTS_SOON_MESSAGE } from "@/lib/stripe";
import { db } from "@/lib/db";
import { restoreFullSchema } from "@/lib/redact";
import { CUSTOM_MAX_EUROS, CUSTOM_MIN_EUROS, summarizeCustomPlan } from "@/lib/custom-plan";

// Paiement de l'abonnement « Choisis ton prix ».
// Le navigateur n'envoie QUE le montant mensuel choisi et la périodicité :
// le serveur revalide le montant et recalcule lui-même le prix facturé, le
// niveau et les droits (lib/custom-plan.ts). Le prix Stripe est créé à la
// volée (price_data), aucun produit à configurer à l'avance dans Stripe.
const BodySchema = z.object({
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

  if (livePaymentsBlocked()) {
    return NextResponse.json({ error: PAYMENTS_SOON_MESSAGE }, { status: 503 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || req.headers.get("origin") || "";
  if (!baseUrl) {
    console.error("[stripe/checkout-custom] URL de base introuvable (NEXT_PUBLIC_BASE_URL absent et pas d'origin).");
    return NextResponse.json({ error: "Configuration du paiement incomplète, réessaie dans un instant." }, { status: 500 });
  }

  try {
    let stripeCustomerId = user.stripeCustomerId;
    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({ email: user.email });
      stripeCustomerId = customer.id;
      await db.user.update({ where: { id: user.id }, data: { stripeCustomerId } });
    }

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
              description: `Niveau ${summary.levelName} · ${summary.messagesPerMonth} messages IA par mois · ${summary.maxIdeas} projet(s)`,
            },
          },
        },
      ],
      success_url: `${baseUrl}/dashboard?payment=success`,
      cancel_url: `${baseUrl}/sur-mesure?payment=canceled`,
      metadata: {
        userId: user.id,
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

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("[stripe/checkout-custom] Erreur Stripe :", err);
    return NextResponse.json({ error: "Le paiement n'a pas pu démarrer, réessaie dans un instant." }, { status: 500 });
  }
}
