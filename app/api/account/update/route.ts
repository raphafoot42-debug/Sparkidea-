import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, hashPassword, verifyPassword, createSession, revokeAllSessions } from "@/lib/auth";
import { db } from "@/lib/db";
import { strongPassword } from "@/lib/password-policy";
import { rateLimit, tooMany } from "@/lib/rate-limit";
import { maskEmail, securityCodesReady, sendSecurityAlert, sendSecurityCode, verifySecurityCode } from "@/lib/security-codes";

// On exige TOUJOURS le mot de passe actuel pour changer l'email ou le mot de
// passe — même connecté, sans ça n'importe qui avec une session ouverte sur
// un ordinateur partagé pourrait détourner le compte.
//
// 19/12 : en plus, un code à 6 chiffres envoyé à l'e-mail ACTUEL du compte.
// Un compte peut être partagé entre amis (un projet chacun) : connaître le
// mot de passe ne suffit plus pour s'approprier le compte, il faut aussi
// avoir accès à la boîte mail du titulaire.
const BodySchema = z
  .object({
    currentPassword: z.string().min(1, "Mot de passe actuel requis."),
    newEmail: z.string().trim().toLowerCase().email("Email invalide.").optional(),
    newPassword: strongPassword.optional(),
    emailCode: z.string().trim().max(10).optional(),
  })
  .refine((d) => d.newEmail || d.newPassword, {
    message: "Rien à changer.",
  });

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  const limit = await rateLimit(`account-update:${user.id}`, 6, 900);
  if (!limit.ok) return tooMany("Trop d'essais. Réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Requête invalide." },
      { status: 400 }
    );
  }

  const ok = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!ok) {
    return NextResponse.json({ error: "Mot de passe actuel incorrect." }, { status: 401 });
  }

  const data: { email?: string; passwordHash?: string } = {};

  if (parsed.data.newEmail && parsed.data.newEmail !== user.email.toLowerCase()) {
    const existing = await db.user.findFirst({ where: { email: { equals: parsed.data.newEmail, mode: "insensitive" } } });
    if (existing) {
      return NextResponse.json({ error: "Cet email est déjà utilisé." }, { status: 409 });
    }
    data.email = parsed.data.newEmail;
  }

  if (parsed.data.newPassword) {
    data.passwordHash = await hashPassword(parsed.data.newPassword);
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ ok: true }); // rien à changer réellement (ex: même email)
  }

  // Code envoyé à l'e-mail actuel (si la table existe déjà dans Supabase).
  if (await securityCodesReady()) {
    if (!parsed.data.emailCode) {
      const sent = await sendSecurityCode({ userId: user.id, purpose: "account", email: user.email });
      if (!sent.ok) return NextResponse.json({ error: sent.error }, { status: sent.status });
      return NextResponse.json({ needCode: true, sentTo: maskEmail(user.email) }, { status: 428 });
    }
    const v = await verifySecurityCode({ userId: user.id, purpose: "account", code: parsed.data.emailCode });
    if (!v.ok) return NextResponse.json({ error: v.error, needCode: true }, { status: 403 });
  }

  await db.user.update({ where: { id: user.id }, data });
  // Nouveau mot de passe : les autres appareils sont déconnectés (voir
  // lib/auth.ts), celui-ci reste connecté avec un jeton à jour.
  if (data.passwordHash) {
    await revokeAllSessions(user.id);
    await createSession(user.id);
  }

  // Prévenir l'ANCIENNE adresse : si ce n'est pas le titulaire, il le sait tout de suite.
  const changes = [data.email ? `e-mail changé pour ${maskEmail(data.email)}` : null, data.passwordHash ? "mot de passe changé" : null]
    .filter(Boolean)
    .join(" et ");
  await sendSecurityAlert(user.email, "Ton compte Spark Idea a été modifié", `Modification de ton compte : ${changes}.`);

  return NextResponse.json({ ok: true, email: data.email ?? user.email });
}
