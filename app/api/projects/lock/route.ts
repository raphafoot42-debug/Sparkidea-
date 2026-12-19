import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  PIN_REGEX,
  checkPin,
  getLock,
  grantUnlock,
  hashPin,
  locksReady,
  pinErrorMessage,
  removePin,
  revokeUnlock,
  savePin,
  setRecoveryEmail,
} from "@/lib/project-lock";
import { maskEmail, sendSecurityAlert, sendSecurityCode, verifySecurityCode } from "@/lib/security-codes";

// Code PIN d'un projet (voir lib/project-lock.ts). Actions :
//   unlock          : taper le PIN pour entrer (3 essais, puis blocage)
//   lock            : refermer le projet sur cet appareil
//   setup-start     : choisir un PIN + son e-mail → code envoyé à cet e-mail
//   setup-confirm   : taper le code reçu → PIN activé
//   change-pin      : ancien PIN + nouveau PIN
//   email-start     : PIN actuel + nouvel e-mail → code envoyé au nouvel e-mail
//   email-confirm   : taper le code reçu → e-mail de récupération changé
//   remove          : PIN actuel → PIN retiré
//   forgot-start    : code envoyé à l'e-mail de récupération du projet
//   forgot-confirm  : code reçu + nouveau PIN

const PIN = z
  .string()
  .regex(PIN_REGEX, "Le code PIN doit faire 6 chiffres.")
  .refine(
    (p) => !/^(\d)\1{5}$/.test(p) && !"0123456789".includes(p) && !"9876543210".includes(p),
    "Code trop simple."
  );
