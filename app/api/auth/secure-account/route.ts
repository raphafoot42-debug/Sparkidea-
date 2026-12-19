import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { createPasswordResetToken, destroySession, hashPassword, revokeAllSessions } from "@/lib/auth";
import { readSecureToken } from "@/lib/login-alerts";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";

// « Sécuriser mon compte » (lien de l'e-mail d'alerte, voir lib/login-alerts.ts) :
//  1. l'ancien mot de passe est bloqué (remplacé par un mot de passe
//     aléatoire que personne ne connaît) → tous les appareils sont
//     déconnectés, même ceux d'avant la table des sessions ;
//  2. le compte est débloqué des essais ratés ;
//  3. on renvoie un lien pour choisir tout de suite un nouveau mot de passe.
const Body = z.object({ token: z.string().min(10).max(2000) });

export async function POST(req: NextRequest) {
  const limit = await rateLimit(`secure-account:${clientIp(req)}`, 10, 15 * 60);
  if (!limit.ok) return tooMany("Trop de demandes, réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Lien invalide." }, { status: 400 });

  const found = await readSecureToken(parsed.data.token);
  if (!found) {
    return NextResponse.json(
      { error: "Ce lien a expiré ou a déjà servi. Utilise « Mot de passe oublié » sur la page de connexion." },
      { status: 400 }
    );
  }

  const randomPassword = crypto.randomBytes(32).toString("hex");
  await db.user.update({
    where: { id: found.userId },
    data: { passwordHash: await hashPassword(randomPassword), failedLoginAttempts: 0, lockedUntil: null },
  });
  await revokeAllSessions(found.userId);
  await destroySession();

  const resetToken = await createPasswordResetToken(found.userId);
  return NextResponse.json({ ok: true, resetUrl: `/reset-password?token=${resetToken}` });
}
