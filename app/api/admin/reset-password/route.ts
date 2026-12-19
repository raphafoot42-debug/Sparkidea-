import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { verifyAdminSession, hashPassword, resetFailedLogins, revokeAllSessions } from "@/lib/auth";
import { sendSecurityAlert } from "@/lib/security-codes";
import { db } from "@/lib/db";

const BodySchema = z.object({ userId: z.string() });

export async function POST(req: NextRequest) {
  if (!verifyAdminSession()) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 403 }); 
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const target = await db.user.findUnique({ where: { id: parsed.data.userId } });
  if (!target) {
    return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
  }

  // Mot de passe provisoire de 16 caractères, conforme aux règles du site
  // (majuscule, minuscule, chiffre, caractère spécial).
  const tempPassword = `${crypto.randomBytes(9).toString("base64url")}-Aa7`;
  const passwordHash = await hashPassword(tempPassword);

  await db.user.update({
    where: { id: target.id },
    data: { passwordHash },
  });

  // Tous ses appareils sont déconnectés, et il est prévenu par e-mail.
  await revokeAllSessions(target.id);
  await resetFailedLogins(target.id);
  await sendSecurityAlert(
    target.email,
    "Ton mot de passe Spark Idea a été réinitialisé",
    "Le support Spark Idea vient de réinitialiser ton mot de passe à ta demande. Si tu n'as rien demandé, utilise « Mot de passe oublié » sur la page de connexion."
  );

  return NextResponse.json({ ok: true, tempPassword });
}
