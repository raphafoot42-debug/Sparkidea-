// Droits d'un abonné, calculés côté serveur à partir de son compte.
// Forfaits fixes : lib/plan-limits.ts. Sur mesure : lib/custom-plan.ts
// (montant mensuel stocké en centimes dans User.customMonthlyAmount).

import { AI_TOKEN_LIMITS, MAX_IDEAS, toPlanKey } from "./plan-limits";
import { customMaxIdeas, customTokensPerMonth } from "./custom-plan";

type PlanUser = {
  plan: string | null | undefined;
  customMonthlyAmount?: number | null;
};

function customEuros(user: PlanUser): number | null {
  const cents = user.customMonthlyAmount;
  if (typeof cents !== "number" || cents <= 0) return null;
  return Math.floor(cents / 100);
}

/** Tokens IA par mois du forfait (voir lib/plan-limits.ts). */
export function tokenLimitFor(user: PlanUser): number {
  const euros = customEuros(user);
  return euros !== null ? customTokensPerMonth(euros) : AI_TOKEN_LIMITS[toPlanKey(user.plan)];
}

export function maxIdeasFor(user: PlanUser): number {
  const euros = customEuros(user);
  return euros !== null ? customMaxIdeas(euros) : MAX_IDEAS[toPlanKey(user.plan)];
}

export function isCustomPlan(user: PlanUser): boolean {
  return customEuros(user) !== null;
}
