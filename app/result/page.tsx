"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MindMap } from "@/components/MindMap";
import { AnimatedScore } from "@/components/AnimatedScore";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { recommendPlan } from "@/lib/recommend-plan";

export default function ResultPage() {
  const router = useRouter();
  const [schema, setSchema] = useState<SchemaResult | null>(null);
  const [verdict, setVerdict] = useState("");
  const [rawInput, setRawInput] = useState("");
  const [verdictOpen, setVerdictOpen] = useState(true);

  useEffect(() => {
    const raw = sessionStorage.getItem("spark_pending_schema");
    if (!raw) {
      router.push("/");
      return;
    }
    const parsed = JSON.parse(raw);
    setSchema(parsed.schema);
    if (parsed.verdict) setVerdict(parsed.verdict);
    if (typeof parsed.rawInput === "string") setRawInput(parsed.rawInput);
    // Sur un écran étroit, le panneau d'avis démarre replié pour ne pas
    // cacher la carte mentale ni le panneau « Analyse en direct ».
    if (window.innerWidth < 1000) setVerdictOpen(false);
  }, [router]);

  const recommendation = recommendPlan({ rawInput, overallScore: schema?.overallScore });

  function handleSchemaChange(updated: SchemaResult) {
    setSchema(updated);
    const raw = sessionStorage.getItem("spark_pending_schema");
    if (raw) {
      const parsed = JSON.parse(raw);
      sessionStorage.setItem(
        "spark_pending_schema",
        JSON.stringify({ ...parsed, schema: updated })
      );
    }
  }

  function handleVoirPlus() {
    router.push("/signup");
  }

  if (!schema) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--muted)" }}>
        Chargement...
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <MindMap
        schema={schema}
        onSchemaChange={handleSchemaChange}
        freeMode
        onVoirPlus={handleVoirPlus}
      />

      {/* Verdict honnête et personnalisé (voir generateVerdict), affiché dès
          que le schéma arrive — AVANT l'inscription, à la demande de
          Raphaël, pas plus tard sur /welcome. Repliable pour ne pas gêner
          la lecture du schéma en dessous, à gauche pour ne pas chevaucher
          le panneau "Analyse en direct" de MindMap (fixé à droite). */}
      {/* Panneau « Avis Spark Idea » : verdict honnête + forfait conseillé
          pour CE projet (lib/recommend-plan.ts, règles explicables). */}
      {(
        <div
          className="panel"
          style={{
            position: "fixed",
            top: 16,
            left: 16,
            zIndex: 15,
            width: verdictOpen ? "min(360px, calc(100vw - 32px))" : "auto",
            maxHeight: "calc(100vh - 110px)",
            overflowY: verdictOpen ? "auto" : "visible",
            padding: 14,
            borderColor: scoreColor(schema.overallScore),
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              cursor: "pointer",
              marginBottom: verdictOpen ? 8 : 0,
            }}
            onClick={() => setVerdictOpen((v) => !v)}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: scoreColor(schema.overallScore),
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: 10,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  color: scoreColor(schema.overallScore),
                  fontWeight: 600,
                }}
              >
                Avis Spark Idea — <AnimatedScore value={schema.overallScore} />/10
              </span>
            </div>
            <span style={{ fontSize: 11, color: "var(--muted)" }}>{verdictOpen ? "▲" : "▼"}</span>
          </div>
          {verdictOpen && verdict && (
            <div style={{ fontSize: 12.5, lineHeight: 1.6, color: "#cbd5e1", maxHeight: 200, overflowY: "auto", whiteSpace: "pre-wrap" }}>
              {verdict}
            </div>
          )}
          {verdictOpen && (
            <div style={{ borderTop: "1px solid var(--border)", marginTop: 12, paddingTop: 12 }}>
              <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--line)", fontWeight: 600, marginBottom: 6 }}>
                Le forfait qu&apos;on te conseille : {recommendation.planName}
              </div>
              <div style={{ fontSize: 12.5, lineHeight: 1.55, color: "#cbd5e1", marginBottom: 8 }}>{recommendation.why}</div>
              <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 5, marginBottom: 12 }}>
                {recommendation.gains.map((g) => (
                  <li key={g} style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.45, paddingLeft: 16, position: "relative" }}>
                    <span style={{ position: "absolute", left: 0, color: "var(--line)" }}>✓</span>
                    {g}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={handleVoirPlus} className="btn-primary" style={{ width: "100%" }}>
                Commencer mon essai gratuit (7 jours) →
              </button>
              <div style={{ fontSize: 11, color: "var(--muted)", textAlign: "center", marginTop: 6 }}>
                Sans carte bancaire.{" "}
                <a href="/pricing" style={{ color: "var(--line)" }}>
                  Comparer les forfaits
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Vert / orange / rouge selon le score global — lisible en un coup d'œil
// avant même de lire le texte du verdict.
function scoreColor(score: number): string {
  if (score >= 7) return "var(--success)";
  if (score >= 4.5) return "#f59e0b";
  return "var(--danger)";
}
