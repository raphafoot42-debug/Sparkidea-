import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { stripe, replacePreviousSubscription } from "@/lib/stripe";
import { maxIdeasFor } from "@/lib/entitlements";
import { db } from "@/lib/db";
import { PLAN_CATALOG, PLAN_PRICES, toPlanKey } from "@/lib/plan-limits";
import { cancelTokenPackByPaymentIntent, fulfillTokenSession } from "@/lib/token-packs";
import { applyCardFromSession } from "@/lib/billing";
import { buildPaymentConfirmationEmail } from "@/lib/email/payment-confirmation";
import { sendEmail } from "@/lib/email/send";

// C'est ICI, et seulement ici, que les données deviennent permanentes —
// comme décidé : jamais au clic "payer" côté client (falsifiable), toujours
// via la confirmation signée de Stripe.
export async function POST(req: NextRequest) {
  const body = await req.text(); 
  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "Signature manquante." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (err) {
    console.error("Signature webhook invalide :", err);
    return NextResponse.json({ error: "Signature invalide." }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;

      // Tokens en plus (26/12) : un paiement unique, pas un abonnement. Crédité
      // une seule fois par session (lib/token-packs.ts), seulement si payé.
      if (session.metadata?.kind === "tokens") {
        await fulfillTokenSession(session);
        break;
      }
      // Nouvelle carte (26/12) : page de Stripe en mode « setup », aucun paiement.
      if (session.mode === "setup") {
        await applyCardFromSession(session).catch((err) => {
          console.error("[stripe/webhook] Nouvelle carte non appliquée :", err);
        });
        break;
      }

      const { userId, plan, pendingCheckoutToken, interval, customMonthlyAmount } = session.metadata ?? {};

      if (!userId || !plan) break;
      // Paiement pas encore encaissé (moyen de paiement différé) : on
      // n'active rien ; invoice.paid prendra le relais une fois payé.
      if (session.payment_status === "unpaid") break;

      // FIX CRITIQUE : ne validait que "PRO" ou repli "STARTER" — tout client
      // qui venait de payer 74€ pour Élite était silencieusement enregistré
      // comme "STARTER" en base, donc plafonné à 30 messages/1 idée au lieu
      // de ce qu'il venait de payer. Utilise maintenant toPlanKey, la même
      // validation que partout ailleurs dans l'app.
      const validPlan = toPlanKey(plan);

      const subscriptionId =
        typeof session.subscription === "string" ? session.subscription : null;

      // Sur mesure : montant mensuel en centimes (métadonnée posée par
      // /api/stripe/checkout-custom). Forfait fixe : null.
      const customCents = customMonthlyAmount ? Number.parseInt(customMonthlyAmount, 10) : NaN;

      // Changement de forfait : l'ancien abonnement est arrêté tout de suite,
      // le client ne paie jamais deux abonnements en même temps.
      const before = await db.user.findUnique({
        where: { id: userId },
        select: { stripeSubscriptionId: true },
      });
      await replacePreviousSubscription(before?.stripeSubscriptionId ?? null, subscriptionId);

      const updatedUser = await db.user.update({
        where: { id: userId },
        data: {
          plan: validPlan,
          subscriptionStatus: "ACTIVE",
          stripeSubscriptionId: subscriptionId,
          billingInterval: interval === "yearly" ? "yearly" : "monthly",
          customMonthlyAmount: Number.isFinite(customCents) && customCents > 0 ? customCents : null,
        },
      });

      // Confirmation par e-mail (26/12) : le client sait tout de suite que
      // son paiement est passé et son abonnement actif, sans avoir à se
      // demander si ça a marché. N'empêche jamais l'activation si l'envoi
      // échoue (déjà actif en base à ce stade).
      {
        const billedInterval = interval === "yearly" ? "yearly" : "monthly";
        const amountEuros = Number.isFinite(customCents) && customCents > 0
          ? customCents / 100
          : PLAN_PRICES[validPlan][billedInterval];
        const { subject, html } = buildPaymentConfirmationEmail({
          email: updatedUser.email,
          planName: PLAN_CATALOG[validPlan].name,
          interval: billedInterval,
          amountEuros,
        });
        sendEmail({ to: updatedUser.email, subject, html }).catch((err) => {
          console.error("[stripe/webhook] Email de confirmation de paiement non envoyé :", err);
        });
      }

      // Maintenant, et seulement maintenant, on sauvegarde l'idée en attente.
      if (pendingCheckoutToken) {
        const pending = await db.pendingCheckout.findUnique({
          where: { token: pendingCheckoutToken },
        });
        const ideaCount = pending ? await db.idea.count({ where: { userId: pending.userId } }) : 0;
        if (pending && ideaCount >= maxIdeasFor(updatedUser)) {
          // Déjà au maximum de projets de son forfait : on n'en crée pas un
          // de plus en douce.
          await db.pendingCheckout.delete({ where: { id: pending.id } });
        } else if (pending) {
          // Titre réel du projet (sinon il restait "Nouveau projet" à vie).
          let projectTitle = "Mon projet";
          try {
            const parsedSchema = JSON.parse(pending.schemaData) as { projectTitle?: unknown };
            if (typeof parsedSchema.projectTitle === "string" && parsedSchema.projectTitle.trim()) {
              projectTitle = parsedSchema.projectTitle.trim().slice(0, 120);
            }
          } catch {
            // Schéma illisible : titre par défaut.
          }
          const idea = await db.idea.create({
            data: {
              userId: pending.userId,
              title: projectTitle,
              rawInput: pending.rawInput,
              schemaData: pending.schemaData,
            },
          });
          await db.historyEntry.create({
            data: {
              ideaId: idea.id,
              type: "creation",
              summary: "Création du projet et premier schéma généré.",
            },
          });
          await db.pendingCheckout.delete({ where: { id: pending.id } });
        }
      }
      break;
    }

    case "customer.subscription.deleted": {
      // Résiliation confirmée par Stripe → on bloque l'accès (IA, schéma,
      // historique) comme décidé, sans supprimer les données.
      const subscription = event.data.object as Stripe.Subscription;
      await db.user.updateMany({
        where: { stripeSubscriptionId: subscription.id },
        data: { subscriptionStatus: "CANCELED" },
      });
      break;
    }

    case "invoice.payment_failed": {
      // Échec de paiement (carte refusée, etc.). Stripe retente pendant
      // plusieurs jours : on laisse l'accès pendant ces nouvelles tentatives
      // et on ne coupe qu'au DERNIER échec (plus aucune tentative prévue).
      // L'accès revient tout seul au prochain paiement réussi (invoice.paid).
      const invoice = event.data.object as Stripe.Invoice;
      const subscriptionId =
        typeof invoice.subscription === "string" ? invoice.subscription : null;
      if (subscriptionId && !invoice.next_payment_attempt) {
        await db.user.updateMany({
          where: { stripeSubscriptionId: subscriptionId },
          data: { subscriptionStatus: "CANCELED" },
        });
      }
      break;
    }

    case "invoice.paid": {
      // Renouvellement mensuel réussi ou réactivation après résiliation.
      const invoice = event.data.object as Stripe.Invoice;
      const subscriptionId =
        typeof invoice.subscription === "string" ? invoice.subscription : null;
      if (subscriptionId) {
        await db.user.updateMany({
          where: { stripeSubscriptionId: subscriptionId },
          data: { subscriptionStatus: "ACTIVE" },
        });
      }
      break;
    }

    case "charge.refunded": {
      // Remboursement d'un paiement Stripe.
      // Affitor écoute directement le webhook Stripe connecté (charge.refunded)
      // pour révoquer/annuler la commission affiliée correspondante.
      // Remboursement TOTAL fait depuis Stripe (geste commercial, litige…) :
      // l'abonnement est arrêté et l'accès coupé. Les remboursements
      // partiels (résiliation d'un annuel, voir /api/stripe/cancel) ne
      // changent rien ici : la résiliation est déjà faite par cette route.
      const charge = event.data.object as Stripe.Charge;
      console.log(`[stripe/webhook] Charge remboursée (${charge.id}), montant: ${charge.amount_refunded}`);
      // Pack de tokens en plus remboursé en entier : ses tokens sont retirés.
      if (charge.refunded && typeof charge.payment_intent === "string") {
        await cancelTokenPackByPaymentIntent(charge.payment_intent);
      }
      if (charge.refunded && typeof charge.invoice === "string") {
        try {
          const inv = await stripe.invoices.retrieve(charge.invoice);
          const subId = typeof inv.subscription === "string" ? inv.subscription : null;
          if (subId) {
            const sub = await stripe.subscriptions.retrieve(subId);
            if (sub.status !== "canceled") {
              await stripe.subscriptions.cancel(subId, { prorate: false, invoice_now: false });
            }
            await db.user.updateMany({
              where: { stripeSubscriptionId: subId },
              data: { subscriptionStatus: "CANCELED" },
            });
          }
        } catch (err) {
          console.error(`[stripe/webhook] Remboursement total ${charge.id} : abonnement à arrêter à la main.`, err);
        }
      }
      break;
    }
  }

  return NextResponse.json({ received: true });
}
