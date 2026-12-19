import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";
import { z } from "zod";
import { db } from "@/lib/db";
import { createPasswordResetToken } from "@/lib/auth";
import { sendEmail } from "@/lib/email/send";

const BodySchema = z.object({ email: z.string().trim().toLowerCase().email("Email invalide.") });

export async function POST(req: NextRequest) {
  // Limite côté serveur, par connexion internet (lib/rate-limit.ts).
  const limit = await rateLimit(`forgot:${clientIp(req)}`, 5, 3600);
  if (!limit.ok) return tooMany("Trop de demandes. Réessaie plus tard.", limit.retryAfterSeconds);

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Requête invalide." }, { status: 400 });
  }

  const { email } = parsed.data;
  const user = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });

  // Toujours la même réponse, que le compte existe ou non — sinon ce
  // formulaire devient un moyen de vérifier quels emails ont un compte
  // Spark Idea, ce qui est une fuite d'information classique à éviter.
  const genericResponse = NextResponse.json({
    ok: true,
    message: "Si un compte existe avec cet email, un lien de réinitialisation vient d'être envoyé.",
  });

  if (!user) return genericResponse;

  // Au plus 3 liens par heure pour un même compte, même depuis plusieurs
  // connexions : personne ne peut inonder la boîte d'un client.
  const perAccount = await rateLimit(`forgot-user:${user.id}`, 3, 3600);
  if (!perAccount.ok) return genericResponse;

  const token = await createPasswordResetToken(user.id);
  // Le reste de l'application lit NEXT_PUBLIC_BASE_URL ; ici c'était
  // NEXT_PUBLIC_SITE_URL, une variable différente. Si une seule des deux est
  // définie sur Vercel, le lien de l'email devenait "undefined/reset-password".
  // On accepte maintenant les deux (BASE_URL en priorité).
  const siteUrl = process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_SITE_URL;
  const resetUrl = `${siteUrl}/reset-password?token=${token}`;

  try {
    await sendEmail({
      to: user.email,
      subject: "Réinitialise ton mot de passe Spark Idea",
      html: `
        <p>Tu as demandé à réinitialiser ton mot de passe.</p>
        <p><a href="${resetUrl}">Clique ici pour choisir un nouveau mot de passe</a> (valable 1h).</p>
        <p>Si tu n'es pas à l'origine de cette demande, ignore simplement cet email — rien ne changera sur ton compte.</p>
      `,
    });
  } catch (err) {
    // On ne fait jamais échouer la requête côté utilisateur pour une panne
    // d'envoi d'email — on log seulement, pour ne pas révéler par la
    // différence de comportement si le compte existe ou non.
    console.error(`[forgot-password] Échec envoi email pour ${user.id}:`, err);
  }

  return genericResponse;
}
