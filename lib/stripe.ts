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
