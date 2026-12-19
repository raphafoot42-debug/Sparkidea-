import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";
import { limitOrTest } from "@/lib/test-mode";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { strongPassword } from "@/lib/password-policy";
import { trackAffitorSignup } from "@/lib/affitor";
import {
  DEVICE_COOKIE,
  deviceCookieOptions,
  getClientIp,
  hashIp,
  isTrialAllowed,
  recordTrialClaim,
  resolveDeviceId,
} from "@/lib/trial-guard";

const BodySchema = z.object({
  email: z.string().trim().toLowerCase().email("Email invalide."),
  password: strongPassword,
  // Optionnel : peut être absent si quelqu'un s'inscrit sans être passé
  // par le tunnel "génère ton idée d'abord" (ex: lien direct vers /signup).
  firstName: z.string().trim().max(30).optional(),
});

export async function POST(req: NextRequest) {
  // Limite côté serveur, par connexion internet (lib/rate-limit.ts).
  const limit = await rateLimit(`signup:${clientIp(req)}`, limitOrTest(5), 3600);
  if (!limit.ok) return tooMany("Trop d'inscriptions depuis cette connexion. Réessaie plus tard.", limit.retryAfterSeconds);

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Requête invalide." },
      { status: 400 }
    );
  }

  const { email, password, firstName } = parsed.data;

  const existing = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (existing) {
    return NextResponse.json(
      { error: "Un compte existe déjà avec cet email." },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(password);

  // Anti-abus : un seul essai gratuit par appareil (et plafond par réseau),
  // voir lib/trial-guard.ts. Si l'essai est refusé, le compte est quand même
  // créé, mais sans essai (statut "NONE") : la personne choisit un forfait.
  // Si la vérification elle-même plante (base de données), on laisse passer
  // plutôt que de bloquer une inscription légitime, et on le note dans les logs.
  const deviceId = resolveDeviceId(req.cookies.get(DEVICE_COOKIE)?.value);
  const ipHash = hashIp(getClientIp(req.headers));
  let trialAllowed = true;
  try {
    trialAllowed = await isTrialAllowed(deviceId, ipHash);
  } catch (err) {
    console.error("[api/auth/signup] Erreur vérification anti-abus essai :", err);
  }

  // L'essai gratuit (durée dans lib/trial.ts) démarre dès l'inscription, avant
  // tout paiement — pas besoin d'action supplémentaire du client.
  const user = await db.user.create({
    data: {
      email,
      passwordHash,
      firstName: firstName || undefined,
      ...(trialAllowed ? { subscriptionStatus: "TRIAL", trialStartedAt: new Date() } : {}),
    },
  });

  if (trialAllowed) {
    try {
      await recordTrialClaim(user.id, deviceId, ipHash);
    } catch (err) {
      console.error("[api/auth/signup] Erreur enregistrement de l'essai :", err);
    }
  }

  await createSession(user.id);

  // Tracking de l'inscription pour Affitor (relier l'utilisateur à l'affilié)
  const clickId = req.cookies.get("affitor_click_id")?.value;
  await trackAffitorSignup({
    customerKey: user.id,
    email: user.email,
    clickId,
  });

  const response = NextResponse.json({ ok: true, trialAvailable: trialAllowed });
  response.cookies.set(DEVICE_COOKIE, deviceId, deviceCookieOptions());
  return response;
}
