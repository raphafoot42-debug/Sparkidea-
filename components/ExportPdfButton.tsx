"use client";

import { jsPDF } from "jspdf";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import type { WithMarket } from "@/lib/market-types";
import type { MoneyLine, WithDeepPlan } from "@/lib/deep-plan-types";

// Export PDF réel (texte sélectionnable, plusieurs pages si besoin) — pas
// une image comme ExportPngButton.tsx. Réservé aux forfaits Pro/Élite (voir
// HAS_PDF_EXPORT dans lib/plan-limits.ts), donc rendu uniquement dans le
// dashboard authentifié, jamais sur la page de partage publique.
//
// Pensé comme un dossier à montrer à une banque ou à un associé : analyse
// par critère, plan d'action COMPLET (toutes les étapes de chaque fiche, pas
// seulement le résumé), concurrence réelle avec sa source, date, numéros de
// page et rappel que les montants sont des estimations.

// Libellés lisibles des critères (mêmes que CRITERIA dans
// lib/ai/schema-generator.ts, recopiés ici pour ne pas embarquer le code
// serveur de l'IA dans le navigateur).
const CRITERIA_LABELS: Record<string, string> = {
  probleme_resolu: "Problème résolu",
  cible: "Cible",
  concurrence: "Concurrence",
  differenciation: "Différenciation",
  complexite: "Complexité",
  modele_revenu: "Modèle de revenu",
};
const CRITERIA_LABELS_EN: Record<string, string> = {
  probleme_resolu: "Problem solved",
  cible: "Target",
  concurrence: "Competition",
  differenciation: "Differentiation",
  complexite: "Complexity",
  modele_revenu: "Revenue model",
};

// La police intégrée de jsPDF (Helvetica) ne connaît que l'alphabet latin de
// base : on remplace les caractères qu'elle afficherait mal (espaces fines
// des nombres français, flèches, émojis…).
function pdfSafe(text: string): string {
  return text
    .replace(/[   ]/g, " ")
    .replace(/[→➜➔]/g, "->")
    .replace(/[≥]/g, ">=")
    .replace(/[≤]/g, "<=")
    .replace(/[^\n\t\x20-\xff€—–’‘“”…•œŒ]/g, "");
}

