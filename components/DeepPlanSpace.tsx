"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import type { DeepPlan, DeepPlanPreview, MoneyLine } from "@/lib/deep-plan-types";
import type { DeepRights, TierLevel } from "@/lib/plan-rights";

// Onglet « Plan approfondi » : la partie opérationnelle du projet, qui monte
// avec le forfait. Starter : sections visibles mais verrouillées. Pro : le
// chiffrage. Élite et VIP : + prévisionnel 12 mois, statut juridique, démarches.

function eur(n: number): string {
  return `${Math.round(n).toLocaleString("fr-FR")} €`;
}

function range(min: number, max: number): string {
  return min === max ? eur(min) : `${eur(min)} à ${eur(max)}`;
}

function sum(lines: MoneyLine[]): { min: number; max: number } {
  return lines.reduce((acc, l) => ({ min: acc.min + l.min, max: acc.max + l.max }), { min: 0, max: 0 });
}

const sectionTitle: CSSProperties = { fontSize: 16, fontWeight: 600, marginBottom: 4 };
const muted: CSSProperties = { fontSize: 12.5, color: "var(--muted)", lineHeight: 1.55 };

function Locked({ title, text, from }: { title: string; text: string; from: string }) {
  return (
    <section className="panel" style={{ padding: "16px 18px", marginBottom: 12, opacity: 0.85 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <h2 style={sectionTitle}>🔒 {title}</h2>
        <span style={{ fontSize: 12, color: "var(--line)" }}>À partir de {from}</span>
      </div>
      <p style={muted}>{text}</p>
    </section>
  );
}

// Starter et essai : on prépare le chiffrage pour de vrai, mais on ne montre
// que la LISTE des postes, montants verrouillés — le client voit que le
// travail est fait pour son projet, sans obtenir les chiffres gratuitement.
function PreviewPanel({
  preview,
  loading,
  message,
  onPrepare,
}: {
  preview: DeepPlanPreview | null;
  loading: boolean;
  message: string | null;
  onPrepare: () => void;
}) {
  if (!preview) {
    return (
      <section className="panel" style={{ padding: "18px 20px", marginBottom: 12 }}>
        <h2 style={sectionTitle}>Ton chiffrage, préparé pour ton projet</h2>
        <p style={{ ...muted, marginBottom: 12 }}>
          Budget de départ poste par poste, charges mensuelles, seuil de rentabilité : regarde ce que contient le
          chiffrage de TON projet. Les montants se débloquent avec le forfait Pro.
        </p>
        <button type="button" className="btn-primary" onClick={onPrepare} disabled={loading} style={{ fontSize: 13 }}>
          {loading ? "Préparation en cours (environ 1 min)…" : "Voir ce que contient mon chiffrage"}
        </button>
        {message && <div style={{ fontSize: 13, color: "var(--text-soft)", marginTop: 10 }}>{message}</div>}
      </section>
    );
  }

  const lockedRow = (label: string) => (
    <li
      key={label}
      style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 10px", borderRadius: 8, background: "rgba(var(--tint-rgb), 0.04)", fontSize: 13.5 }}
    >
      <span>{label}</span>
      <span style={{ color: "var(--muted)", whiteSpace: "nowrap", filter: "blur(0.5px)" }}>🔒 ••• €</span>
    </li>
  );

  return (
    <section className="panel" style={{ padding: "18px 20px", marginBottom: 12, border: "1px solid rgba(var(--line-rgb), 0.4)" }}>
      <h2 style={sectionTitle}>🔒 Ton chiffrage est prêt</h2>
      <p style={{ ...muted, marginBottom: 12 }}>
        On a déjà calculé le budget de ton projet. Voici ce qu&apos;il contient : les montants, les charges, ton seuil de
        rentabilité et les hypothèses se débloquent avec le forfait Pro.
      </p>
      <div style={{ fontSize: 13, color: "var(--line)", marginBottom: 6 }}>
        Budget de départ : {preview.budgetPostes.length} postes
      </div>
      <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
        {preview.budgetPostes.map(lockedRow)}
      </ul>
      <div style={{ fontSize: 13, color: "var(--line)", marginBottom: 6 }}>
        Charges mensuelles : {preview.chargesPostes.length} postes
      </div>
      <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
        {preview.chargesPostes.map(lockedRow)}
      </ul>
      <div style={{ ...muted, marginBottom: 14 }}>🔒 Ton seuil de rentabilité : combien vendre chaque mois pour te verser un salaire.</div>
      <Link href="/pricing" className="btn-primary" style={{ display: "inline-block" }}>
        Débloquer mon chiffrage avec Pro →
      </Link>
      <div style={{ ...muted, marginTop: 8 }}>Tout est déjà prêt : en passant à Pro, tu le vois tout de suite, et il rejoint ton PDF pour la banque.</div>
    </section>
  );
}

function MoneyTable({ lines, title, totalLabel }: { lines: MoneyLine[]; title: string; totalLabel: string }) {
  const total = sum(lines);
  return (
    <section className="panel" style={{ padding: "16px 18px", marginBottom: 12 }}>
      <h2 style={sectionTitle}>{title}</h2>
      <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
        {lines.map((l) => (
          <li key={l.poste} style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, background: "rgba(var(--tint-rgb), 0.04)" }}>
            <span style={{ fontSize: 13.5, flex: "1 1 220px" }}>
              {l.poste}
              {l.note ? <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{l.note}</span> : null}
            </span>
            <strong style={{ fontSize: 13.5, whiteSpace: "nowrap" }}>{range(l.min, l.max)}</strong>
          </li>
        ))}
      </ul>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)", fontSize: 14 }}>
        <span>{totalLabel}</span>
        <strong style={{ color: "var(--line)" }}>{range(total.min, total.max)}</strong>
      </div>
    </section>
  );
}

