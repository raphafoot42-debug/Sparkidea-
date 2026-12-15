// E-mail « Du nouveau pour ton projet » (forfaits sur mesure dès 150 €) :
// nouveaux concurrents (annuaire officiel : nom, adresse, lien vers la fiche
// publique, jamais de nom de personne) et nouvelles règles, aides ou
// obligations (service-public.gouv.fr, avec leur lien officiel).

import { emailFooterHtml } from "./unsubscribe";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildCompetitorAlertEmail(params: {
  userId: string;
  firstName: string | null;
  projectTitle: string;
  city: string;
  since: string | null; // date ISO de la vérification précédente
  ideaId: string;
  newcomers: { name: string; address: string; siret: string }[];
  news?: { title: string; link: string; why?: string }[];
}): { subject: string; html: string } {
  const { firstName, projectTitle, city, since, ideaId, newcomers } = params;
  const news = params.news ?? [];
  const n = newcomers.length;
  const m = news.length;
  const base = process.env.NEXT_PUBLIC_BASE_URL || "https://spark-idea-two.vercel.app";
  const sinceFr = since ? new Date(since).toLocaleDateString("fr-FR") : null;

  const competitorsTitle = `${n} nouveau${n > 1 ? "x" : ""} concurrent${n > 1 ? "s" : ""}${city ? ` à ${city}` : ""}`;
  const newsTitle = `${m} nouveauté${m > 1 ? "s" : ""} officielle${m > 1 ? "s" : ""} pour ton entreprise`;
  const subject =
    n > 0 && m > 0
      ? `Du nouveau pour ton projet : ${competitorsTitle} et ${newsTitle.replace(" pour ton entreprise", "")}`
      : n > 0
        ? competitorsTitle
        : newsTitle;

  const rows = newcomers
    .slice(0, 10)
    .map(
      (b) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #eee;">
            <a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${b.siret}" style="color:#111;font-weight:600;text-decoration:none;">${escapeHtml(b.name)}</a>
            <div style="color:#666;font-size:13px;margin-top:2px;">${escapeHtml(b.address)}</div>
          </td>
        </tr>`
    )
    .join("");

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;color:#111;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#888;">Veille concurrence · Spark Idea</div>
      <h2 style="font-size:20px;margin:8px 0 6px;">Du nouveau pour ton projet</h2>
      <p style="font-size:14px;color:#444;line-height:1.55;margin:0 0 16px;">
        ${firstName ? `${escapeHtml(firstName)}, ` : ""}voici ce qui a bougé pour « ${escapeHtml(projectTitle)} ».
      </p>
      ${
        n > 0
          ? `<h3 style="font-size:15px;margin:18px 0 4px;">⚠️ ${escapeHtml(competitorsTitle)}</h3>
      <p style="font-size:13px;color:#666;margin:0 0 8px;">Déclaré${n > 1 ? "s" : ""} dans l'annuaire officiel sur ton activité${sinceFr ? `, depuis le ${sinceFr}` : ""}.</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #eee;border-radius:8px;font-size:14px;">${rows}</table>
      ${n > 10 ? `<p style="font-size:13px;color:#666;">… et ${n - 10} autre${n - 10 > 1 ? "s" : ""} dans ton espace Concurrence.</p>` : ""}
      <a href="${base}/dashboard/concurrence?idea=${ideaId}" style="display:inline-block;margin-top:10px;font-size:13px;color:#111;">Voir ma concurrence →</a>`
          : ""
      }
      ${
        m > 0
          ? `<h3 style="font-size:15px;margin:22px 0 4px;">📜 ${escapeHtml(newsTitle)}</h3>
      <p style="font-size:13px;color:#666;margin:0 0 8px;">Règles, aides, obligations ou échéances publiées par l'administration.</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #eee;border-radius:8px;font-size:14px;">${news
        .slice(0, 8)
        .map(
          (item) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #eee;">
            <a href="${escapeHtml(item.link)}" style="color:#111;font-weight:600;text-decoration:none;">${escapeHtml(item.title)}</a>
            ${item.why ? `<div style="color:#666;font-size:13px;margin-top:2px;">${escapeHtml(item.why)}</div>` : ""}
          </td>
        </tr>`
        )
        .join("")}</table>
      <a href="${base}/dashboard/actus?idea=${ideaId}" style="display:inline-block;margin-top:10px;font-size:13px;color:#111;">Voir toutes mes actus →</a>`
          : ""
      }
      <div>
        <a href="${base}/dashboard"
           style="display:inline-block;margin-top:20px;padding:11px 18px;background:#111;color:#fff;text-decoration:none;border-radius:8px;font-size:14px;">
          Ouvrir mon tableau de bord
        </a>
      </div>
      <p style="font-size:12px;color:#999;line-height:1.5;margin-top:22px;">
        Sources : Annuaire des entreprises (données INSEE et RNE) et Service-Public Entreprendre. Une entreprise déclarée sous
        ton code d'activité n'est pas forcément un concurrent direct, et seule la page officielle fait foi pour une règle.
      </p>
      ${emailFooterHtml(params.userId)}
    </div>
  `;

  return { subject, html };
}
