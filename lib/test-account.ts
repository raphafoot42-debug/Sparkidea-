// Compte de test de l'admin (page /admin, colonne de droite) : un vrai compte
// client, pour tester chaque forfait comme un client, sans payer.
// Il n'est relié à aucun abonnement Stripe et n'est jamais compté dans les
// chiffres de l'admin (abonnés, revenu).

export const TEST_ACCOUNT_EMAIL = "compte-test@spark-idea.test";

export const TEST_TIERS = {
  TRIAL: { label: "Essai gratuit (7 jours)", plan: null, status: "TRIAL", customCents: null },
  STARTER: { label: "Starter — 19 €", plan: "STARTER", status: "ACTIVE", customCents: null },
  PRO: { label: "Pro — 49 €", plan: "PRO", status: "ACTIVE", customCents: null },
  STUDIO: { label: "Élite — 97 €", plan: "STUDIO", status: "ACTIVE", customCents: null },
  VEILLE: { label: "Veille — 150 €", plan: "STUDIO", status: "ACTIVE", customCents: 15000 },
  VIP: { label: "VIP — 250 €", plan: "STUDIO", status: "ACTIVE", customCents: 25000 },
} as const;

export type TestTier = keyof typeof TEST_TIERS;

export function testTierOf(user: { plan: string | null; subscriptionStatus: string; customMonthlyAmount: number | null }): TestTier | null {
  if (user.subscriptionStatus === "TRIAL") return "TRIAL";
  if (user.subscriptionStatus !== "ACTIVE") return null;
  if ((user.customMonthlyAmount ?? 0) >= 25000) return "VIP";
  if ((user.customMonthlyAmount ?? 0) >= 15000) return "VEILLE";
  if (user.plan === "STUDIO") return "STUDIO";
  if (user.plan === "PRO") return "PRO";
  return "STARTER";
}
