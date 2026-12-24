import type Stripe from "stripe";
import { stripe } from "./stripe";
import { db } from "./db";

// ---------------------------------------------------------------------------
// Paramètres → Abonnement (26/12) : la carte enregistrée et les factures,
// lues chez Stripe (rien n'est copié dans notre base). Changer de carte passe
// par la page sécurisée de Stripe (Checkout en mode « setup ») : Spark ne voit
// jamais le numéro de carte. Fichier serveur uniquement.
// ---------------------------------------------------------------------------

export type CardInfo = { brand: string; last4: string; expMonth: number; expYear: number };
export type InvoiceInfo = { id: string; date: string; amountCents: number; label: string; pdf: string | null };

const BRANDS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  cartes_bancaires: "Carte Bancaire",
  discover: "Discover",
  jcb: "JCB",
  unionpay: "UnionPay",
  diners: "Diners Club",
};

function cardOf(pm: Stripe.PaymentMethod | null): CardInfo | null {
  if (!pm?.card) return null;
  const brand = BRANDS[pm.card.brand] ?? pm.card.brand.charAt(0).toUpperCase() + pm.card.brand.slice(1);
  return { brand, last4: pm.card.last4, expMonth: pm.card.exp_month, expYear: pm.card.exp_year };
}

// « 1 × Spark Idea — Forfait Élite (mensuel) (at €97.00 / month) » → « Forfait Élite »
function invoiceLabel(inv: Stripe.Invoice): string {
  const text = inv.lines?.data?.[0]?.description ?? "";
  const plan = /Forfait ([^()]+?)\s*\(/.exec(text);
  if (plan) return `Forfait ${plan[1].trim()}`;
  if (/sur mesure/i.test(text)) return "Forfait sur mesure";
  return "Abonnement";
}

export async function getBillingDetails(user: {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}): Promise<{ card: CardInfo | null; invoices: InvoiceInfo[] }> {
  let card: CardInfo | null = null;
  let invoices: InvoiceInfo[] = [];
  if (!user.stripeCustomerId) return { card, invoices };

  try {
    if (user.stripeSubscriptionId) {
      const sub = await stripe.subscriptions.retrieve(user.stripeSubscriptionId, { expand: ["default_payment_method"] });
      const pm = sub.default_payment_method;
      if (pm && typeof pm !== "string") card = cardOf(pm);
    }
    if (!card) {
      const customer = await stripe.customers.retrieve(user.stripeCustomerId, {
        expand: ["invoice_settings.default_payment_method"],
      });
      if (!("deleted" in customer && customer.deleted)) {
        const pm = (customer as Stripe.Customer).invoice_settings?.default_payment_method;
        if (pm && typeof pm !== "string") card = cardOf(pm);
      }
    }
  } catch (err) {
    console.error("[billing] Carte illisible :", err);
  }

  try {
    const list = await stripe.invoices.list({ customer: user.stripeCustomerId, status: "paid", limit: 12 });
    invoices = list.data
      .filter((inv) => inv.amount_paid > 0)
      .map((inv) => ({
        id: inv.id ?? String(inv.created),
        date: new Date(inv.created * 1000).toISOString(),
        amountCents: inv.amount_paid,
        label: invoiceLabel(inv),
        pdf: inv.invoice_pdf ?? null,
      }));
  } catch (err) {
    console.error("[billing] Factures illisibles :", err);
  }

  return { card, invoices };
}

/**
 * Nouvelle carte enregistrée sur la page de Stripe : elle devient la carte de
 * l'abonnement. Appelé par le webhook et au retour sur Paramètres (sans
 * risque deux fois). Vérifie que la session appartient bien à ce client.
 */
export async function applyCardFromSession(session: Stripe.Checkout.Session): Promise<boolean> {
  if (session.mode !== "setup" || session.metadata?.kind !== "card" || !session.metadata.userId) return false;
  const setupId = typeof session.setup_intent === "string" ? session.setup_intent : session.setup_intent?.id;
  if (!setupId) return false;
  const intent = await stripe.setupIntents.retrieve(setupId);
  const pm = typeof intent.payment_method === "string" ? intent.payment_method : intent.payment_method?.id;
  if (!pm || intent.status !== "succeeded") return false;

  const user = await db.user.findUnique({
    where: { id: session.metadata.userId },
    select: { stripeCustomerId: true, stripeSubscriptionId: true },
  });
  const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
  if (!customer || !user?.stripeCustomerId || customer !== user.stripeCustomerId) return false;

  await stripe.customers.update(customer, { invoice_settings: { default_payment_method: pm } });
  if (user.stripeSubscriptionId) {
    await stripe.subscriptions.update(user.stripeSubscriptionId, { default_payment_method: pm }).catch((err) => {
      console.error("[billing] Carte non posée sur l'abonnement :", err);
    });
  }
  return true;
}
