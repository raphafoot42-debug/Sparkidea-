import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { maxIdeasFor } from "@/lib/entitlements";
import { TIER_NAMES, tierLevelFor } from "@/lib/plan-rights";
import { PLAN_PRICES, toPlanKey } from "@/lib/plan-limits";
import { customChargeCents, tierFor } from "@/lib/custom-plan";
import { TRIAL_DURATION_MS } from "@/lib/trial";
import { getProfile } from "@/lib/profile";

// Ton compte, en bas du menu (25/12, demandé par Raphaël : « comme Claude,
// le rond avec l'initiale, le prénom, le forfait, et tout le détail quand
// on appuie dessus »). Simple lecture en base : aucun appel IA, rien ne coûte.
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  const trial = user.subscriptionStatus === "TRIAL";
  const level = tierLevelFor(user);
  const euros =
    typeof user.customMonthlyAmount === "number" && user.customMonthlyAmount > 0 ? Math.floor(user.customMonthlyAmount / 100) : null;
  const yearly = user.billingInterval === "yearly";

  // Nom du forfait : Veille et VIP sont des montants sur mesure.
  const plan = trial ? null : euros !== null ? tierFor(euros).name : TIER_NAMES[level];
  // Prix réellement facturé, par mois ou par an selon son abonnement.
  let price: { amount: number; per: "month" | "year" } | null = null;
  if (!trial && user.subscriptionStatus === "ACTIVE") {
    if (euros !== null) {
      price = yearly ? { amount: customChargeCents(euros, "yearly") / 100, per: "year" } : { amount: euros, per: "month" };
    } else if (user.plan) {
      const p = PLAN_PRICES[toPlanKey(user.plan)];
      price = yearly ? { amount: p.yearly, per: "year" } : { amount: p.monthly, per: "month" };
    }
  }

  const count = await db.idea.count({ where: { userId: user.id } });
  // Couleurs choisies dans Paramètres (26/12), pour le rond et le prénom.
  const profile = await getProfile(user.id);
  const trialEndsAt =
    trial && user.trialStartedAt ? new Date(new Date(user.trialStartedAt).getTime() + TRIAL_DURATION_MS).toISOString() : null;

  return NextResponse.json(
    {
      firstName: user.firstName ?? null,
      email: user.email,
      createdAt: new Date(user.createdAt).toISOString(),
      status: user.subscriptionStatus,
      trial,
      trialEndsAt,
      plan,
      level,
      price,
      projects: { count, max: trial ? 1 : maxIdeasFor(user) },
      avatarColor: profile.avatarColor,
      nameColor: profile.nameColor,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