export function DeepPlanSpace({
  ideaId,
  projectTitle,
  initialDeep,
  initialPreview,
  level,
  tierName,
  rights,
  initialNextAt,
}: {
  ideaId: string;
  projectTitle: string;
  initialDeep: DeepPlan | null;
  initialPreview: DeepPlanPreview | null;
  level: TierLevel;
  tierName: string;
  rights: DeepRights;
  initialNextAt: string | null;
}) {
  const [deep, setDeep] = useState<DeepPlan | null>(initialDeep);
  const [preview, setPreview] = useState<DeepPlanPreview | null>(initialPreview);
  const [nextAt, setNextAt] = useState<string | null>(initialNextAt);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/plan/deep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ideaId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "La préparation a échoué, réessaie dans un instant.");
        if (data.nextAt) setNextAt(data.nextAt);
        return;
      }
      if (data.preview) {
        setPreview(data.preview);
        return;
      }
      setDeep(data.deep);
      setNextAt(new Date(Date.now() + rights.regenerateEveryDays * 86400000).toISOString());
    } catch {
      setMessage("La préparation a échoué, réessaie dans un instant.");
    } finally {
      setLoading(false);
    }
  }

  const adv = deep?.advanced;
  // Trésorerie cumulée : apport − budget de départ (milieu de fourchette) +
  // (chiffre d'affaires − charges) mois après mois.
  let cash: number[] = [];
  if (adv && deep) {
    const start = (adv.apport ?? 0) - (sum(deep.costing.budgetDepart).min + sum(deep.costing.budgetDepart).max) / 2;
    let running = start;
    cash = adv.previsionnel.map((m) => (running += m.ca - m.charges));
  }
  const maxBar = adv ? Math.max(1, ...adv.previsionnel.map((m) => Math.max(m.ca, m.charges))) : 1;

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "80px 20px 60px" }}>
      <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>
        Plan approfondi · {projectTitle}
      </div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Les chiffres et les démarches de ton projet</h1>
      <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, marginBottom: 20 }}>
        Ton plan de base te dit quoi faire. Ici, on passe au concret : combien ça coûte, à partir de quand ça devient
        rentable{level >= 2 ? ", sous quel statut te lancer et dans quel ordre faire tes démarches" : ""}.
      </p>

      {rights.available && (
        <div className="panel" style={{ padding: "16px 18px", marginBottom: 18, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>
            Forfait {tierName} : {rights.advanced ? "plan approfondi complet, écrit par Spark en version la plus puissante" : "le chiffrage de ton projet"}
            {deep ? <div style={muted}>Version du {new Date(deep.generatedAt).toLocaleDateString("fr-FR")}</div> : null}
            {nextAt ? <div style={muted}>Nouvelle version possible le {new Date(nextAt).toLocaleDateString("fr-FR")}</div> : null}
          </div>
          {!nextAt && (
            <button type="button" className="btn-primary" onClick={generate} disabled={loading} style={{ fontSize: 13 }}>
              {loading ? "Préparation en cours (1 à 2 min)…" : deep ? "Mettre à jour" : "Préparer mon plan approfondi"}
            </button>
          )}
          {message && <div style={{ width: "100%", fontSize: 13, color: "var(--text-soft)" }}>{message}</div>}
        </div>
      )}

      {/* Chiffrage (Pro et plus) */}
      {deep ? (
        <>
          <MoneyTable lines={deep.costing.budgetDepart} title="Budget de départ" totalLabel="Total estimé pour démarrer" />
          <MoneyTable lines={deep.costing.chargesMensuelles} title="Charges mensuelles" totalLabel="Total estimé par mois" />
          <section className="panel" style={{ padding: "16px 18px", marginBottom: 12 }}>
            <h2 style={sectionTitle}>Seuil de rentabilité</h2>
            <p style={{ fontSize: 14, lineHeight: 1.65, color: "var(--text-soft)", marginTop: 6 }}>{deep.costing.seuilRentabilite}</p>
            <div style={{ ...muted, marginTop: 10 }}>Hypothèses :</div>
            <ul style={{ listStyle: "disc", paddingLeft: 18, ...muted }}>
              {deep.costing.hypotheses.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        !rights.available && (
          <PreviewPanel preview={preview} loading={loading} message={message} onPrepare={generate} />
        )
      )}

      {/* Élite et VIP */}
      {adv ? (
        <>
          <section className="panel" style={{ padding: "16px 18px", marginBottom: 12 }}>
            <h2 style={sectionTitle}>Prévisionnel sur 12 mois</h2>
            <p style={muted}>
              Chiffre d&apos;affaires et charges estimés mois par mois{adv.apport !== null ? `, avec ton apport de ${eur(adv.apport)}` : ""}.
              La trésorerie part de ton apport moins le budget de départ (milieu de fourchette).
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 12 }}>
              {adv.previsionnel.map((m, i) => (
                <div key={m.mois} style={{ display: "grid", gridTemplateColumns: "52px 1fr auto", gap: 10, alignItems: "center", fontSize: 12.5 }}>
                  <span style={{ color: "var(--muted)" }}>Mois {m.mois}</span>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <div style={{ height: 7, borderRadius: 4, background: "var(--line)", width: `${(m.ca / maxBar) * 100}%` }} title={`Chiffre d'affaires ${eur(m.ca)}`} />
                    <div style={{ height: 7, borderRadius: 4, background: "rgba(var(--danger-rgb), 0.7)", width: `${(m.charges / maxBar) * 100}%` }} title={`Charges ${eur(m.charges)}`} />
                  </div>
                  <span style={{ whiteSpace: "nowrap", color: cash[i] < 0 ? "var(--danger-text)" : "var(--success)" }}>{eur(cash[i])}</span>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10, ...muted }}>
              <span><span style={{ color: "var(--line)" }}>■</span> Chiffre d&apos;affaires</span>
              <span><span style={{ color: "rgba(var(--danger-rgb), 0.9)" }}>■</span> Charges</span>
              <span>À droite : trésorerie en fin de mois</span>
            </div>
            <div style={{ ...muted, marginTop: 10 }}>Hypothèses :</div>
            <ul style={{ listStyle: "disc", paddingLeft: 18, ...muted }}>
              {adv.hypothesesPrevisionnel.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>

          <section className="panel" style={{ padding: "16px 18px", marginBottom: 12 }}>
            <h2 style={sectionTitle}>Statut juridique conseillé : {adv.statut.conseille}</h2>
            <p style={{ fontSize: 14, lineHeight: 1.65, color: "var(--text-soft)", marginTop: 6 }}>{adv.statut.pourquoi}</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 12 }}>
              {adv.statut.comparaison.map((s) => (
                <div key={s.statut} style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(var(--tint-rgb), 0.04)" }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 4 }}>{s.statut}</div>
                  <div style={{ fontSize: 12.5, color: "var(--success)", lineHeight: 1.5 }}>+ {s.pour}</div>
                  <div style={{ fontSize: 12.5, color: "var(--danger-text)", lineHeight: 1.5, marginTop: 4 }}>− {s.contre}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel" style={{ padding: "16px 18px", marginBottom: 12 }}>
            <h2 style={sectionTitle}>Tes démarches, dans l&apos;ordre</h2>
            <ol style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, marginTop: 10, counterReset: "step" }}>
              {adv.demarches.map((d, i) => (
                <li key={d.etape} style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(var(--tint-rgb), 0.04)" }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {i + 1}. {d.etape}
                  </div>
                  <div style={{ ...muted, marginTop: 2 }}>
                    Délai : {d.delai} · Coût : {d.cout} · Où : {d.ou}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : (
        level < 2 && (
          <>
            <Locked title="Prévisionnel sur 12 mois" text="Ton chiffre d'affaires, tes charges et ta trésorerie mois par mois, pour savoir quand tu deviens rentable." from="Élite (97 €)" />
            <Locked title="Statut juridique conseillé" text="Micro-entreprise, EURL, SASU… lequel te convient, comparé aux autres, pour ton profil." from="Élite (97 €)" />
            <Locked title="Tes démarches dans l'ordre" text="Chaque formalité dans le bon ordre, avec son délai, son coût et où la faire." from="Élite (97 €)" />
          </>
        )
      )}

      {deep && (
        <p style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 10, lineHeight: 1.6 }}>
          Tous les montants sont des estimations construites à partir de tes réponses, pas des devis. Le statut conseillé
          est une orientation. Vérifie le tout avec des devis, un expert-comptable et les sites officiels
          (formalites.entreprises.gouv.fr, urssaf.fr) avant de t&apos;engager.
        </p>
      )}

      {level < 2 && (
        <Link href="/sur-mesure" className="btn-secondary" style={{ fontSize: 13, display: "inline-block", marginTop: 14 }}>
          Voir les forfaits →
        </Link>
      )}
    </div>
  );
}
