"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Panneau « Affine ton plan » : le visiteur voit déjà son plan ; l'IA lui pose
// les questions essentielles qui restent (4 au total avec celle de l'accueil),
// puis 2 choix où elle propose le meilleur. Depuis le 23/12, les réponses
// sont notées et le plan est redessiné UNE fois avec toutes (à la fin, ou
// quand le visiteur touche « Mettre à jour mon plan ») : le gratuit coûte
// beaucoup moins cher. On MONTRE que l'IA travaille pendant la mise à jour.

export type QaTurn = { question: string; answer: string; kind?: "open" | "choice" };
type NextQuestion = { kind: "open"; question: string } | { kind: "choice"; question: string; options: string[] };

export type RefineUpdate = {
  schema?: SchemaResult;
  sealed?: string | null;
  verdict?: string;
  qaHistory: QaTurn[];
  rawInput: string;
  done: boolean;
};

const TOTAL = 6; // 4 questions essentielles + 2 choix
const SKIPPED = "(question passée)";
// Le plan a déjà été redessiné une fois dans cette session (23/12).
const UPDATED = "spark_refine_updated";

const WORKING_STEPS = [
  "Je relis tes réponses…",
  "Je recalcule ton budget et tes priorités…",
  "Je réorganise tes étapes…",
  "Je vérifie les pièges à éviter…",
  "Je mets à jour mon avis…",
  "Presque fini…",
];

