"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Panneau « Affine ton plan » (décidé avec Raphaël le 05/12) : le visiteur
// voit déjà son plan ; l'IA lui pose les questions essentielles qui restent
// (4 au total avec celle de l'accueil), puis 2 QCM où elle propose le meilleur
// choix. Chaque réponse redessine le plan (voir /api/refine), et on MONTRE que
// l'IA travaille pendant ce temps.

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

const ESSENTIAL_MAX = 4;
const CHOICE_MAX = 2;

const WORKING_STEPS = [
  "Je relis tes réponses…",
  "Je recalcule ton budget et tes priorités…",
  "Je réorganise tes étapes…",
  "Je vérifie les pièges à éviter…",
  "Je mets à jour ton avis…",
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
  const [clarityError, setClarityError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [justUpdated, setJustUpdated] = useState(false);
  const started = useRef(false);

  const essentialAsked = qaHistory.filter((t) => t.kind !== "choice").length;
  const choicesAsked = qaHistory.filter((t) => t.kind === "choice").length;

  async function call(body: Record<string, unknown>) {
    const res = await fetch("/api/refine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idea, qaHistory, schema, sealed, ...body }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  }

  // Première question à l'ouverture du plan.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const { ok, data } = await call({});
        if (!ok) throw new Error(data.error);
        if (data.next) {
          setNext(data.next);
          setPhase("asking");
        } else {
          setPhase("done");
          onUpdate({ qaHistory, rawInput: data.rawInput ?? idea, done: true });
        }
      } catch {
        setPhase("error");
        setError("Les questions d'affinage sont indisponibles pour le moment.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Barre de progression et messages pendant que l'IA redessine le plan
  // (environ une minute) : on montre qu'elle travaille.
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

  async function send(value: string) {
    if (!next || !value.trim()) return;
    const turn: QaTurn = { question: next.question, answer: value.trim().slice(0, 1000), kind: next.kind };
    setClarityError(null);
    setError(null);
    setPhase("updating");
    try {
      const { ok, data } = await call({ answer: turn });
      if (!ok) {
        setPhase("asking");
        setError(data.error ?? "L'IA n'a pas pu mettre à jour ton plan, réessaie.");
        return;
      }
      if (data.clarityError) {
        setPhase("asking");
        setClarityError(data.clarityError);
        return;
      }
      setProgress(100);
      setAnswer("");
      onUpdate({
        schema: data.schema,
        sealed: data.sealed ?? null,
        verdict: data.verdict,
        qaHistory: data.qaHistory,
        rawInput: data.rawInput,
        done: !data.next,
      });
      setJustUpdated(true);
      setTimeout(() => setJustUpdated(false), 4000);
      if (data.next) {
        setNext(data.next);
        setPhase("asking");
      } else {
        setNext(null);
        setPhase("done");
      }
    } catch {
      setPhase("asking");
      setError("Connexion perdue, réessaie.");
    }
  }

  const counter =
    next?.kind === "choice"
      ? `Choix ${Math.min(choicesAsked + 1, CHOICE_MAX)} sur ${CHOICE_MAX}`
      : `Question ${Math.min(essentialAsked + 1, ESSENTIAL_MAX)} sur ${ESSENTIAL_MAX}`;

  const box: CSSProperties = narrow
    ? { position: "fixed", left: 12, right: 12, bottom: 12, zIndex: 18, padding: 14, maxHeight: "55vh", overflowY: "auto" }
    : { position: "fixed", top: 72, right: 16, zIndex: 18, width: 360, padding: 16, maxHeight: "calc(100vh - 100px)", overflowY: "auto" };

  if (phase === "error") return null;

  return (
    <div className="panel" style={{ ...box, borderColor: "rgba(34,211,238,0.45)", boxShadow: "0 20px 50px rgba(0,0,0,0.45)" }}>
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        style={{ all: "unset", cursor: "pointer", display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", gap: 10 }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: phase === "done" ? "var(--success)" : "var(--line)",
              boxShadow: phase === "updating" || phase === "loading" ? "0 0 0 4px rgba(34,211,238,0.2)" : "none",
              animation: phase === "updating" || phase === "loading" ? "pulse 1.2s ease-in-out infinite" : "none",
            }}
          />
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--line)" }}>
            {phase === "done" ? "Ton plan est affiné" : "Affine ton plan"}
          </span>
        </span>
        <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
          {phase === "asking" ? counter : ""} {collapsed ? "▲" : "▼"}
        </span>
      </button>

      {!collapsed && (
        <div style={{ marginTop: 12 }}>
          {justUpdated && (
            <div style={{ fontSize: 12.5, color: "var(--success)", marginBottom: 10 }}>✓ Ton plan vient d&apos;être mis à jour avec ta réponse.</div>
          )}

          {phase === "loading" && <div style={{ fontSize: 13.5, color: "#cbd5e1" }}>L&apos;IA prépare sa question…</div>}

          {phase === "updating" && (
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>L&apos;IA met à jour ton plan</div>
              <div style={{ fontSize: 13, color: "#cbd5e1", marginBottom: 10, minHeight: 18 }}>{WORKING_STEPS[stepIndex]}</div>
              <div style={{ height: 6, borderRadius: 4, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${progress}%`,
                    background: "linear-gradient(90deg, #22d3ee, #a855f7)",
                    transition: "width 0.4s ease",
                  }}
                />
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 8 }}>Environ une minute. Tu peux lire ton plan pendant ce temps.</div>
            </div>
          )}

          {phase === "asking" && next && (
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 600, lineHeight: 1.5, marginBottom: 12 }}>{next.question}</div>
              {next.kind === "choice" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {next.options.map((o, i) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => send(o)}
                      className={i === 0 ? "btn-primary" : "btn-secondary"}
                      style={{ textAlign: "left", fontSize: 13, lineHeight: 1.4, padding: "10px 12px", whiteSpace: "normal" }}
                    >
                      {o}
                    </button>
                  ))}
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
                    rows={3}
                    maxLength={1000}
                    placeholder="Ta réponse, en quelques mots…"
                    style={{
                      width: "100%",
                      resize: "vertical",
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--border)",
                      background: "rgba(255,255,255,0.04)",
                      color: "inherit",
                      fontSize: 13.5,
                      fontFamily: "inherit",
                    }}
                  />
                  <button type="submit" className="btn-primary" disabled={!answer.trim()} style={{ width: "100%", marginTop: 8 }}>
                    Mettre à jour mon plan →
                  </button>
                </form>
              )}
              {clarityError && <div style={{ fontSize: 12.5, color: "#fca5a5", marginTop: 8 }}>{clarityError}</div>}
              {error && <div style={{ fontSize: 12.5, color: "#fca5a5", marginTop: 8 }}>{error}</div>}
            </div>
          )}

          {phase === "done" && (
            <div style={{ fontSize: 13.5, color: "#cbd5e1", lineHeight: 1.55 }}>
              Ton plan est construit sur tes réponses. Inscris-toi pour débloquer toutes les étapes détaillées, ta concurrence
              réelle et ton IA personnelle.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
