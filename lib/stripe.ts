import Stripe from "stripe";
import { isLegalIdentityPending } from "./legal-info";
import { db } from "./db";

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "", {
  apiVersion: "2024-06-20",
});

// Fait le lien entre nos trois forfaits et les Price ID Stripe (à remplir
// dans .env une fois créés dans le dashboard Stripe).
export const PLAN_PRICE_IDS = {
  STARTER: process.env.STRIPE_PRICE_STARTER!,
  PRO: process.env.STRIPE_PRICE_PRO!,
  STUDIO: process.env.STRIPE_PRICE_STUDIO!,
} as const;

// Prix ANNUELS (facturés une fois par an) : à créer dans le dashboard Stripe
// (Produit existant > Ajouter un tarif > Récurrent > Annuel) puis à coller
// dans les variables d'environnement Vercel. Tant qu'une variable est vide,
// le choix "annuel" de ce forfait renvoie une erreur claire côté checkout au
// lieu de planter, et les prix mensuels continuent de fonctionner.
export const PLAN_PRICE_IDS_YEARLY = {
  STARTER: process.env.STRIPE_PRICE_STARTER_YEARLY,
  PRO: process.env.STRIPE_PRICE_PRO_YEARLY,
  STUDIO: process.env.STRIPE_PRICE_STUDIO_YEARLY,
} as const;

// Garde-fou (14/12) : avec une clé Stripe RÉELLE (sk_live_), on refuse tout
// paiement tant que le SIRET n'est pas renseigné dans lib/legal-info.ts :
// vendre sans immatriculation est interdit. Avec une clé de TEST (sk_test_),
// les paiements restent ouverts (carte de test 4242…, personne n'est débité).
// Se débloque tout seul dès que le SIRET est rempli.
export function livePaymentsBlocked(): boolean {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  const live = key.startsWith("sk_live_") || key.startsWith("rk_live_");
  return live && isLegalIdentityPending();
}

// Renvoie un client Stripe valide pour cet utilisateur. Si l'identifiant
// enregistré n'existe pas avec la clé actuelle (client créé en mode réel puis
// passage en mode test, ou l'inverse, ou client supprimé dans Stripe), on en
// crée un nouveau au lieu de faire échouer le paiement avec « No such customer ».
export async function ensureStripeCustomer(user: {
  id: string;
  email: string;
  stripeCustomerId: string | null;
}): Promise<string> {
  if (user.stripeCustomerId) {
    try {
      const existing = await stripe.customers.retrieve(user.stripeCustomerId);
      if (!("deleted" in existing && existing.deleted)) return existing.id;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== "resource_missing") throw err;
    }
  }
  const customer = await stripe.customers.create({ email: user.email });
  await db.user.update({ where: { id: user.id }, data: { stripeCustomerId: customer.id } });
  return customer.id;
}

export const PAYMENTS_SOON_MESSAGE =
  "Les abonnements ouvrent très bientôt : on finalise l'immatriculation de Spark Idea. En attendant, profite de ton essai gratuit.";

export function getPriceId(
  plan: "STARTER" | "PRO" | "STUDIO",
  interval: "monthly" | "yearly"
): string | undefined {
  return interval === "yearly" ? PLAN_PRICE_IDS_YEARLY[plan] : PLAN_PRICE_IDS[plan];
}

export function priceIdToPlan(priceId: string): "STARTER" | "PRO" | "STUDIO" | null {
  if (priceId === PLAN_PRICE_IDS.STARTER || priceId === PLAN_PRICE_IDS_YEARLY.STARTER) return "STARTER";
  if (priceId === PLAN_PRICE_IDS.PRO || priceId === PLAN_PRICE_IDS_YEARLY.PRO) return "PRO";
  if (priceId === PLAN_PRICE_IDS.STUDIO || priceId === PLAN_PRICE_IDS_YEARLY.STUDIO) return "STUDIO";
  return null;
}


// Un abonné qui change de forfait : on vérifie son abonnement actuel AVANT de
// créer le nouveau paiement.
//  - Abonnement ANNUEL encore en cours : on refuse et on l'envoie résilier
//    depuis Paramètres (la résiliation calcule son remboursement, ce qu'un
//    simple remplacement ne ferait pas).
//  - Abonnement MENSUEL : autorisé ; le webhook arrête l'ancien dès que le
//    nouveau est payé (voir replacePreviousSubscription), il n'est donc
//    jamais facturé deux fois.
export const YEARLY_SWITCH_MESSAGE =
  "Tu as un abonnement annuel en cours. Pour changer de forfait, résilie-le d'abord depuis Paramètres (tu es remboursé de ce qui reste), puis choisis ton nouveau forfait.";

export const SCHEDULED_CANCEL_MESSAGE =
  "Ta résiliation est programmée et ton mois payé n'est pas fini. Pour continuer, clique « Garder mon abonnement » dans Paramètres ; pour changer de forfait, attends la fin du mois payé.";

// Renvoie le message à afficher si un nouveau paiement doit être refusé,
// sinon null : abonnement annuel en cours, ou résiliation mensuelle
// programmée (payer à nouveau ferait perdre le reste du mois déjà payé).
export async function existingSubscriptionBlocksCheckout(user: {
  stripeSubscriptionId: string | null;
}): Promise<string | null> {
  if (!user.stripeSubscriptionId) return null;
  try {
    const sub = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
    const running = ["active", "trialing", "past_due", "unpaid"].includes(sub.status);
    if (!running) return null;
    if (sub.items.data[0]?.price?.recurring?.interval === "year") return YEARLY_SWITCH_MESSAGE;
    if (sub.cancel_at_period_end) return SCHEDULED_CANCEL_MESSAGE;
    return null;
  } catch {
    // Abonnement introuvable (supprimé, autre mode) : rien à protéger.
    return null;
  }
}

// Appelé par le webhook quand un nouvel abonnement est payé : arrête
// l'ancien (s'il y en a un et qu'il est différent) pour qu'aucun client ne
// paie deux abonnements en même temps.
export async function replacePreviousSubscription(previousId: string | null, newId: string | null) {
  if (!previousId || previousId === newId) return;
  try {
    const old = await stripe.subscriptions.retrieve(previousId);
    if (old.status !== "canceled" && old.status !== "incomplete_expired") {
      await stripe.subscriptions.cancel(previousId, { prorate: false, invoice_now: false });
    }
  } catch (err) {
    console.error(`[stripe] ANCIEN ABONNEMENT NON ARRÊTÉ — à résilier à la main dans Stripe : ${previousId}`, err);
  }
}
