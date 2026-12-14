import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { stripe, livePaymentsBlocked, PAYMENTS_SOON_MESSAGE } from "@/lib/stripe";
import { PLAN_CATALOG, PLAN_PRICES } from "@/lib/plan-limits";
import { db } from "@/lib/db";
import { restoreFullSchema } from "@/lib/redact";

const BodySchema = z.object({
  plan: z.enum(["STARTER", "PRO", "STUDIO"]),
  // Facturation mensuelle (par défaut, comportement historique) ou annuelle
  // (un seul paiement par an, voir PLAN_PRICES dans lib/plan-limits.ts).
  interval: z.enum(["monthly", "yearly"]).default("monthly"),
  // Optionnel : un utilisateur qui s'inscrit directement (sans passer par
  // l'analyse gratuite de l'accueil) doit pouvoir payer quand même, sans
  // idée en attente — il en créera une depuis /dashboard/new après paiement.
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
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const { plan, pendingIdea, interval } = parsed.data;
  if (livePaymentsBlocked()) {
    return NextResponse.json({ error: PAYMENTS_SOON_MESSAGE }, { status: 503 });
  }

  // Prix créé à la volée (14/12), comme pour le sur-mesure : le montant vient
  // de PLAN_PRICES, la même source que la page Tarifs, donc le client paie
  // toujours exactement le prix affiché. Avant, le site utilisait des « Price
  // ID » fixes de Stripe (variables STRIPE_PRICE_*) : ils avaient été archivés
  // ou créés en paiement unique, et plus aucun forfait ne pouvait être acheté.
  const amountCents = Math.round((interval === "yearly" ? PLAN_PRICES[plan].yearly : PLAN_PRICES[plan].monthly) * 100);

  try {
    let stripeCustomerId = user.stripeCustomerId;
    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({ email: user.email });
      stripeCustomerId = customer.id;
      await db.user.update({
        where: { id: user.id },
        data: { stripeCustomerId },
      });
    }

  // On stocke l'idée en attente à part (pas dans les metadata Stripe, trop
  // limitées en taille), et on ne transmet à Stripe qu'un token court pour
  // la retrouver depuis le webhook après paiement confirmé.
  // Si l'utilisateur n'a pas d'idée en attente (inscription directe, sans
  // passer par l'analyse gratuite), on paie quand même — pas de token, le
  // webhook ne créera simplement aucune idée, et l'utilisateur en créera une
  // depuis /dashboard/new juste après.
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

    // Filet de sécurité : si NEXT_PUBLIC_BASE_URL n'est pas configuré (ou
    // mal configuré) dans Vercel, on retombe sur l'en-tête "origin" de la
    // requête plutôt que d'envoyer une URL invalide à Stripe (ce qui
    // faisait planter le paiement avec "Not a valid URL").
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || req.headers.get("origin") || "";
    if (!baseUrl) {
      console.error("[stripe/checkout] Impossible de déterminer l'URL de base (NEXT_PUBLIC_BASE_URL absent et pas d'origin).");
      return NextResponse.json(
        { error: "Configuration du paiement incomplète, réessaie dans un instant." },
        { status: 500 }
      );
    }

    const clickId = req.cookies.get("affitor_click_id")?.value || "";
    const programId = process.env.AFFITOR_PROGRAM_ID || "MON_PROGRAM_ID_AFFITOR";

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: stripeCustomerId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: amountCents,
            recurring: { interval: interval === "yearly" ? "year" : "month" },
            product_data: {
              name: `Spark Idea — Forfait ${PLAN_CATALOG[plan].name} (${interval === "yearly" ? "annuel" : "mensuel"})`,
            },
          },
        },
      ],
      success_url: `${baseUrl}/dashboard?payment=success`,
      cancel_url: `${baseUrl}/pricing?payment=canceled`,
      metadata: {
        userId: user.id,
        plan,
        interval,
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
    console.error("[stripe/checkout] Erreur Stripe :", err);
    return NextResponse.json(
      { error: "Le paiement n'a pas pu démarrer, réessaie dans un instant." },
      { status: 500 }
    );
  }
}