// Utilisé aussi par le menu « + » de la Carte du projet.
export function exportSchemaPdf(schema: SchemaResult, en?: boolean) {
  {
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 48;
    const maxWidth = pageWidth - margin * 2;
    const today = new Date().toLocaleDateString(en ? "en-GB" : "fr-FR");
    let y = margin;

    function ensureSpace(neededHeight: number) {
      if (y + neededHeight > pageHeight - margin - 16) {
        doc.addPage();
        y = margin;
      }
    }

    function writeParagraph(text: string, fontSize: number, color: [number, number, number], lineHeight = 14) {
      doc.setFontSize(fontSize);
      doc.setTextColor(...color);
      const lines = doc.splitTextToSize(pdfSafe(text), maxWidth);
      for (const line of lines) {
        ensureSpace(lineHeight);
        doc.text(line, margin, y);
        y += lineHeight;
      }
    }

    function sectionTitle(text: string) {
      y += 10;
      ensureSpace(40);
      doc.setFont("helvetica", "bold");
      writeParagraph(text, 10, [120, 120, 120], 18);
      doc.setDrawColor(220, 220, 220);
      doc.line(margin, y - 10, pageWidth - margin, y - 10);
      y += 4;
    }

    // En-tête
    doc.setFont("helvetica", "bold");
    writeParagraph(schema.projectTitle, 22, [20, 20, 20], 26);
    doc.setFont("helvetica", "normal");
    writeParagraph(en ? `Project file — drawn up on ${today}` : `Dossier de projet — établi le ${today}`, 10.5, [110, 110, 110], 16);
    writeParagraph(en ? `Overall score: ${String(schema.overallScore).replace(".", ",")}/10` : `Note globale : ${String(schema.overallScore).replace(".", ",")}/10`, 13, [8, 145, 178], 20);

    // Analyse par critère
    sectionTitle(en ? "ANALYSIS BY CRITERION" : "ANALYSE PAR CRITÈRE");
    for (const [key, c] of Object.entries(schema.criteria)) {
      doc.setFont("helvetica", "bold");
      writeParagraph(`${(en ? CRITERIA_LABELS_EN : CRITERIA_LABELS)[key] ?? capitalize(key.replace(/_/g, " "))} — ${c.score}/5`, 12, [30, 30, 30], 16);
      doc.setFont("helvetica", "normal");
      writeParagraph(c.note, 10.5, [90, 90, 90], 14);
      y += 6;
    }

    // Plan d'action complet, dans l'ordre : à faire, opportunités, vigilance
    const order: Record<string, number> = { todo: 0, win: 1, risk: 2 };
    const nodes = [...schema.nodes].sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));
    sectionTitle(en ? "ACTION PLAN" : "PLAN D'ACTION");
    let step = 0;
    for (const n of nodes) {
      const isTodo = n.type === "todo";
      if (isTodo) step += 1;
      const tagLabel = en
        ? isTodo
          ? `STEP ${step}`
          : n.type === "risk"
            ? "WATCH POINT"
            : "OPPORTUNITY"
        : isTodo
          ? `ÉTAPE ${step}`
          : n.type === "risk"
            ? "POINT DE VIGILANCE"
            : "OPPORTUNITÉ";
      const tagColor: [number, number, number] =
        isTodo ? [8, 145, 178] : n.type === "risk" ? [220, 38, 38] : [22, 163, 74];
      ensureSpace(60);
      doc.setFont("helvetica", "bold");
      writeParagraph(tagLabel, 8.5, tagColor, 13);
      writeParagraph(n.label, 12.5, [30, 30, 30], 16);
      doc.setFont("helvetica", "normal");
      writeParagraph(n.comment, 10.5, [70, 70, 70], 14);
      if (n.detail && n.detail.trim() !== n.comment.trim()) {
        y += 2;
        writeParagraph(n.detail, 10, [90, 90, 90], 13.5);
      }
      y += 10;
    }

    // Plan approfondi (forfaits Pro et plus), s'il a été préparé
    const deep = (schema as SchemaResult & WithDeepPlan).deep;
    if (deep) {
      const eur = (n: number) => `${Math.round(n).toLocaleString(en ? "en-GB" : "fr-FR")} €`;
      const range = (a: number, b: number) => (a === b ? eur(a) : en ? `${eur(a)} to ${eur(b)}` : `${eur(a)} à ${eur(b)}`);
      const writeLines = (title: string, lines: MoneyLine[], totalLabel: string) => {
        doc.setFont("helvetica", "bold");
        writeParagraph(title, 11.5, [30, 30, 30], 16);
        doc.setFont("helvetica", "normal");
        for (const l of lines) writeParagraph(`• ${l.poste} : ${range(l.min, l.max)}${l.note ? ` — ${l.note}` : ""}`, 9.5, [80, 80, 80], 13);
        const t = lines.reduce((acc, l) => ({ min: acc.min + l.min, max: acc.max + l.max }), { min: 0, max: 0 });
        doc.setFont("helvetica", "bold");
        writeParagraph(`${totalLabel} : ${range(t.min, t.max)}`, 10.5, [8, 145, 178], 15);
        y += 6;
      };
      sectionTitle(en ? "COSTING (ESTIMATES)" : "CHIFFRAGE (ESTIMATIONS)");
      writeLines(en ? "Starting budget" : "Budget de départ", deep.costing.budgetDepart, en ? "Estimated total to start" : "Total estimé pour démarrer");
      writeLines(en ? "Monthly costs" : "Charges mensuelles", deep.costing.chargesMensuelles, en ? "Estimated total per month" : "Total estimé par mois");
      doc.setFont("helvetica", "bold");
      writeParagraph(en ? "Break-even point" : "Seuil de rentabilité", 11.5, [30, 30, 30], 16);
      doc.setFont("helvetica", "normal");
      writeParagraph(deep.costing.seuilRentabilite, 10, [80, 80, 80], 13.5);
      writeParagraph(en ? `Assumptions: ${deep.costing.hypotheses.join(" ; ")}` : `Hypothèses : ${deep.costing.hypotheses.join(" ; ")}`, 9, [120, 120, 120], 12.5);

      const adv = deep.advanced;
      if (adv) {
        sectionTitle(en ? "12-MONTH FORECAST (ESTIMATES)" : "PRÉVISIONNEL SUR 12 MOIS (ESTIMATIONS)");
        doc.setFont("helvetica", "normal");
        const start = (adv.apport ?? 0) - deep.costing.budgetDepart.reduce((s, l) => s + (l.min + l.max) / 2, 0);
        let cash = start;
        if (adv.apport !== null) writeParagraph(en ? `Personal contribution: ${eur(adv.apport)}` : `Apport personnel : ${eur(adv.apport)}`, 10, [80, 80, 80], 14);
        for (const m of adv.previsionnel) {
          cash += m.ca - m.charges;
          writeParagraph(
            en
              ? `Month ${m.mois}: revenue ${eur(m.ca)} · costs ${eur(m.charges)} · cash ${eur(cash)}`
              : `Mois ${m.mois} : chiffre d'affaires ${eur(m.ca)} · charges ${eur(m.charges)} · trésorerie ${eur(cash)}`,
            9.5,
            [80, 80, 80],
            13
          );
        }
        writeParagraph(en ? `Assumptions: ${adv.hypothesesPrevisionnel.join(" ; ")}` : `Hypothèses : ${adv.hypothesesPrevisionnel.join(" ; ")}`, 9, [120, 120, 120], 12.5);

        sectionTitle(en ? `RECOMMENDED LEGAL STATUS: ${adv.statut.conseille.toUpperCase()}` : `STATUT JURIDIQUE CONSEILLÉ : ${adv.statut.conseille.toUpperCase()}`);
        doc.setFont("helvetica", "normal");
        writeParagraph(adv.statut.pourquoi, 10, [80, 80, 80], 13.5);
        for (const s of adv.statut.comparaison) {
          writeParagraph(en ? `• ${s.statut} — for: ${s.pour} Against: ${s.contre}` : `• ${s.statut} — pour : ${s.pour} Contre : ${s.contre}`, 9.5, [90, 90, 90], 13);
        }

        sectionTitle(en ? "STEPS, IN ORDER" : "DÉMARCHES, DANS L'ORDRE");
        doc.setFont("helvetica", "normal");
        adv.demarches.forEach((d, i) => {
          writeParagraph(
            en
              ? `${i + 1}. ${d.etape} — time: ${d.delai} · cost: ${d.cout} · where: ${d.ou}`
              : `${i + 1}. ${d.etape} — délai : ${d.delai} · coût : ${d.cout} · où : ${d.ou}`,
            9.5,
            [80, 80, 80],
            13
          );
        });
      }
    }

    // Concurrence réelle (annuaire officiel), si le projet en a une
    const market = (schema as SchemaResult & WithMarket).market;
    if (market && market.groups.length > 0 && !market.locked) {
      sectionTitle(en ? `REAL COMPETITION AROUND ${market.city.toUpperCase()}` : `CONCURRENCE RÉELLE AUTOUR DE ${market.city.toUpperCase()}`);
      doc.setFont("helvetica", "normal");
      writeParagraph(
        en
          ? `Businesses found in the official business register on ${new Date(market.fetchedAt).toLocaleDateString("en-GB")}. Not all are necessarily direct competitors.`
          : `Entreprises en activité trouvées dans l'annuaire officiel des entreprises le ${new Date(market.fetchedAt).toLocaleDateString("fr-FR")}. Toutes ne sont pas forcément des concurrents directs.`,
        10,
        [110, 110, 110],
        13.5
      );
      y += 6;
      for (const g of market.groups) {
        doc.setFont("helvetica", "bold");
        writeParagraph(en ? `${g.label}: ${g.total.toLocaleString("en-GB")} total` : `${g.label} : ${g.total.toLocaleString("fr-FR")} au total`, 11, [30, 30, 30], 15);
        doc.setFont("helvetica", "normal");
        for (const b of g.items.slice(0, 15)) {
          const year = b.created && /^\d{4}/.test(b.created) ? (en ? ` (opened in ${b.created.slice(0, 4)})` : ` (ouvert en ${b.created.slice(0, 4)})`) : "";
          writeParagraph(`• ${b.name} — ${b.address}${year}`, 9.5, [80, 80, 80], 13);
        }
        const others = g.total - Math.min(g.items.length, 15);
        if (others > 0) writeParagraph(en ? `… and ${others.toLocaleString("en-GB")} more in the register.` : `… et ${others.toLocaleString("fr-FR")} autres dans l'annuaire.`, 9.5, [130, 130, 130], 13);
        y += 8;
      }
      writeParagraph(en ? `Source: ${market.source}.` : `Source : ${market.source}.`, 9, [130, 130, 130], 12);
    }

    // Avertissement
    sectionTitle(en ? "GOOD TO KNOW" : "À SAVOIR");
    doc.setFont("helvetica", "normal");
    writeParagraph(
      en
        ? "The amounts shown are estimates built from the information given by the project owner: they should be confirmed with quotes and an accountant before any commitment."
        : "Les montants indiqués sont des estimations construites à partir des informations données par le porteur de projet : ils sont à confirmer par des devis et avec un expert-comptable avant tout engagement.",
      9.5,
      [110, 110, 110],
      13
    );

    // Pied de page sur chaque page
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(150, 150, 150);
      doc.text(pdfSafe(en ? `${schema.projectTitle} — file generated with Spark Idea on ${today}` : `${schema.projectTitle} — dossier généré avec Spark Idea le ${today}`), margin, pageHeight - 24);
      doc.text(`${i} / ${pages}`, pageWidth - margin, pageHeight - 24, { align: "right" });
    }

    doc.save(`${schema.projectTitle.replace(/[^a-z0-9]/gi, "-")}.pdf`);
  }

}

export function ExportPdfButton({ schema, en }: { schema: SchemaResult; en?: boolean }) {
  return (
    <button onClick={() => exportSchemaPdf(schema, en)} className="btn-secondary" style={{ borderRadius: 20, fontSize: 12.5 }}>
      {en ? "Download as PDF" : "Télécharger en PDF"}
    </button>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
