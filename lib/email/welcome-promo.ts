export function buildWelcomePromoEmail(params: { code: string }): { subject: string; html: string } {
  const { code } = params;
  return {
    subject: "Ton code de bienvenue Spark Idea (-10%)",
    html: `
      <div style="font-family:-apple-system,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;color:#1a1a1a;">
        <h1 style="font-size:18px;font-weight:600;margin:0 0 16px;">Voici ton code de bienvenue</h1>
        <p style="font-size:14px;line-height:1.6;margin:0 0 16px;">
          Colle ce code dans le champ "Code promo" au moment de payer un abonnement <strong>annuel</strong> : il te fait -10% de plus sur ce premier paiement.
        </p>
        <div style="font-size:20px;font-weight:700;letter-spacing:0.05em;background:#f4f4f5;border-radius:8px;padding:14px 18px;text-align:center;margin:0 0 16px;">
          ${code}
        </div>
        <p style="font-size:13px;line-height:1.6;color:#555;margin:0;">
          Valable 6 mois, utilisable une seule fois, uniquement sur un abonnement annuel.
        </p>
      </div>`,
  };
}
