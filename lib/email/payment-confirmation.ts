// Email envoyé juste après un paiement confirmé (26/12, décidé avec
// Raphaël) : le client doit recevoir tout de suite une confirmation propre,
// pour ne pas stresser sur son compte ou son prélèvement.

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function buildPaymentConfirmationEmail(params: {
  email: string;
  planName: string;
  interval: "monthly" | "yearly";
  amountEuros: number;
}): { subject: string; html: string } {
  const { email, planName, interval, amountEuros } = params;
  const periodLabel = interval === "yearly" ? "par an" : "par mois";
  const amountLabel = amountEuros.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return {
    subject: `Ton abonnement Spark Idea ${escapeHtml(planName)} est actif`,
    html: `
      <div style="font-family:-apple-system,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;color:#1a1a1a;">
        <h1 style="font-size:18px;font-weight:600;margin:0 0 16px;">Paiement confirmé, ton abonnement est actif</h1>
        <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">
          Merci ! Ton paiement a bien été reçu et ton compte Spark Idea (${escapeHtml(email)}) est maintenant sur le forfait <strong>${escapeHtml(planName)}</strong>, facturé ${amountLabel} € ${periodLabel}.
        </p>
        <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">
          Tu peux dès maintenant retrouver ton projet et profiter de toutes les fonctions de ton forfait depuis ton tableau de bord.
        </p>
        <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">
          La facture de ce paiement est disponible à tout moment depuis Paramètres → Abonnement.
        </p>
        <p style="font-size:14px;line-height:1.6;margin:0;">
          Une question sur ton abonnement ? Réponds simplement à cet e-mail.<br>
          — L'équipe Spark Idea
        </p>
      </div>`,
  };
}
