"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MindMap } from "@/components/MindMap";
import { AnimatedScore } from "@/components/AnimatedScore";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { recommendPlan } from "@/lib/recommend-plan";
import { MarketPanel } from "@/components/MarketPanel";
import type { WithMarket } from "@/lib/market-types";
import { RefinePanel, type QaTurn, type RefineUpdate } from "@/components/RefinePanel";
import { FreeShowcase } from "@/components/FreeShowcase";
import { useSiteLang } from "@/components/LangProvider";

export default function ResultPage() {
  const router = useRouter();
  const en = useSiteLang() === "en";
  const [schema, setSchema] = useState<SchemaResult | null>(null);
  const [verdict, setVerdict] = useState("");
  const [rawInput, setRawInput] = useState("");
  const [verdictOpen, setVerdictOpen] = useState(true);
  // Vue « Mon plan » : la même analyse présentée en liste lisible (ce qu'un
  // créateur veut pouvoir lire et suivre), en plus de la carte mentale.
  const [listView, setListView] = useState(false);
  // Affinage sur le plan (RefinePanel) : idée de départ, questions déjà
  // posées, enveloppe scellée du plan complet, et prénom donné à l'accueil.
  const [idea, setIdea] = useState("");
  const [qaHistory, setQaHistory] = useState<QaTurn[]>([]);
  const [sealed, setSealed] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [refineDone, setRefineDone] = useState(false);
  const [narrow, setNarrow] = useState(false);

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
    setIdea(typeof parsed.idea === "string" && parsed.idea ? parsed.idea : typeof parsed.rawInput === "string" ? parsed.rawInput.slice(0, 500) : "");
    setQaHistory(Array.isArray(parsed.qaHistory) ? parsed.qaHistory : []);
    setSealed(typeof parsed.sealed === "string" ? parsed.sealed : null);
    setName(typeof parsed.name === "string" ? parsed.name.trim().slice(0, 20) : "");
    setRefineDone(parsed.refineDone === true);
    // Sur un écran étroit, le panneau d'avis démarre replié pour ne pas
    // cacher le plan.
    if (window.innerWidth < 1000) setVerdictOpen(false);
    const onResize = () => setNarrow(window.innerWidth < 700);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [router]);

  // Chaque réponse d'affinage redessine le plan : on le garde en mémoire de
  // session (rien en base avant l'inscription), avec les réponses, pour que
  // l'inscription reprenne le plan à jour.
  function handleRefine(u: RefineUpdate) {
    if (u.schema) setSchema(u.schema);
    if (u.sealed !== undefined) setSealed(u.sealed);
    if (u.verdict) setVerdict(u.verdict);
    setQaHistory(u.qaHistory);
    setRawInput(u.rawInput);
    const raw = sessionStorage.getItem("spark_pending_schema");
    const parsed = raw ? JSON.parse(raw) : {};
    sessionStorage.setItem(
      "spark_pending_schema",
      JSON.stringify({
        ...parsed,
        ...(u.schema ? { schema: u.schema } : {}),
        ...(u.sealed !== undefined ? { sealed: u.sealed } : {}),
        ...(u.verdict ? { verdict: u.verdict } : {}),
        qaHistory: u.qaHistory,
        rawInput: u.rawInput,
        refineDone: u.done,
      })
    );
  }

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

  // Déjà connecté (abonné qui a payé avant de décrire son projet) : pas
  // besoin de recréer un compte, on enregistre le projet directement.
  async function handleVoirPlus() {
    try {
      const res = await fetch("/api/auth/me");
      const data = (await res.json().catch(() => ({}))) as { loggedIn?: boolean };
      if (data.loggedIn) {
        router.push("/welcome");
        return;
      }
    } catch {
      // Parcours normal.
    }
    router.push("/signup");
  }

  if (!schema) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--muted)" }}>
        {en ? "Loading..." : "Chargement..."}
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
        rightInset={!!idea && !refineDone ? 366 : 0}
      />

      {/* Inscription, en haut à droite, au prénom du visiteur s'il l'a donné. */}
      <button
        type="button"
        onClick={handleVoirPlus}
        className="btn-primary"
        style={{
          position: "fixed",
          top: 16,
          right: 16,
          zIndex: 19,
          maxWidth: narrow ? "calc(50vw - 24px)" : 320,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          fontSize: narrow ? 12.5 : 13.5,
        }}
      >
        {en ? (name ? `Sign up, ${name} →` : "Sign up →") : name ? `Inscris-toi, ${name} →` : "Inscris-toi →"}
      </button>

      {/* Affinage du plan : questions essentielles puis QCM (RefinePanel). */}
      {idea && !refineDone && (
        <RefinePanel idea={idea} qaHistory={qaHistory} schema={schema} sealed={sealed} narrow={narrow} onUpdate={handleRefine} />
      )}

      {/* Raccourcis rangés sur UNE ligne, en bas (comme avant, demandé par
          Raphaël). Sur téléphone, le panneau d'affinage se place juste au-dessus. */}
      <div
        style={{
          position: "fixed",
          left: 12,
          right: 12,
          bottom: narrow ? 12 : 16,
          zIndex: 16,
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          justifyContent: "center",
          pointerEvents: "none",
        }}
      >
        <button
          type="button"
          onClick={() => setListView(true)}
          className="btn-secondary"
          style={{ borderRadius: 999, fontSize: 12.5, whiteSpace: "nowrap", pointerEvents: "auto" }}
        >
          {en ? "Read my plan" : "Lire mon plan"}
        </button>
        <MarketPanel
          market={(schema as SchemaResult & WithMarket).market}
          onUnlock={handleVoirPlus}
          compact
          buttonStyle={{ whiteSpace: "nowrap", pointerEvents: "auto" }}
        />
        <FreeShowcase
          schema={schema}
          market={(schema as SchemaResult & WithMarket).market}
          onUnlock={handleVoirPlus}
          buttonStyle={{ whiteSpace: "nowrap", pointerEvents: "auto", borderColor: "rgba(var(--line-rgb), 0.55)" }}
        />
      </div>

      {listView && <PlanListView schema={schema} onClose={() => setListView(false)} onUnlock={handleVoirPlus} />}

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
                {en ? (narrow ? "Verdict" : "Spark Idea verdict") : narrow ? "Avis" : "Avis Spark Idea"} — <AnimatedScore value={schema.overallScore} />/10
              </span>
            </div>
            <span style={{ fontSize: 11, color: "var(--muted)" }}>{verdictOpen ? "▲" : "▼"}</span>
          </div>
          {verdictOpen && verdict && (
            <div style={{ fontSize: 12.5, lineHeight: 1.6, color: "var(--text-soft)", maxHeight: 200, overflowY: "auto", whiteSpace: "pre-wrap" }}>
              {verdict}
            </div>
          )}
          {verdictOpen && (
            <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 8, lineHeight: 1.5 }}>
              {en
                ? "These amounts are estimates: check them with quotes and an accountant before committing."
                : "Les montants sont des estimations : vérifie-les avec des devis et un expert-comptable avant de t'engager."}
            </div>
          )}
          {verdictOpen && (
            <div style={{ borderTop: "1px solid var(--border)", marginTop: 12, paddingTop: 12 }}>
              <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--line)", fontWeight: 600, marginBottom: 6 }}>
                {en ? `The plan we recommend: ${recommendation.planName}` : `Le forfait qu'on te conseille : ${recommendation.planName}`}
              </div>
              <div style={{ fontSize: 12.5, lineHeight: 1.55, color: "var(--text-soft)", marginBottom: 8 }}>{recommendation.why}</div>
              <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 5, marginBottom: 12 }}>
                {recommendation.gains.map((g) => (
                  <li key={g} style={{ fontSize: 12, color: "var(--text-soft)", lineHeight: 1.45, paddingLeft: 16, position: "relative" }}>
                    <span style={{ position: "absolute", left: 0, color: "var(--line)" }}>✓</span>
                    {g}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={handleVoirPlus} className="btn-primary" style={{ width: "100%" }}>
                {en ? "Start my free trial (4 days) →" : "Commencer mon essai gratuit (4 jours) →"}
              </button>
              <div style={{ fontSize: 11, color: "var(--muted)", textAlign: "center", marginTop: 6 }}>
                {en ? "No credit card." : "Sans carte bancaire."}{" "}
                <a href="/pricing" style={{ color: "var(--line)" }}>
                  {en ? "Compare plans" : "Comparer les forfaits"}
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
  if (score >= 4.5) return "var(--warning)";
  return "var(--danger)";
}

// Vue « Mon plan » : l'analyse présentée comme un plan qu'on lit de haut en
// bas — d'abord ce qu'il faut faire, puis les opportunités, puis les points
// de vigilance. Les fiches verrouillées (résultat gratuit) montrent leur
// première étape et un rappel de ce qui est déjà prêt derrière.
const TYPE_ORDER: Record<string, number> = { todo: 0, win: 1, risk: 2 };
const TYPE_LABEL: Record<string, string> = { todo: "À faire", win: "Opportunité", risk: "Point de vigilance" };
const TYPE_LABEL_EN: Record<string, string> = { todo: "To do", win: "Opportunity", risk: "Watch point" };
const TYPE_COLOR: Record<string, string> = { todo: "var(--line)", win: "var(--success)", risk: "var(--danger)" };

function PlanListView({
  schema,
  onClose,
  onUnlock,
}: {
  schema: SchemaResult;
  onClose: () => void;
  onUnlock: () => void;
}) {
  const en = useSiteLang() === "en";
  const nodes = [...schema.nodes].sort((a, b) => (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9));
  const lockedCount = nodes.filter((n) => n.locked).length;
  let todoIndex = 0;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        background: "var(--bg)",
        overflowY: "auto",
        padding: "24px 20px 60px",
      }}
    >
      <div style={{ maxWidth: 720, margin: "0 auto" }}>
        <button type="button" onClick={onClose} className="btn-secondary" style={{ marginBottom: 22 }}>
          {en ? "← Back to the map" : "← Revenir à la carte"}
        </button>
        <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>
          {en ? "My plan" : "Mon plan"}
        </div>
        <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 6 }}>{schema.projectTitle}</h1>
        <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 24 }}>
          {en
            ? `Overall score: ${String(schema.overallScore).replace(".", ",")}/10 · ${nodes.length} cards`
            : `Note globale : ${String(schema.overallScore).replace(".", ",")}/10 · ${nodes.length} fiches`}
        </div>

        {nodes.map((n) => {
          const isTodo = n.type === "todo";
          if (isTodo) todoIndex += 1;
          return (
            <div key={n.id} className="panel" style={{ padding: "18px 20px", marginBottom: 12, borderLeft: `3px solid ${TYPE_COLOR[n.type] ?? "var(--border)"}` }}>
              <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.08em", color: TYPE_COLOR[n.type] ?? "var(--muted)", marginBottom: 6 }}>
                {isTodo ? (en ? `Step ${todoIndex} · ` : `Étape ${todoIndex} · `) : ""}
                {(en ? TYPE_LABEL_EN : TYPE_LABEL)[n.type] ?? ""}
              </div>
              <h2 style={{ fontSize: 17, fontWeight: 600, marginBottom: 6 }}>{n.label}</h2>
              <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: 10 }}>{n.comment}</p>
              {n.detail && (
                <p style={{ fontSize: 14, color: "var(--text-soft)", lineHeight: 1.7, whiteSpace: "pre-line" }}>{n.detail}</p>
              )}
              {n.locked && (
                <div style={{ fontSize: 12.5, color: "var(--line)", marginTop: 10 }}>
                  {" "}
                  {n.lockedSteps && n.lockedSteps > 0
                    ? en
                      ? `${n.lockedSteps} step${n.lockedSteps > 1 ? "s" : ""} already ready${n.lockedLinks ? ` · ${n.lockedLinks} official link${n.lockedLinks > 1 ? "s" : ""}` : ""}`
                      : `${n.lockedSteps} étape${n.lockedSteps > 1 ? "s" : ""} déjà prête${n.lockedSteps > 1 ? "s" : ""}${n.lockedLinks ? ` · ${n.lockedLinks} lien${n.lockedLinks > 1 ? "s" : ""} officiel${n.lockedLinks > 1 ? "s" : ""}` : ""}`
                    : en
                      ? "The rest is already ready"
                      : "La suite est déjà prête"}
                </div>
              )}
            </div>
          );
        })}

        {lockedCount > 0 && (
          <div className="panel" style={{ padding: "20px 22px", marginTop: 18, textAlign: "center" }}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>{en ? "Your full plan is already ready" : "Ton plan complet est déjà prêt"}</div>
            <div style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: 14 }}>
              {en
                ? `Every detailed step of your ${lockedCount} cards, your project map, daily actions and Spark, your assistant who knows your project. 4-day free trial, no credit card.`
                : `Toutes les étapes détaillées de tes ${lockedCount} fiches, ta carte mentale, des actions chaque jour et Spark, ton assistant qui connaît ton projet. Essai gratuit de 4 jours, sans carte bancaire.`}
            </div>
            <button type="button" onClick={onUnlock} className="btn-primary">
              {en ? "Unlock my full plan →" : "Débloquer mon plan complet →"}
            </button>
          </div>
        )}

        <p style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 18, lineHeight: 1.6 }}>
          {en
            ? "These amounts are estimates built from your answers: check them with quotes and an accountant before committing."
            : "Les montants sont des estimations construites à partir de tes réponses : vérifie-les avec des devis et un expert-comptable avant de t'engager."}
        </p>
      </div>
    </div>
  );
}
