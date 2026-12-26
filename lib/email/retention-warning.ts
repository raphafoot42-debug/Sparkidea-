import { emailFooterHtml } from "./unsubscribe";

// E-mail de relance envoyé tous les ~2 mois aux anciens abonnés (résiliés)
// qui ne sont pas revenus, avant la suppression définitive de leurs données
// au bout d'un an d'inactivité (voir lib/account-retention.ts). Ton calme,
// pas culpabilisant : on prévient, on n'insiste pas.
export function buildRetentionWarningEmail(params: {
  userId: string;
  firstName: string | null;
  en: boolean;
}): { subject: string; html: string } {
  const { userId, firstName, en } = params;
  const base = process.env.NEXT_PUBLIC_BASE_URL || "https://spark-idea-two.vercel.app";
  const hi = firstName ? (en ? `Hi ${firstName},` : `Salut ${firstName},`) : en ? "Hi," : "Salut,";

  const subject = en ? "Your Spark Idea project is still there" : "Ton projet Spark Idea est toujours là";

  const html = `
    <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; color: #111;">
      <p style="font-size: 14px; color: #555;">${hi}</p>
      ${
        en
          ? `<p style="font-size:14px;line-height:1.6;">We noticed you haven't come back to Spark Idea in a while. Your project, your plan and your conversations are still saved, exactly as you left them.</p>
             <p style="font-size:14px;line-height:1.6;">If you stay away for a long time, we'll eventually delete this data to avoid keeping it for nothing. No rush — just come back whenever you're ready and everything will still be here.</p>`
          : `<p style="font-size:14px;line-height:1.6;">On a remarqué que tu n'es pas revenu sur Spark Idea depuis un moment. Ton projet, ton plan et tes conversations sont toujours enregistrés, tels que tu les as laissés.</p>
             <p style="font-size:14px;line-height:1.6;">Si tu restes longtemps sans revenir, on finira par supprimer ces données pour ne pas les garder pour rien. Rien d'urgent : reviens quand tu veux, tout sera encore là.</p>`
      }
      <a href="${base}/login"
         style="display:inline-block; margin-top: 16px; padding: 10px 18px; background:#111; color:#fff; text-decoration:none; border-radius: 6px; font-size: 14px;">
        ${en ? "Back to my dashboard" : "Revenir sur mon tableau de bord"}
      </a>
      ${emailFooterHtml(userId)}
    </div>
  `;

  return { subject, html };
}