export function RefinePanel({
  idea,
  qaHistory,
  schema,
  sealed,
  narrow,
  onUpdate,
}: {
  idea: string;
  qaHistory: QaTurn[];
  schema: SchemaResult;
  sealed: string | null;
  narrow: boolean;
  onUpdate: (u: RefineUpdate) => void;
}) {
  const [next, setNext] = useState<NextQuestion | null>(null);
  const [phase, setPhase] = useState<"loading" | "asking" | "updating" | "done" | "error">("loading");
  const [answer, setAnswer] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [justUpdated, setJustUpdated] = useState(false);
  const started = useRef(false);
  const startCount = useRef(qaHistory.length);
  const [updatedOnce, setUpdatedOnce] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(UPDATED)) setUpdatedOnce(true);
    } catch {
      // navigation privée
    }
  }, []);

  const answered = qaHistory.length;
  const newAnswers = qaHistory.filter((t, i) => i >= startCount.current && t.answer !== SKIPPED).length;

  async function call(history: QaTurn[], extra: Record<string, unknown> = {}) {
    const res = await fetch("/api/refine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idea, qaHistory: history, schema, sealed, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  }

  function showNext(data: { next?: NextQuestion | null }) {
    if (data.next) {
      setNext(data.next);
      setPhase("asking");
    } else {
      setNext(null);
      setPhase("done");
    }
  }

  // Première question à l'ouverture du plan.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const { ok, data } = await call(qaHistory);
        if (!ok) throw new Error();
        showNext(data);
        if (!data.next) onUpdate({ qaHistory, rawInput: data.rawInput ?? idea, done: true });
      } catch {
        setPhase("error");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pendant que l'IA redessine le plan (environ une minute) : barre de
  // progression et messages, pour montrer qu'elle travaille.
  useEffect(() => {
    if (phase !== "updating") return;
    setProgress(0);
    setStepIndex(0);
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      setProgress(Math.min(95, Math.round(100 * (1 - Math.exp(-elapsed / 30)))));
      setStepIndex(Math.min(WORKING_STEPS.length - 1, Math.floor(elapsed / 12)));
    }, 400);
    return () => clearInterval(timer);
  }, [phase]);

  // Le plan redessiné une seule fois, avec toutes les réponses.
  async function updatePlan(history: QaTurn[]) {
    if (updatedOnce) {
      setNext(null);
      setPhase("done");
      return;
    }
    setNotice(null);
    setPhase("updating");
    try {
      const { ok, data } = await call(history, { update: true });
      if (!ok) {
        setPhase(next ? "asking" : "done");
        setNotice(data.error ?? "Spark n'a pas pu mettre à jour ton plan, réessaie.");
        return;
      }
      setProgress(100);
      setUpdatedOnce(true);
      try {
        sessionStorage.setItem(UPDATED, "1");
      } catch {
        // rien
      }
      onUpdate({ schema: data.schema, sealed: data.sealed ?? null, verdict: data.verdict, qaHistory: data.qaHistory, rawInput: data.rawInput, done: true });
      setJustUpdated(true);
      setTimeout(() => setJustUpdated(false), 4000);
      setNext(null);
      setPhase("done");
    } catch {
      setPhase(next ? "asking" : "done");
      setNotice("Connexion perdue, réessaie.");
    }
  }

  async function send(value: string) {
    if (!next || !value.trim()) return;
    const turn: QaTurn = { question: next.question, answer: value.trim().slice(0, 1000), kind: next.kind };
    setNotice(null);
    setPhase("loading");
    try {
      const { ok, data } = await call(qaHistory, { answer: turn });
      if (!ok) {
        setPhase("asking");
        setNotice(data.error ?? "Spark n'a pas pu noter ta réponse, réessaie.");
        return;
      }
      if (data.clarityError) {
        setPhase("asking");
        setNotice(data.clarityError);
        return;
      }
      setAnswer("");
      onUpdate({ qaHistory: data.qaHistory, rawInput: data.rawInput, done: false });
      // Plus de question : on met le plan à jour avec toutes les réponses.
      if (!data.next) await updatePlan(data.qaHistory);
      else showNext(data);
    } catch {
      setPhase("asking");
      setNotice("Connexion perdue, réessaie.");
    }
  }

  // « Passer » : on garde la trace de la question et on passe à la suivante,
  // sans redessiner le plan.
  async function skip() {
    if (!next) return;
    const history: QaTurn[] = [...qaHistory, { question: next.question, answer: SKIPPED, kind: next.kind }];
    setNotice(null);
    setPhase("loading");
    try {
      const { ok, data } = await call(history);
      if (!ok) throw new Error();
      onUpdate({ qaHistory: history, rawInput: data.rawInput ?? idea, done: !data.next && newAnswers === 0 });
      setAnswer("");
      if (!data.next && newAnswers > 0) await updatePlan(history);
      else showNext(data);
    } catch {
      setPhase("asking");
      setNotice("Connexion perdue, réessaie.");
    }
  }

  if (phase === "error") return null;

  const box: CSSProperties = narrow
    ? { position: "fixed", left: 12, right: 12, bottom: 64, zIndex: 18, padding: "14px 16px" }
    : { position: "fixed", top: 72, right: 16, zIndex: 18, width: 350, padding: "18px 18px 16px" };

  return (
    <div className="panel" style={{ ...box, borderRadius: 18, borderColor: "rgba(var(--line-rgb), 0.35)", boxShadow: "0 24px 60px rgba(0,0,0,0.5)" }}>
      {/* En-tête : titre, progression, replier */}
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }}
        aria-expanded={!collapsed}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>{phase === "done" ? "Ton plan est sur mesure" : "Affine ton plan"}</span>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>{collapsed ? "Afficher ▴" : "Réduire ▾"}</span>
        </div>
        <div style={{ display: "flex", gap: 4, marginTop: 10 }}>
          {Array.from({ length: TOTAL }).map((_, i) => (
            <span
              key={i}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 999,
                background: i < answered ? "linear-gradient(90deg, var(--line), var(--line2))" : i === answered && phase !== "done" ? "rgba(var(--line-rgb), 0.35)" : "rgba(var(--tint-rgb), 0.08)",
              }}
            />
          ))}
        </div>
      </button>

      {!collapsed && (
        <div style={{ marginTop: 14 }}>
          {justUpdated && <div style={{ fontSize: 12.5, color: "var(--success)", marginBottom: 10 }}>Ton plan a été mis à jour avec tes réponses.</div>}

          {phase === "loading" && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, color: "var(--text-soft)" }}>
              <span className="spark-spinner" />
              Spark prépare la question suivante...
            </div>
          )}

          {phase === "updating" && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
                <span className="spark-spinner" />
                Spark met à jour ton plan
              </div>
              <div style={{ fontSize: 13, color: "var(--text-soft)", marginBottom: 10 }}>{WORKING_STEPS[stepIndex]}</div>
              <div style={{ height: 5, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.08)", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${progress}%`, background: "linear-gradient(90deg, var(--line), var(--line2))", transition: "width 0.4s ease" }} />
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 8 }}>Environ une minute : tu peux lire ton plan en attendant.</div>
            </div>
          )}

          {phase === "asking" && next && (
            <div>
              <div style={{ fontSize: 11, color: "var(--line)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>
                {next.kind === "choice" ? "Spark te propose" : `Question ${Math.min(answered + 1, TOTAL)} sur ${TOTAL}`}
              </div>
              <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45, marginBottom: 12 }}>{next.question}</div>

              {next.kind === "choice" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {next.options.map((o, i) => {
                    const recommended = i === 0;
                    const label = o.replace(/\s*\(conseillé\)\s*$/i, "");
                    return (
                      <button
                        key={o}
                        type="button"
                        onClick={() => send(o)}
                        style={{
                          all: "unset",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 10,
                          padding: "11px 12px",
                          borderRadius: 12,
                          border: recommended ? "1px solid rgba(var(--line-rgb), 0.55)" : "1px solid var(--border)",
                          background: recommended ? "rgba(var(--line-rgb), 0.07)" : "rgba(var(--tint-rgb), 0.03)",
                          fontSize: 13.5,
                          lineHeight: 1.4,
                        }}
                      >
                        <span style={{ width: 14, height: 14, borderRadius: "50%", border: "2px solid var(--line)", flexShrink: 0, marginTop: 2 }} />
                        <span style={{ flex: 1 }}>
                          {label}
                          {recommended && (
                            <span style={{ display: "inline-block", marginLeft: 8, fontSize: 10.5, fontWeight: 700, color: "var(--on-accent)", background: "var(--line)", borderRadius: 999, padding: "1px 7px", verticalAlign: "middle" }}>
                              Conseillé
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(answer);
                  }}
                >
                  <textarea
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        send(answer);
                      }
                    }}
                    rows={2}
                    maxLength={1000}
                    placeholder="Ta réponse, en quelques mots…"
                    style={{
                      width: "100%",
                      resize: "none",
                      padding: "10px 12px",
                      borderRadius: 12,
                      border: "1px solid var(--border)",
                      background: "rgba(var(--tint-rgb), 0.04)",
                      color: "inherit",
                      fontSize: 14,
                      fontFamily: "inherit",
                      outline: "none",
                    }}
                  />
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button type="button" onClick={skip} className="btn-secondary" style={{ fontSize: 13 }}>
                      Passer
                    </button>
                    <button type="submit" className="btn-primary" disabled={!answer.trim()} style={{ flex: 1, fontSize: 13.5 }}>
                      Valider →
                    </button>
                  </div>
                </form>
              )}
              {notice && <div style={{ fontSize: 12.5, color: "var(--danger-text)", marginTop: 10 }}>{notice}</div>}
              {newAnswers > 0 && !updatedOnce && (
                <button type="button" onClick={() => updatePlan(qaHistory)} className="btn-secondary" style={{ width: "100%", marginTop: 10, fontSize: 13 }}>
                  Mettre à jour mon plan maintenant
                </button>
              )}
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 8 }}>
                {updatedOnce ? "Ton plan est déjà à jour. Tes réponses suivantes serviront dans ton espace." : "Ton plan se met à jour une fois, avec toutes tes réponses."}
              </div>
            </div>
          )}

          {phase === "done" && (
            <div style={{ fontSize: 13.5, color: "var(--text-soft)", lineHeight: 1.55 }}>
              Ton plan est construit sur tes réponses. Inscris-toi pour débloquer toutes les étapes détaillées, ta concurrence
              réelle et Spark.
            </div>
          )}
        </div>
      )}

      <style>{`.spark-spinner{width:14px;height:14px;border-radius:50%;border:2px solid rgba(var(--line-rgb), .25);border-top-color:var(--line);display:inline-block;animation:spark-spin .8s linear infinite;flex-shrink:0}@keyframes spark-spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
