import { stripe } from "./stripe";

// Code promo de bienvenue (26/12, décidé avec Raphaël) : -10% sur le premier
// paiement d'un abonnement ANNUEL seulement (voir allow_promotion_codes dans
// app/api/stripe/checkout et checkout-custom). Un seul coupon Stripe partagé
// (WELCOME_COUPON_ID, créé une fois pour toutes), et un code personnel par
// demande (6 mois de validité, usage unique) pour pouvoir suivre et couper
// l'offre plus tard sans toucher au code.

const WELCOME_COUPON_ID = "bienvenue10";
const CODE_VALID_MONTHS = 6;

async function ensureWelcomeCoupon(): Promise<void> {
  try {
    await stripe.coupons.retrieve(WELCOME_COUPON_ID);
  } catch {
    // N'existe pas encore : on le crée. "once" = s'applique seulement à la
    // première facture, donc à tout le premier paiement annuel.
    await stripe.coupons.create({
      id: WELCOME_COUPON_ID,
      percent_off: 10,
      duration: "once",
      name: "Bienvenue -10%",
    });
  }
}

function randomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans 0/O/1/I, moins d'erreurs de recopie
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  return `BIENVENUE-${suffix}`;
}

// Crée un code personnel, prêt à coller dans le champ "Code promo" de la
// page de paiement. Réessaie une fois si le code tombe déjà pris (très rare).
export async function createWelcomePromoCode(): Promise<string> {
  await ensureWelcomeCoupon();
  const expiresAt = Math.floor(Date.now() / 1000) + CODE_VALID_MONTHS * 30 * 24 * 3600;
  for (let attempt = 0; attempt < 2; attempt++) {
    const code = randomCode();
    try {
      const promo = await stripe.promotionCodes.create({
        coupon: WELCOME_COUPON_ID,
        code,
        max_redemptions: 1,
        expires_at: expiresAt,
      });
      return promo.code;
    } catch (err) {
      if (attempt === 1) throw err;
    }
  }
  throw new Error("Code promo non créé.");
}
