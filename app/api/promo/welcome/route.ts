import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { createWelcomePromoCode } from "@/lib/promo";
import { buildWelcomePromoEmail } from "@/lib/email/welcome-promo";
import { sendEmail } from "@/lib/email/send";

// Demande d'un code promo de bienvenue (26/12), depuis la page /checkout.
// L'email du compte connecté est utilisé directement (pas de champ à
// retaper) : le code part forcément vers une adresse déjà vérifiée par la
// connexion, jamais une adresse arbitraire saisie dans un formulaire.
export async function POST() {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  const limited = await rateLimit(`promo-welcome:${user.id}`, 3, 24 * 3600);
  if (!limited.ok) {
    return NextResponse.json({ error: "Tu as déjà demandé un code récemment, regarde tes emails." }, { status: 429 });
  }

  try {
    const code = await createWelcomePromoCode();
    const { subject, html } = buildWelcomePromoEmail({ code });
    await sendEmail({ to: user.email, subject, html });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[promo/welcome] Code non créé ou email non envoyé :", err);
    return NextResponse.json({ error: "Impossible d'envoyer le code pour le moment, réessaie dans un instant." }, { status: 500 });
  }
}
