import Link from "next/link";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Après une résiliation : le client garde la LECTURE de son plan (c'est son
// travail, il le retrouve s'il revient), mais tout ce qui le fait avancer est
// en pause — IA personnelle, actions, actus, veille, modifications. Décidé le
// 29/11 avec Raphaël : on peut partir librement, mais on perd l'aide.

const ORDER: Record<string, number> = { todo: 0, win: 1, risk: 2 };
const LABEL: Record<string, string> = { todo: "À faire", win: "Opportunité", risk: "Point de vigilance" };
const COLOR: Record<string, string> = { todo: "var(--line)", win: "var(--success)", risk: "var(--danger)" };

export const PAUSED_FEATURES = [
  "Spark, qui connaît ton projet et répond à tes questions",
  "Tes actions du jour, pour avancer étape par étape",
  "Les actus et règles officielles qui concernent ton entreprise",
  "La veille de ta concurrence et ton espace Concurrence",
  "La modification de ton plan et l'export PDF",
];

export function ReadOnlyPlan({ schema, projectTitle }: { schema: SchemaResult; projectTitle: string }) {
  const nodes = [...schema.nodes].sort((a, b) => (ORDER[a.type] ?? 9) - (ORDER[b.type] ?? 9));
  let step = 0;

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "80px 20px 60px" }}>
      <div
        className="panel"
        style={{ padding: "18px 20px", marginBottom: 24, border: "1px solid rgba(var(--warning-rgb), 0.45)", background: "rgba(var(--warning-rgb), 0.07)" }}
      >
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>Ton abonnement est terminé : ton plan reste ici, en lecture seule</div>
        <p style={{ fontSize: 13, color: "var(--text-soft)", lineHeight: 1.6, marginBottom: 8 }}>En pause jusqu&apos;à ton retour :</p>
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 4, marginBottom: 14 }}>
          {PAUSED_FEATURES.map((f) => (
            <li key={f} style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
              ⏸ {f}
            </li>
          ))}
        </ul>
        <Link href="/pricing" className="btn-primary" style={{ display: "inline-block" }}>
          Reprendre mon abonnement →
        </Link>
      </div>

      <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>
        Mon plan (lecture seule)
      </div>
      <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 6 }}>{projectTitle}</h1>
      <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 22 }}>
        Note globale : {String(schema.overallScore).replace(".", ",")}/10
      </div>

      {nodes.map((n) => {
        const isTodo = n.type === "todo";
        if (isTodo) step += 1;
        return (
          <div key={n.id} className="panel" style={{ padding: "16px 18px", marginBottom: 12, borderLeft: `3px solid ${COLOR[n.type] ?? "var(--border)"}` }}>
            <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.08em", color: COLOR[n.type] ?? "var(--muted)", marginBottom: 6 }}>
              {isTodo ? `Étape ${step} · ` : ""}
              {LABEL[n.type] ?? ""}
            </div>
            <h2 style={{ fontSize: 16.5, fontWeight: 600, marginBottom: 6 }}>{n.label}</h2>
            <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: n.detail ? 8 : 0 }}>{n.comment}</p>
            {n.detail ? <p style={{ fontSize: 14, color: "var(--text-soft)", lineHeight: 1.7, whiteSpace: "pre-line" }}>{n.detail}</p> : null}
          </div>
        );
      })}
    </div>
  );
}
