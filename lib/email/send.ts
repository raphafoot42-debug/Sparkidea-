import { resend } from "./resend";

// Envoi par Resend, depuis le domaine sparkidea.fr (26/12) : plus de Gmail.
// Sur Vercel, il faut :
// - RESEND_API_KEY : la clé de ton compte Resend.
// - Le domaine sparkidea.fr vérifié dans Resend (DNS SPF/DKIM chez ton
//   registrar) : tant qu'il n'est pas vérifié, Resend refuse d'envoyer à
//   quelqu'un d'autre que l'adresse de ton propre compte Resend.
// - RESEND_FROM_EMAIL (optionnel) pour changer l'adresse d'expédition,
//   sinon "Spark Idea <contact@sparkidea.fr>" par défaut.
const DEFAULT_FROM = "Spark Idea <contact@sparkidea.fr>";

export async function sendEmail({
  to,
  subject,
  html,
}: {
  to: string;
  subject: string;
  html: string;
}) {
  if (!process.env.RESEND_API_KEY) {
    console.error(
      "[sendEmail] RESEND_API_KEY absent — email non envoyé. Configure cette variable sur Vercel."
    );
    throw new Error("Configuration email manquante.");
  }

  const { error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || DEFAULT_FROM,
    to,
    subject,
    html,
  });

  if (error) {
    console.error("[sendEmail] Resend a refusé l'envoi :", error);
    throw new Error("Envoi de l'email refusé.");
  }
}
