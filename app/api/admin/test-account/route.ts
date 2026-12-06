import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { createSession, hashPassword, verifyAdminSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { TEST_ACCOUNT_EMAIL, TEST_TIERS, type TestTier } from "@/lib/test-account";

// Compte de test de l'admin : règle le forfait du compte de test (le crée la
// première fois) puis ouvre une session dessus, pour tester le site comme un
// client. Réservé à l'admin connecté (code admin).
const BodySchema = z.object({
  tier: z.enum(Object.keys(TEST_TIERS) as [TestTier, ...TestTier[]]),
});

export async function POST(req: NextRequest) {
  if (!verifyAdminSession()) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Forfait inconnu." }, { status: 400 });

  const tier = TEST_TIERS[parsed.data.tier];
  const data = {
    plan: tier.plan,
    subscriptionStatus: tier.status,
    customMonthlyAmount: tier.customCents,
    billingInterval: tier.status === "ACTIVE" ? "monthly" : null,
    // Essai : on le redémarre à zéro (7 jours, compteur de messages remis à 0).
    trialStartedAt: tier.status === "TRIAL" ? new Date() : null,
    trialMessagesUsed: 0,
  };

  const existing = await db.user.findUnique({ where: { email: TEST_ACCOUNT_EMAIL } });
  const user = existing
    ? await db.user.update({ where: { id: existing.id }, data })
    : await db.user.create({
        data: {
          email: TEST_ACCOUNT_EMAIL,
          // Mot de passe aléatoire jamais affiché : on n'entre sur ce compte
          // que depuis l'admin.
          passwordHash: await hashPassword(crypto.randomBytes(24).toString("hex")),
          firstName: "Test",
          ...data,
        },
      });

  await createSession(user.id);
  return NextResponse.json({ ok: true });
}
