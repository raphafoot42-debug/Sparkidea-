import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { stripe, ensureStripeCustomer, livePaymentsBlocked, PAYMENTS_SOON_MESSAGE, existingSubscriptionBlocksCheckout } from "@/lib/stripe";
import { PLAN_CATALOG, PLAN_PRICES } from "@/lib/plan-limits";
import { db } from "@/lib/db";
import { restoreFullSchema } from "@/lib/redact";

const BodySchema = z.object({
  plan: z.enum(["STARTER", "PRO", "STUDIO"]),
  // Facturation mensuelle (par défaut, comportement historique) ou annuelle
  // (un seul paiement par an, voir PLAN_PRICES dans lib/plan-limits.ts).
  interval: z.enum(["monthly", "yearly"]).default("monthly"),
  // Case « J'accepte les CGV… » cochée (renonciation au droit de rétractation).
  acceptTerms: z.boolean().optional(),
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
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const { plan, pendingIdea, interval } = parsed.data;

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

  // Prix créé à la volée (14/12), comme pour le sur-mesure : le montant vient
  // de PLAN_PRICES, la même source que la page Tarifs, donc le client paie
  // toujours exactement le prix affiché. Avant, le site utilisait des « Price
  // ID » fixes de Stripe (variables STRIPE_PRICE_*) : ils avaient été archivés
  // ou créés en paiement unique, et plus aucun forfait ne pouvait être acheté.
  const amountCents = Math.round((interval === "yearly" ? PLAN_PRICES[plan].yearly : PLAN_PRICES[plan].monthly) * 100);

  try {
    const stripeCustomerId = await ensureStripeCustomer(user);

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
      // Intégré (26/12, décidé avec Raphaël) : le client reste visuellement
      // sur Spark Idea du début à la fin, Stripe ne fait que le paiement en
      // coulisses — voir app/checkout/page.tsx, qui affiche ce formulaire
      // avec @stripe/react-stripe-js. Plus de redirection vers
      // checkout.stripe.com.
      ui_mode: "embedded",
      // Carte uniquement : paiement confirmé tout de suite, jamais de
      // prélèvement différé qui laisserait le compte inactif.
      payment_method_types: ["card"],
      // Champ "Code promo" natif de Stripe (26/12) : seulement à l'année,
      // là où vit le code de bienvenue -10% (voir lib/promo.ts).
      allow_promotion_codes: interval === "yearly",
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
      // Pas de cancel_url en mode intégré : un seul retour, une fois le
      // paiement traité (succès ou échec géré dans le formulaire lui-même).
      return_url: `${baseUrl}/dashboard?payment=success`,
      metadata: {
        userId: user.id,
        // Preuve de l'accord exprès (CGV + renonciation à la rétractation).
        termsAcceptedAt: new Date().toISOString(),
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

    return NextResponse.json({ clientSecret: session.client_secret });
  } catch (err) {
    console.error("[stripe/checkout] Erreur Stripe :", err);
    return NextResponse.json(
      { error: "Le paiement n'a pas pu démarrer, réessaie dans un instant." },
      { status: 500 }
    );
  }
}
