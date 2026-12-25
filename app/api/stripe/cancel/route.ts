import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripe } from "@/lib/stripe";
import { db } from "@/lib/db";
import { ANNUAL_REFUND_WINDOW_DAYS, computeRefundCents } from "@/lib/refund";
import { maskEmail, securityCodesReady, sendSecurityAlert, sendSecurityCode, verifySecurityCode } from "@/lib/security-codes";

export async function POST(req: NextRequest) {
  // { resume: true } : annule une résiliation programmée (forfait mensuel)
  // tant que le mois payé n'est pas fini — le client garde son abonnement.
  const body = (await req.json().catch(() => null)) as { resume?: boolean; emailCode?: string } | null;
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  if (!user.stripeSubscriptionId) {
    return NextResponse.json({ error: "Aucun abonnement actif." }, { status: 400 });
  }
  const subscriptionId = user.stripeSubscriptionId;

  if (body?.resume === true) {
    try {
      await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: false });
    } catch (err) {
      console.error("[stripe/cancel] Reprise refusée par Stripe :", err);
      return NextResponse.json({ error: "Impossible de reprendre l'abonnement pour le moment, réessaie dans un instant." }, { status: 502 });
    }
    return NextResponse.json({ ok: true, resumed: true });
  }

  // 19/12 : résilier demande un code à 6 chiffres envoyé à l'e-mail du
  // titulaire du compte (un compte peut être partagé entre amis : connaître
  // le mot de passe ne suffit pas pour résilier à sa place).
  if (await securityCodesReady()) {
    const code = typeof body?.emailCode === "string" ? body.emailCode.slice(0, 10) : "";
    if (!code) {
      const sent = await sendSecurityCode({ userId: user.id, purpose: "cancel", email: user.email });
      if (!sent.ok) return NextResponse.json({ error: sent.error }, { status: sent.status });
      return NextResponse.json({ needCode: true, sentTo: maskEmail(user.email) }, { status: 428 });
    }
    const v = await verifySecurityCode({ userId: user.id, purpose: "cancel", code });
    if (!v.ok) return NextResponse.json({ error: v.error, needCode: true }, { status: 403 });
    await sendSecurityAlert(user.email, "Résiliation de ton abonnement Spark Idea", "La résiliation de ton abonnement vient d'être confirmée avec le code envoyé à cette adresse.");
  }

  // 1) On lit l'abonnement AVANT de l'annuler, pour savoir s'il est annuel et
  //    combien rembourser (règle : tout sauf un mois, voir lib/refund.ts).
  //    Si on n'arrive pas à le lire, on n'annule rien : mieux vaut un échec
  //    clair qu'une résiliation sans remboursement qu'on ne pourrait pas
  //    rattraper proprement.
  let refund: { chargeId: string; cents: number; invoiceId: string } | null = null;
  let alreadyCanceled = false;
  let isYearly = false;
  let withinRefundWindow = false;
  let periodEndMs = 0;
  try {
    const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["latest_invoice"] });
    alreadyCanceled = sub.status === "canceled";

    isYearly = sub.items.data[0]?.price?.recurring?.interval === "year";
    periodEndMs = sub.current_period_end * 1000;
    // 26/12 : au-delà des ANNUAL_REFUND_WINDOW_DAYS premiers jours, un
    // abonnement annuel n'est plus remboursable à la résiliation (voir
    // lib/refund.ts) — il se comporte alors comme un mensuel : accès
    // conservé jusqu'à la fin de l'année déjà payée, puis arrêt.
    withinRefundWindow = Date.now() - sub.current_period_start * 1000 <= ANNUAL_REFUND_WINDOW_DAYS * 24 * 3600 * 1000;
    const invoice = typeof sub.latest_invoice === "object" ? sub.latest_invoice : null;
    const chargeId = invoice ? (typeof invoice.charge === "string" ? invoice.charge : invoice.charge?.id) : null;

    if (!alreadyCanceled && isYearly && withinRefundWindow && invoice && chargeId && invoice.amount_paid > 0) {
      const wantedCents = computeRefundCents({
        paidCents: invoice.amount_paid,
        periodStartMs: sub.current_period_start * 1000,
        periodEndMs: sub.current_period_end * 1000,
        nowMs: Date.now(),
      });

      // On ne rembourse jamais plus que ce qui reste remboursable sur ce
      // paiement (évite une erreur Stripe si un remboursement a déjà eu lieu).
      const charge = await stripe.charges.retrieve(chargeId);
      const refundableCents = charge.amount - charge.amount_refunded;
      const cents = Math.min(wantedCents, refundableCents);
      if (cents > 0) refund = { chargeId, cents, invoiceId: invoice.id };
    }
  } catch (err) {
    console.error("[stripe/cancel] Impossible de lire l'abonnement, résiliation annulée :", err);
    return NextResponse.json(
      { error: "Impossible de traiter la résiliation pour le moment, réessaie dans un instant." },
      { status: 502 }
    );
  }

  // 2a) Forfait MENSUEL (décidé avec Raphaël le 16/12), ou ANNUEL résilié
  //     après les ANNUAL_REFUND_WINDOW_DAYS premiers jours (26/12) : pas de
  //     remboursement, donc le client garde l'accès jusqu'à la fin de la
  //     période déjà payée. Stripe arrête l'abonnement à cette date et
  //     envoie customer.subscription.deleted : c'est le webhook qui coupe
  //     l'accès.
  if (!alreadyCanceled && (!isYearly || !withinRefundWindow)) {
    try {
      await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
    } catch (err) {
      console.error("[stripe/cancel] Résiliation programmée refusée par Stripe :", err);
      return NextResponse.json(
        { error: "Impossible de résilier pour le moment, réessaie dans un instant ou contacte-nous." },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, scheduled: true, endsAt: periodEndMs, refundedCents: 0, refundFailed: false });
  }

  // 2b) Forfait ANNUEL résilié dans les ANNUAL_REFUND_WINDOW_DAYS premiers
  //     jours : résiliation immédiate, sans facture de régularisation
  //     automatique ; le temps non utilisé est remboursé (moins un mois) à
  //     l'étape 3, donc l'accès s'arrête tout de suite.
  if (!alreadyCanceled) {
    try {
      await stripe.subscriptions.cancel(subscriptionId, { prorate: false, invoice_now: false });
    } catch (err) {
      console.error("[stripe/cancel] Résiliation refusée par Stripe :", err);
      return NextResponse.json(
        { error: "Impossible de résilier pour le moment, réessaie dans un instant ou contacte-nous." },
        { status: 502 }
      );
    }
  }

  await db.user.update({
    where: { id: user.id },
    data: { subscriptionStatus: "CANCELED" },
  });

  // 3) Remboursement. La clé d'idempotence garantit qu'un double clic ou une
  //    nouvelle tentative ne rembourse jamais deux fois la même facture.
  //    Si le remboursement échoue, l'abonnement est déjà annulé : on le
  //    signale clairement (logs + réponse) pour le traiter à la main dans
  //    le dashboard Stripe.
  let refundedCents = 0;
  let refundFailed = false;
  if (refund) {
    try {
      await stripe.refunds.create(
        {
          charge: refund.chargeId,
          amount: refund.cents,
          reason: "requested_by_customer",
          metadata: { userId: user.id, subscriptionId, invoiceId: refund.invoiceId },
        },
        { idempotencyKey: `cancel-refund-${subscriptionId}-${refund.invoiceId}` }
      );
      refundedCents = refund.cents;
    } catch (err) {
      refundFailed = true;
      console.error(
        `[stripe/cancel] REMBOURSEMENT ÉCHOUÉ — à faire à la main : ${refund.cents / 100} € sur la charge ${refund.chargeId} (utilisateur ${user.id}) :`,
        err
      );
    }
  }

  return NextResponse.json({ ok: true, refundedCents, refundFailed });
}
