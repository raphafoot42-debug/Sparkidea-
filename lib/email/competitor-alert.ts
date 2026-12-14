// E-mail « nouveaux concurrents » (forfaits sur mesure dès 150 €).
// Uniquement des données de l'annuaire officiel : nom, adresse, lien vers la
// fiche publique. Jamais de nom de personne.

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildCompetitorAlertEmail(params: {
  firstName: string | null;
  projectTitle: string;
  city: string;
  since: string | null; // date ISO de la vérification précédente
  ideaId: string;
  newcomers: { name: string; address: string; siret: string }[];
}): { subject: string; html: string } {
  const { firstName, projectTitle, city, since, ideaId, newcomers } = params;
  const n = newcomers.length;
  const base = process.env.NEXT_PUBLIC_BASE_URL || "https://spark-idea-two.vercel.app";
  const sinceFr = since ? new Date(since).toLocaleDateString("fr-FR") : null;

  const subject = `${n} nouveau${n > 1 ? "x" : ""} concurrent${n > 1 ? "s" : ""} à ${city}`;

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
      <h2 style="font-size:20px;margin:8px 0 6px;">${escapeHtml(subject)}</h2>
      <p style="font-size:14px;color:#444;line-height:1.55;margin:0 0 16px;">
        ${firstName ? `${escapeHtml(firstName)}, ` : ""}notre veille a repéré ${n > 1 ? "de nouvelles entreprises déclarées" : "une nouvelle entreprise déclarée"}
        dans l'annuaire officiel sur l'activité de ton projet « ${escapeHtml(projectTitle)} »${sinceFr ? `, depuis le ${sinceFr}` : ""}.
      </p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #eee;border-radius:8px;font-size:14px;">${rows}</table>
      ${n > 10 ? `<p style="font-size:13px;color:#666;">… et ${n - 10} autre${n - 10 > 1 ? "s" : ""} dans ton espace Concurrence.</p>` : ""}
      <a href="${base}/dashboard/concurrence?idea=${ideaId}"
         style="display:inline-block;margin-top:18px;padding:11px 18px;background:#111;color:#fff;text-decoration:none;border-radius:8px;font-size:14px;">
        Voir ma concurrence
      </a>
      <p style="font-size:12px;color:#999;line-height:1.5;margin-top:22px;">
        Source : Annuaire des entreprises (données INSEE et RNE). Une entreprise déclarée sous ce code d'activité n'est pas
        forcément un concurrent direct : va voir sur place.
      </p>
    </div>
  `;

  return { subject, html };
}