const ANY_PIN = z.string().max(12);
const CODE = z.string().trim().regex(/^[0-9 ]{6,7}$/, "Le code reçu par e-mail fait 6 chiffres.");
const EMAIL = z.string().trim().toLowerCase().email("E-mail invalide.").max(200);
const ID = z.string().min(1).max(64);

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("unlock"), ideaId: ID, pin: ANY_PIN }),
  z.object({ action: z.literal("lock"), ideaId: ID }),
  z.object({ action: z.literal("setup-start"), ideaId: ID, pin: PIN, email: EMAIL }),
  z.object({ action: z.literal("setup-confirm"), ideaId: ID, code: CODE }),
  z.object({ action: z.literal("change-pin"), ideaId: ID, currentPin: ANY_PIN, newPin: PIN }),
  z.object({ action: z.literal("email-start"), ideaId: ID, currentPin: ANY_PIN, email: EMAIL }),
  z.object({ action: z.literal("email-confirm"), ideaId: ID, code: CODE }),
  z.object({ action: z.literal("remove"), ideaId: ID, currentPin: ANY_PIN }),
  z.object({ action: z.literal("forgot-start"), ideaId: ID }),
  z.object({ action: z.literal("forgot-confirm"), ideaId: ID, code: CODE, newPin: PIN }),
]);

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return err("Non connecté.", 401);
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Requête invalide.");
  const body = parsed.data;

  const idea = await db.idea.findFirst({ where: { id: body.ideaId, userId: user.id }, select: { id: true, title: true } });
  if (!idea) return err("Projet introuvable.", 404);
  if (!(await locksReady())) return err("Cette option arrive bientôt.", 503);

  const lock = await getLock(idea.id);
  const ownerEmail = user.email;

  // Vérifie le PIN actuel (avec la limite d'essais) pour les actions qui l'exigent.
  async function requireCurrentPin(pin: string) {
    if (!lock) return err("Ce projet n'a pas de code PIN.", 409);
    const check = await checkPin(lock, pin);
    if (check.ok) return null;
    if (check.reason === "blocked" && check.justBlocked) {
      await sendSecurityAlert(
        lock.recoveryEmail,
        `Projet bloqué après 3 codes PIN faux — ${idea!.title}`,
        `Quelqu'un a tapé 3 codes PIN faux sur ton projet « ${idea!.title} ». Il est bloqué pendant ${check.retryInMinutes} min.`
      );
    }
    return err(pinErrorMessage(check), check.reason === "blocked" ? 429 : 403);
  }

  switch (body.action) {
    case "unlock": {
      if (!lock) return NextResponse.json({ ok: true });
      const fail = await requireCurrentPin(body.pin);
      if (fail) return fail;
      grantUnlock(idea.id, lock.pinHash);
      return NextResponse.json({ ok: true });
    }

    case "lock": {
      revokeUnlock(idea.id);
      return NextResponse.json({ ok: true });
    }

    case "setup-start": {
      if (lock) return err("Ce projet a déjà un code PIN.", 409);
      const sent = await sendSecurityCode({
        userId: user.id,
        purpose: "pin-setup",
        email: body.email,
        ideaId: idea.id,
        projectTitle: idea.title,
        payload: { pinHash: await hashPin(body.pin) },
      });
      if (!sent.ok) return err(sent.error, sent.status);
      return NextResponse.json({ ok: true, sentTo: maskEmail(body.email) });
    }

    case "setup-confirm": {
      if (lock) return err("Ce projet a déjà un code PIN.", 409);
      const v = await verifySecurityCode({ userId: user.id, purpose: "pin-setup", code: body.code, ideaId: idea.id });
      if (!v.ok) return err(v.error, 403);
      const pinHash = typeof v.payload.pinHash === "string" ? v.payload.pinHash : null;
      if (!pinHash) return err("Recommence la création du code PIN.");
      await savePin(idea.id, pinHash, v.email);
      grantUnlock(idea.id, pinHash);
      await sendSecurityAlert(
        ownerEmail,
        `Code PIN activé — ${idea.title}`,
        `Un code PIN vient d'être activé sur le projet « ${idea.title} » de ton compte (e-mail de récupération : ${maskEmail(v.email)}).`
      );
      return NextResponse.json({ ok: true });
    }

    case "change-pin": {
      const fail = await requireCurrentPin(body.currentPin);
      if (fail) return fail;
      const pinHash = await hashPin(body.newPin);
      await savePin(idea.id, pinHash, lock!.recoveryEmail);
      grantUnlock(idea.id, pinHash);
      await sendSecurityAlert(lock!.recoveryEmail, `Code PIN changé — ${idea.title}`, `Le code PIN du projet « ${idea.title} » vient d'être changé.`);
      return NextResponse.json({ ok: true });
    }

    case "email-start": {
      const fail = await requireCurrentPin(body.currentPin);
      if (fail) return fail;
      const sent = await sendSecurityCode({
        userId: user.id,
        purpose: "pin-email",
        email: body.email,
        ideaId: idea.id,
        projectTitle: idea.title,
      });
      if (!sent.ok) return err(sent.error, sent.status);
      return NextResponse.json({ ok: true, sentTo: maskEmail(body.email) });
    }

    case "email-confirm": {
      if (!lock) return err("Ce projet n'a pas de code PIN.", 409);
      const v = await verifySecurityCode({ userId: user.id, purpose: "pin-email", code: body.code, ideaId: idea.id });
      if (!v.ok) return err(v.error, 403);
      await setRecoveryEmail(idea.id, v.email);
      await sendSecurityAlert(
        lock.recoveryEmail,
        `E-mail de récupération changé — ${idea.title}`,
        `L'e-mail de récupération du projet « ${idea.title} » est maintenant ${maskEmail(v.email)}.`
      );
      return NextResponse.json({ ok: true, recoveryEmail: maskEmail(v.email) });
    }

    case "remove": {
      const fail = await requireCurrentPin(body.currentPin);
      if (fail) return fail;
      await removePin(idea.id);
      await sendSecurityAlert(lock!.recoveryEmail, `Code PIN retiré — ${idea.title}`, `Le code PIN du projet « ${idea.title} » vient d'être retiré.`);
      return NextResponse.json({ ok: true });
    }

    case "forgot-start": {
      if (!lock) return err("Ce projet n'a pas de code PIN.", 409);
      const sent = await sendSecurityCode({
        userId: user.id,
        purpose: "pin-reset",
        email: lock.recoveryEmail,
        ideaId: idea.id,
        projectTitle: idea.title,
      });
      if (!sent.ok) return err(sent.error, sent.status);
      return NextResponse.json({ ok: true, sentTo: maskEmail(lock.recoveryEmail) });
    }

    case "forgot-confirm": {
      if (!lock) return err("Ce projet n'a pas de code PIN.", 409);
      const v = await verifySecurityCode({ userId: user.id, purpose: "pin-reset", code: body.code, ideaId: idea.id });
      if (!v.ok) return err(v.error, 403);
      // Le code a été envoyé à l'e-mail de récupération actuel : s'il a changé
      // entre-temps, on refuse.
      if (v.email !== lock.recoveryEmail) return err("Demande un nouveau code.", 409);
      const pinHash = await hashPin(body.newPin);
      await savePin(idea.id, pinHash, lock.recoveryEmail);
      grantUnlock(idea.id, pinHash);
      await sendSecurityAlert(lock.recoveryEmail, `Nouveau code PIN — ${idea.title}`, `Un nouveau code PIN a été choisi pour le projet « ${idea.title} ».`);
      return NextResponse.json({ ok: true });
    }
  }
}
