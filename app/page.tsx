"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { PricingPlans } from "@/components/PricingPlans";
import type { BillingInterval, PlanKey } from "@/lib/plan-limits";
import { PENDING_PLAN_KEY } from "@/lib/pending-plan";
import { PENDING_CUSTOM_KEY } from "@/components/CustomPlanBuilder";
import { TermsConsent, TERMS_REQUIRED_MESSAGE, TERMS_REQUIRED_MESSAGE_EN } from "@/components/TermsConsent";
import { TRIAL_DURATION_DAYS, TRIAL_MESSAGE_LIMIT } from "@/lib/trial";
import { LangSwitch, useSiteLang } from "@/components/LangProvider";
import { homeDict, type HomeDict } from "@/lib/i18n-home";
import { BrandLogo, BrandMark } from "@/components/BrandLogo";

type QaTurn = { question: string; answer: string };

export default function HomePage() {
  const router = useRouter();
  const siteLang = useSiteLang();
  const t = homeDict(siteLang);
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [heroImageUrl, setHeroImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Achat direct depuis la section tarifs de l'accueil (26/12, décidé avec
  // Raphaël) : même logique que app/pricing/page.tsx (un visiteur qui choisit
  // un forfait ici ne doit pas recliquer "Choisir" une deuxième fois sur
  // /pricing — s'il n'a pas de compte, il va directement à l'inscription,
  // qui reprend le paiement toute seule au retour).
  const en = siteLang === "en";
  const pcTermsMessage = en ? TERMS_REQUIRED_MESSAGE_EN : TERMS_REQUIRED_MESSAGE;
  const [pcAcceptTerms, setPcAcceptTerms] = useState(false);
  const [pcTermsHighlight, setPcTermsHighlight] = useState(false);
  const [pcError, setPcError] = useState<string | null>(null);
  const [pcLoadingPlan, setPcLoadingPlan] = useState<PlanKey | null>(null);
  const [pcLoadingCustomEuros, setPcLoadingCustomEuros] = useState<number | null>(null);

  // 26/12 : l'erreur s'affiche en haut de la SECTION tarifs (#tarifs), pas en
  // haut de la page — sans ce scroll, un visiteur déjà loin dans la liste
  // des forfaits ne la voyait jamais et croyait le bouton mort.
  function scrollToPricingSection() {
    document.getElementById("tarifs")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleChoosePricing(plan: PlanKey, interval: BillingInterval) {
    if (!pcAcceptTerms) {
      setPcTermsHighlight(true);
      setPcError(pcTermsMessage);
      scrollToPricingSection();
      return;
    }
    setPcLoadingPlan(plan);
    setPcError(null);
    try {
      const raw = sessionStorage.getItem("spark_pending_schema");
      const pending = raw ? JSON.parse(raw) : null;
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan,
          interval,
          acceptTerms: true,
          ...(pending ? { pendingIdea: { rawInput: pending.rawInput, schemaData: pending.schema, sealed: pending.sealed ?? null } } : {}),
        }),
      });
      let data: { clientSecret?: string; error?: string } = {};
      try {
        data = await res.json();
      } catch {
        // Réponse non-JSON : traité comme une erreur propre.
      }
      if (res.status === 401) {
        try {
          localStorage.setItem(PENDING_PLAN_KEY, JSON.stringify({ plan, interval, terms: true, at: Date.now() }));
        } catch {
          // Stockage indisponible : il rechoisira son forfait après l'inscription.
        }
        window.location.href = "/signup";
        return;
      }
      if (res.status === 503 && (data as { paymentsSoon?: boolean }).paymentsSoon) {
        setPcError(en ? "Subscriptions aren't available yet." : "Les abonnements ne sont pas encore disponibles.");
        scrollToPricingSection();
        return;
      }
      if (!res.ok || !data.clientSecret) {
        setPcError(data.error ?? (en ? "Couldn't start the payment, please try again in a moment." : "Impossible de démarrer le paiement, réessaie dans un instant."));
        scrollToPricingSection();
        return;
      }
      try {
        sessionStorage.removeItem("spark_pending_schema");
        sessionStorage.setItem("spark_checkout_secret", data.clientSecret);
        sessionStorage.setItem("spark_checkout_interval", interval);
      } catch {
        // Stockage indisponible.
      }
      window.location.href = "/checkout";
    } catch {
      setPcError(en ? "Can't reach the server, check your connection and try again." : "Impossible de contacter le serveur, vérifie ta connexion et réessaie.");
      scrollToPricingSection();
    } finally {
      setPcLoadingPlan(null);
    }
  }

  async function handleChooseCustomPricing(euros: number, interval: BillingInterval) {
    if (!pcAcceptTerms) {
      setPcTermsHighlight(true);
      setPcError(pcTermsMessage);
      scrollToPricingSection();
      return;
    }
    setPcLoadingCustomEuros(euros);
    setPcError(null);
    try {
      const raw = sessionStorage.getItem("spark_pending_schema");
      const pending = raw ? JSON.parse(raw) : null;
      const res = await fetch("/api/stripe/checkout-custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: euros,
          interval,
          acceptTerms: true,
          ...(pending ? { pendingIdea: { rawInput: pending.rawInput, schemaData: pending.schema, sealed: pending.sealed ?? null } } : {}),
        }),
      });
      let data: { clientSecret?: string; error?: string } = {};
      try {
        data = await res.json();
      } catch {
        // Réponse non-JSON : traité comme une erreur propre.
      }
      if (res.status === 401) {
        try {
          localStorage.setItem(PENDING_CUSTOM_KEY, JSON.stringify({ amount: euros, interval, terms: true }));
        } catch {
          // Stockage indisponible : il rechoisira son montant après l'inscription.
        }
        window.location.href = "/signup";
        return;
      }
      if (res.status === 503 && (data as { paymentsSoon?: boolean }).paymentsSoon) {
        setPcError(en ? "Subscriptions aren't available yet." : "Les abonnements ne sont pas encore disponibles.");
        scrollToPricingSection();
        return;
      }
      if (!res.ok || !data.clientSecret) {
        setPcError(data.error ?? (en ? "Couldn't start the payment, please try again in a moment." : "Impossible de démarrer le paiement, réessaie dans un instant."));
        scrollToPricingSection();
        return;
      }
      try {
        sessionStorage.removeItem("spark_pending_schema");
        sessionStorage.setItem("spark_checkout_secret", data.clientSecret);
        sessionStorage.setItem("spark_checkout_interval", interval);
      } catch {
        // Stockage indisponible.
      }
      window.location.href = "/checkout";
    } catch {
      setPcError(en ? "Can't reach the server, check your connection and try again." : "Impossible de contacter le serveur, vérifie ta connexion et réessaie.");
      scrollToPricingSection();
    } finally {
      setPcLoadingCustomEuros(null);
    }
  }

  // Mode "questions" : une fois l'idée soumise, l'IA pose ses questions de
  // clarification une par une avant de générer le schéma final (décidé avec
  // Raphaël — plus de schéma instantané suivi de questions après-coup).
  const [qaHistory, setQaHistory] = useState<QaTurn[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [started, setStarted] = useState(false);
  // Grand écran (26/12, 2e passe) : les questions de Spark restaient petites
  // et tassées même sur un gros PC. clamp() suit la largeur de l'écran en
  // continu — plus de palier qui saute, le texte grandit à mesure.
  const clQ = (min: number, vw: number, max: number) => `clamp(${min}px, ${vw}vw, ${max}px)`;
  // Compteur social réel (voir /api/stats/count) — affiché seulement s'il
  // est assez parlant (30 projets dans le mois au moins, 24/12), pour ne
  // jamais montrer un petit chiffre qui ferait douter le visiteur.
  const [monthlyCount, setMonthlyCount] = useState<number | null>(null);

  // Retour depuis « Compose ton abonnement » (lien /#tarifs) : on descend
  // directement à la section des forfaits, une fois la page affichée.
  useEffect(() => {
    if (window.location.hash !== "#tarifs") return;
    const timer = window.setTimeout(() => {
      document.getElementById("tarifs")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    fetch("/api/stats/count")
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.count === "number" && data.count >= 30) setMonthlyCount(data.count);
      })
      .catch(() => {
        // Purement décoratif : un échec ici ne doit jamais gêner la page d'accueil.
      });
  }, []);

  useEffect(() => {
    fetch("/api/hero-image")
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.url === "string") setHeroImageUrl(data.url);
      })
      .catch(() => {
        // Purement décoratif : sans clé Pexels ou en cas d'échec, la page
        // reste identique, juste sans l'image — jamais bloquant.
      });
  }, []);

  // Tracking des clics venant du programme d'affiliation Spark Idea (site
  // séparé, spark-idea-6.vercel.app) : si quelqu'un arrive ici avec
  // ?ref=CODE, on prévient ce site que le lien de cet affilié a été ouvert.
  // Lecture directe de l'URL (pas useSearchParams : ce hook impose un
  // <Suspense> autour de toute la page en App Router, on l'évite ici pour
  // ne pas restructurer tout le composant).
  const [refCode, setRefCode] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setRefCode(params.get("ref"));
  }, []);

  // Avertit avant de fermer/recharger l'onglet en plein milieu des questions
  // (avant que le schéma soit prêt) — ne se déclenche jamais sur une
  // navigation interne (router.push vers /result), seulement sur une vraie
  // fermeture/rechargement de la page.
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (started) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [started]);
  // Réponse refusée car pas assez claire (voir checkAnswerClarity côté
  // serveur) — affichée sous la question, la même question reste posée.
  const [clarityError, setClarityError] = useState<string | null>(null);
  // Analyse gratuite déjà utilisée sur cet appareil (réponse 429) : on garde
  // le texte tapé et on propose directement de créer un compte.
  const [needsAccount, setNeedsAccount] = useState(false);

  // Temps écoulé pendant une attente : au-delà de quelques secondes, c'est la
  // génération du plan complet (environ une minute). On affiche alors une
  // progression qui explique ce qui se prépare, au lieu d'un écran figé.
  const [waitSeconds, setWaitSeconds] = useState(0);
  useEffect(() => {
    if (!loading) {
      setWaitSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => setWaitSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [loading]);

  async function callGenerate(history: QaTurn[], pendingAnswer?: QaTurn) {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idea, name, qaHistory: history, pendingAnswer, lang: siteLang }),
    });
    const data = await res.json().catch(() => ({ error: t.errorBadResponse }));

    if (!res.ok) {
      setError(data.error ?? t.errorGeneric);
      setLoading(false);
      if (res.status === 429) setNeedsAccount(true);
      // On réaffiche le champ avec le texte déjà tapé, rien n'est perdu :
      // limite atteinte dès le début, ou tout premier envoi refusé (panne
      // passagère) : le visiteur réessaie en un clic (24/12 : avant, après
      // une panne, le champ restait caché et il fallait recharger la page).
      // Une réponse refusée garde sa question affichée, avec l'erreur.
      if (history.length === 0 && (res.status === 429 || !pendingAnswer)) setStarted(false);
      return;
    }

    if (data.type === "question") {
      if (data.clarityError) {
        // Réponse refusée : on garde la même question affichée, l'utilisateur
        // corrige sa réponse dans le même champ.
        setClarityError(data.clarityError as string);
        setLoading(false);
        return;
      }
      // Réponse acceptée (ou tout premier appel) : on avance à la question suivante.
      if (pendingAnswer) setQaHistory([...history, pendingAnswer]);
      setClarityError(null);
      setCurrentQuestion(data.question as string);
      setAnswer("");
      setLoading(false);
      return;
    }

    // type === "schema" : prêt, on garde le résultat en mémoire de session
    // le temps que l'utilisateur s'inscrive — rien n'est en base avant ça.
    sessionStorage.setItem(
      "spark_pending_schema",
      JSON.stringify({
        schema: data.schema as SchemaResult,
        rawInput: idea,
        name,
        // Pour l'affinage sur la page du plan (/api/refine) : l'idée de départ
        // et les questions déjà posées.
        idea,
        qaHistory: Array.isArray(data.qaHistory) ? data.qaHistory : [],
        verdict: (data.verdict as string) ?? "",
        sealed: (data.sealed as string | null) ?? null,
      })
    );
    router.push("/result");
  }

  async function handleSubmit() {
    if (idea.trim().length < 6) return;
    setStarted(true);
    setLoading(true);
    setError(null);
    try {
      await callGenerate([]);
    } catch {
      setError(t.errorNetwork);
      setLoading(false);
      setStarted(false);
    }
  }

  async function handleAnswerSubmit() {
    if (!currentQuestion || answer.trim().length === 0) return;
    setLoading(true);
    setError(null);
    try {
      await callGenerate(qaHistory, { question: currentQuestion, answer: answer.trim() });
    } catch {
      setError(t.errorNetwork);
      setLoading(false);
    }
  }

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      {refCode && (
        <img
          src={`https://spark-idea-6.vercel.app/api/track-click?code=${encodeURIComponent(refCode)}`}
          width={1}
          height={1}
          style={{ display: "none" }}
          alt=""
        />
      )}
      <AnimatedGrid intensity="intense" />

      {/* Lueur douce derrière le titre — donne de la profondeur et de la
          couleur sans réintroduire d'animation qui capte l'attention en
          continu (retiré plus tôt dans le projet). Statique, discrète. */}
      <div
        aria-hidden
        style={{
          position: "fixed",
          top: "-10%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 900,
          height: 500,
          background: "radial-gradient(closest-side, rgba(var(--line-rgb), 0.16), rgba(var(--line2-rgb), 0.08), transparent)",
          filter: "blur(40px)",
          zIndex: 0,
          pointerEvents: "none",
        }}
      />

      {/* Barre du haut : fond légèrement opaque et flou, pour que le logo et
          « Connexion » ne passent plus par-dessus le texte quand on fait défiler
          (gênant surtout sur téléphone). */}
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 10,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 20px",
          background: "rgba(var(--panel-rgb), 0.78)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          borderBottom: "1px solid rgba(var(--tint-rgb), 0.06)",
        }}
      >
        <button
          type="button"
          onClick={() => {
            setStarted(false);
            setQaHistory([]);
            setCurrentQuestion(null);
            setAnswer("");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13.5,
            fontWeight: 600,
            color: "var(--text)",
            background: "none",
            border: "none",
            padding: 0,
            cursor: "pointer",
          }}
        >
          <BrandMark size={24} />
          Spark Idea
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Caché pendant les questions : changer de langue recharge la page. */}
          {!started && <LangSwitch />}
          <a href="/login" className="btn-secondary" style={{ borderRadius: 20 }}>
            {t.login}
          </a>
        </div>
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 2,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "10vh 24px 6vh",
        }}
      >
        <BrandLogo size={96} style={{ marginBottom: 22, boxShadow: "0 10px 40px rgba(var(--line2-rgb), .25)", borderRadius: "50%" }} />
        <div
          style={{
            fontSize: 12,
            letterSpacing: "0.25em",
            textTransform: "uppercase",
            color: "var(--muted)",
            marginBottom: 22,
          }}
        >
          {t.eyebrow}
        </div>

        <h1
          style={{
            fontSize: "clamp(30px, 5vw, 52px)",
            fontWeight: 600,
            textAlign: "center",
            lineHeight: 1.15,
            maxWidth: 820,
          }}
        >
          {t.heroTitleA}{" "}
          <span
            style={{
              background: "linear-gradient(90deg, var(--line), var(--line2))",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            }}
          >
            {t.heroTitleB}
          </span>
        </h1>

        <p
          style={{
            marginTop: 18,
            fontSize: 15.5,
            color: "var(--muted)",
            textAlign: "center",
            maxWidth: 600,
            lineHeight: 1.6,
          }}
        >
          {t.heroSubtitle}
        </p>

        {heroImageUrl && (
          <img
            src={heroImageUrl}
            alt=""
            style={{
              marginTop: 26,
              width: "100%",
              maxWidth: 480,
              maxHeight: 220,
              objectFit: "cover",
              borderRadius: 16,
              border: "1px solid var(--border)",
            }}
          />
        )}

        {monthlyCount !== null && (
          <div style={{ marginTop: 10, fontSize: 12, color: "var(--line)" }}>
            +<AnimatedNumber value={monthlyCount} /> {t.monthlyCountSuffix}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, marginTop: 34, flexWrap: "wrap", justifyContent: "center" }}>
          {t.heroSteps.map((s, i) => (
            <div
              key={s}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12.5,
                color: "var(--muted)",
                padding: "5px 12px 5px 6px",
                borderRadius: 999,
                border: "1px solid rgba(var(--tint-rgb), 0.1)",
                background: "rgba(var(--tint-rgb), 0.03)",
              }}
            >
              <span
                style={{
                  width: 19,
                  height: 19,
                  borderRadius: "50%",
                  border: "1px solid rgba(var(--tint-rgb), 0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 10.5,
                  color: "var(--text)",
                }}
              >
                {i + 1}
              </span>
              {s}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 42, fontSize: 13, color: "var(--muted)" }}>
          {t.firstNameQuestion}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={16}
            placeholder={t.firstNamePlaceholder}
            className="name-cap"
            style={{
              background: "rgba(var(--tint-rgb), 0.04)",
              border: "1px solid rgba(var(--tint-rgb), 0.12)",
              borderRadius: 999,
              color: "var(--text)",
              fontSize: 13,
              padding: "6px 12px",
              width: 130,
              outline: "none",
              textAlign: "center",
            }}
          />
        </div>

        <div style={{ marginTop: 24, width: "100%", maxWidth: "min(820px, 92vw)" }}>
          {!started && (
            <div
              className="panel idea-box"
              style={{ padding: 4, borderRadius: 26, position: "relative" }}
            >
              {/* 25/12 : comme ChatGPT, le texte en haut et le bouton dans une
                  barre en bas, sur téléphone comme sur ordinateur. Sur
                  téléphone, le bouton prend toute la largeur. */}
              <style>{`.idea-box{transition:border-color .2s,box-shadow .2s}.idea-box:focus-within{border-color:rgba(var(--line-rgb),.45);box-shadow:0 0 0 4px rgba(var(--line-rgb),.10)}.name-cap:focus{border-color:rgba(var(--line-rgb),.5) !important}.idea-bar{display:flex;justify-content:flex-end;padding:0 6px 6px}@media (max-width:520px){.idea-go{width:100%}}`}</style>
              <textarea
                className="idea-input"
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder={t.ideaPlaceholder}
                rows={2}
                style={{
                  width: "100%",
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  resize: "none",
                  color: "var(--text)",
                  fontSize: 14.5,
                  lineHeight: 1.5,
                  padding: "16px 18px 6px",
                  minHeight: 76,
                  fontFamily: "inherit",
                  display: "block",
                }}
              />
              <div className="idea-bar">
                <button
                  onClick={handleSubmit}
                  disabled={idea.trim().length < 6 || loading}
                  className="btn-primary idea-go"
                  style={{ padding: "10px 20px" }}
                >
                  {loading ? t.analyzing : t.analyze}
                </button>
              </div>
            </div>
          )}

          {started && (
            <div className="panel" style={{ padding: "clamp(20px, 2.2vw, 36px)", borderRadius: 16 }}>
              {(currentQuestion || loading) && (
                <div style={{ fontSize: clQ(11, 0.75, 17), color: "var(--muted)", marginBottom: 14, letterSpacing: "0.04em" }}>
                  {qaHistory.length === 0 ? t.firstQuestionHint : t.planComing}
                </div>
              )}
              {qaHistory.map((turn, i) => (
                <div key={i} style={{ marginBottom: 14, fontSize: clQ(13.5, 1.0, 22) }}>
                  <div style={{ color: "var(--muted)", marginBottom: 4 }}>{turn.question}</div>
                  <div style={{ color: "var(--text)" }}>→ {turn.answer}</div>
                </div>
              ))}

              {currentQuestion && !loading && (
                <div>
                  <div style={{ fontSize: clQ(14.5, 1.15, 25), marginBottom: 6 }}>{currentQuestion}</div>
                  <div style={{ fontSize: clQ(11.5, 0.75, 17), color: "var(--muted)", marginBottom: 10 }}>
                    {t.answerHint}
                  </div>
                  {clarityError && (
                    <div
                      style={{
                        fontSize: 12.5,
                        color: "var(--danger)",
                        background: "rgba(var(--danger-rgb), 0.08)",
                        border: "1px solid rgba(var(--danger-rgb), 0.3)",
                        borderRadius: 8,
                        padding: "8px 10px",
                        marginBottom: 10,
                      }}
                    >
                      {clarityError}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                    <textarea
                      value={answer}
                      onChange={(e) => {
                        setAnswer(e.target.value);
                        if (clarityError) setClarityError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleAnswerSubmit();
                        }
                      }}
                      placeholder={t.answerPlaceholder}
                      rows={3}
                      style={{
                        flex: 1,
                        background: "transparent",
                        border: "1px solid rgba(var(--tint-rgb), 0.2)",
                        borderRadius: 10,
                        color: "var(--text)",
                        fontSize: clQ(14, 1.0, 22),
                        padding: "10px 12px",
                        outline: "none",
                        resize: "none",
                        fontFamily: "inherit",
                      }}
                    />
                    <button
                      onClick={handleAnswerSubmit}
                      disabled={answer.trim().length === 0}
                      className="btn-primary"
                    >
                      →
                    </button>
                  </div>
                </div>
              )}

              {loading && <GenerationProgress t={t} seconds={waitSeconds} firstCall={qaHistory.length === 0 && !currentQuestion} />}
            </div>
          )}

          {/* Aperçu flouté du schéma en construction : crée de l'anticipation
              pendant les questions, sans montrer de fausses infos puisque
              rien n'est encore généré à ce stade. */}
          {started && (
            <div style={{ marginTop: 16, opacity: 0.35, filter: "blur(1.5px)", pointerEvents: "none" }}>
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="panel"
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    marginBottom: 8,
                    animation: `pulseGhost 1.8s ease-in-out ${n * 0.2}s infinite`,
                  }}
                >
                  <div style={{ height: 8, width: `${40 + n * 15}%`, background: "rgba(var(--tint-rgb), 0.15)", borderRadius: 4 }} />
                </div>
              ))}
              <div style={{ fontSize: 11, color: "var(--muted)", textAlign: "center" }}>
                {t.schemaBuilding}
              </div>
            </div>
          )}
          <style>{`
            @keyframes pulseGhost {
              0%, 100% { opacity: 0.5; }
              50% { opacity: 1; }
            }
          `}</style>

          {error && <div className="error-text" style={{ textAlign: "center" }}>{error}</div>}
          {needsAccount && (
            <div style={{ textAlign: "center", marginTop: 12 }}>
              <Link href="/signup" className="btn-primary" style={{ display: "inline-block" }}>
                {t.createAccount}
              </Link>
            </div>
          )}
          {!started && (
            <div style={{ textAlign: "center", fontSize: 11.5, color: "var(--muted)", marginTop: 12 }}>
              {t.noCard}
            </div>
          )}
        </div>
      </div>

      {/* Exemple RÉEL : extrait d'une analyse générée par Spark Idea le
          28/11/2026 lors d'un test du parcours (projet fictif « Thomas »,
          réponses tapées à la main). Les textes sont ceux produits par l'IA,
          sans retouche de fond. Ne jamais remplacer par un exemple inventé. */}
      <section
        style={{
          position: "relative",
          zIndex: 2,
          padding: "8vh 24px 6vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          {t.exampleEyebrow}
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 10 }}>
          {t.exampleTitle}
        </h2>
        <p style={{ textAlign: "center", fontSize: 13.5, color: "var(--muted)", maxWidth: 620, margin: "0 auto 28px", lineHeight: 1.6 }}>
          {t.exampleIntro}
        </p>

        <div style={{ maxWidth: 940, margin: "0 auto", display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "center" }}>
          <div className="panel" style={{ flex: "1 1 300px", maxWidth: 440, padding: "20px 22px", borderColor: "rgba(var(--warning-rgb), 0.5)" }}>
            <div style={{ fontSize: 10.5, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--warning)", fontWeight: 600, marginBottom: 10 }}>
              {t.exampleVerdictLabel}
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "var(--text-soft)" }}>
              {t.exampleVerdict}
            </p>
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)", fontSize: 12.5, color: "var(--line)" }}>
              {t.examplePlanAdvice}
            </div>
          </div>

          <div className="panel" style={{ flex: "1 1 300px", maxWidth: 440, padding: "20px 22px" }}>
            <div style={{ fontSize: 10.5, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 12 }}>
              {t.examplePlanLabel}
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              {t.examplePlanItems.map((item) => (
                <li key={item} style={{ fontSize: 13.5, color: "var(--text-soft)", paddingLeft: 18, position: "relative" }}>
                  <span style={{ position: "absolute", left: 0, color: "var(--line)" }}>→</span>
                  {item}
                </li>
              ))}
            </ul>
            <div style={{ fontSize: 12.5, color: "var(--text-soft)", lineHeight: 1.6, padding: "10px 12px", borderRadius: 10, background: "rgba(var(--tint-rgb), 0.04)" }}>
              <strong>{t.exampleBudgetLabel}</strong> {t.exampleBudgetText}
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 10 }}>
              {t.exampleLocked}
            </div>
          </div>
        </div>
        <p style={{ textAlign: "center", fontSize: 11.5, color: "var(--muted)", marginTop: 16 }}>
          {t.exampleDisclaimer}
        </p>
      </section>

      {/* Pour qui : la cible prioritaire (créateurs d'une première
          entreprise en France), dite clairement pour que le visiteur se
          reconnaisse tout de suite. */}
      <section
        style={{
          position: "relative",
          zIndex: 2,
          padding: "6vh 24px 6vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          {t.forWhoEyebrow}
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 26 }}>
          {t.forWhoTitle}
        </h2>
        <div style={{ maxWidth: 940, margin: "0 auto", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
          {t.forWhoItems.map((item) => (
            <div key={item.title} className="panel" style={{ padding: "18px 20px" }}>
              <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 8 }}>{item.title}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.6 }}>{item.text}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Séquence "comment ça marche" — montre la transformation du projet
          plutôt que de la décrire en texte seul. Illustrations stylisées
          (pas de vraies captures d'écran : je n'ai jamais vu le produit
          tourner dans un navigateur, donc pas de fausse capture qui
          prétendrait être réelle — à remplacer par de vrais screenshots
          du produit dès que possible). */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          padding: "10vh 24px 6vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          {t.howEyebrow}
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 40 }}>
          {t.howTitle}
        </h2>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 16,
            maxWidth: 1100,
            margin: "0 auto",
          }}
        >
          {[
            {
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <path d="M13 4a7 7 0 0 0-4 12.7V19a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 13 4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                  <path d="M10.5 23h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              ),
            },
            {
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M16 16l6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              ),
            },
            {
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <circle cx="13" cy="6" r="3" stroke="currentColor" strokeWidth="1.4" />
                  <circle cx="6" cy="20" r="3" stroke="currentColor" strokeWidth="1.4" />
                  <circle cx="20" cy="20" r="3" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M11.5 8.5 7.5 17.5M14.5 8.5l4 9" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              ),
            },
            {
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <rect x="4" y="4" width="18" height="18" rx="3" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M8 13l3 3 6-7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ),
            },
            {
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <path d="M5 6h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H12l-5 4v-4H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                </svg>
              ),
            },
            {
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <path d="M3 20h20" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  <path d="M5 17l5-6 4 4 7-9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ),
            },
          ]
            .map((s, i) => ({ title: t.howSteps[i]?.title ?? "", desc: t.howSteps[i]?.desc ?? "", icon: s.icon }))
            .map((step, i) => (
            <div key={step.title} style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div
                className="panel"
                style={{
                  width: 168,
                  padding: "20px 16px",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 12,
                    color: "var(--line)",
                    background: "rgba(var(--line-rgb), 0.08)",
                  }}
                >
                  {step.icon}
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{step.title}</div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.5 }}>{step.desc}</div>
              </div>
              {i < 5 && (
                <span style={{ color: "var(--muted)", fontSize: 18, flexShrink: 0 }} className="landing-arrow">
                  →
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Ce que Spark Idea fait pour toi — remplace l'ancien "exemple de
          résultat" (idée fictive qui ne ressemblait pas vraiment à l'écran
          réel du produit). Chaque carte décrit une fonction qui EXISTE
          vraiment dans l'application : carte mentale, analyse en 10 points,
          actions sur 2 pistes, Spark, l'assistant qui garde la mémoire du projet, objectifs
          chiffrés et suivi, PDF et lien de partage. (L'email quotidien n'est volontairement PAS mis en avant tant que l'envoi d'emails n'est pas configuré sur Vercel.) Ne rien
          ajouter ici qui n'existe pas dans le produit. */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          padding: "8vh 24px 6vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          {t.insideEyebrow}
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 10 }}>
          {t.insideTitle}
        </h2>
        <p style={{ textAlign: "center", fontSize: 13, color: "var(--muted)", maxWidth: 560, margin: "0 auto 34px", lineHeight: 1.65 }}>
          {t.insideIntro}
        </p>

        <div
          style={{
            maxWidth: 980,
            margin: "0 auto",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 14,
          }}
        >
          {t.features.map((f) => (
            <div key={f.title} className="panel" style={{ padding: "22px 22px 24px", borderRadius: 16 }}>
              <div
                style={{
                  display: "inline-block",
                  fontSize: 10.5,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--line)",
                  border: "1px solid rgba(var(--line-rgb), 0.35)",
                  borderRadius: 20,
                  padding: "2px 9px",
                  marginBottom: 12,
                }}
              >
                {f.tag}
              </div>
              <div style={{ fontSize: 15.5, fontWeight: 600, marginBottom: 8, lineHeight: 1.35 }}>{f.title}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.65 }}>{f.text}</div>
            </div>
          ))}
        </div>

        <p style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", marginTop: 22 }}>
          {t.pdfNote}
        </p>
      </div>

      {/* Tarifs — affichage seul, sans bouton (décidé avec Raphaël) : les
          prix et le détail de chaque forfait viennent de lib/plan-limits.ts,
          la même source que la page /pricing. */}
      <div
        id="tarifs"
        style={{
          position: "relative",
          zIndex: 2,
          padding: "8vh 24px 8vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          {t.pricingEyebrow}
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 28 }}>
          {t.pricingTitle}
        </h2>
        {pcError && (
          <div
            style={{
              maxWidth: 560,
              margin: "0 auto 18px",
              padding: "10px 14px",
              borderRadius: 10,
              border: "1px solid rgba(var(--danger-rgb), 0.6)",
              color: "var(--text)",
              fontSize: 13,
              textAlign: "center",
            }}
          >
            {pcError}
          </div>
        )}
        <div style={{ maxWidth: 560, margin: "0 auto 22px" }}>
          <TermsConsent
            lang={en ? "en" : "fr"}
            checked={pcAcceptTerms}
            highlight={pcTermsHighlight}
            onChange={(v) => {
              setPcAcceptTerms(v);
              if (v && pcError === pcTermsMessage) setPcError(null);
            }}
          />
        </div>
        <div style={{ maxWidth: "min(1760px, 96vw)", margin: "0 auto" }}>
          {/* 26/12, décidé avec Raphaël : achat direct depuis l'accueil (pas
              de redirection vers /pricing qui obligerait à recliquer
              "Choisir" une deuxième fois) — handleChoosePricing /
              handleChooseCustomPricing ci-dessus font exactement ce que fait
              /pricing (même API, même reprise après inscription). */}
          <PricingPlans
            mode="buy"
            onChoose={(plan, interval) => handleChoosePricing(plan, interval)}
            loadingPlan={pcLoadingPlan}
            onChooseCustom={(euros, interval) => handleChooseCustomPricing(euros, interval)}
            loadingCustomEuros={pcLoadingCustomEuros}
          />
        </div>
      </div>

      {/* Vidéo de démonstration du produit — désactivée pour l'instant
          (commentée), le temps que Raphaël fournisse le fichier réel.
          Dès qu'il le donne : déposer le fichier dans /public sous le nom
          product-demo.mp4, puis décommenter ce bloc. Volontairement
          désactivé plutôt qu'affiché avec un src cassé, qui ferait plus
          mauvaise impression qu'une section absente. */}
      {/*
      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "6vh 24px 10vh",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 10 }}>
          En vidéo
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 28, maxWidth: 500 }}>
          Spark Idea en action, en moins de 2 minutes
        </h2>
        <div
          style={{
            width: "100%",
            maxWidth: 720,
            borderRadius: 18,
            overflow: "hidden",
            border: "1px solid var(--border)",
            boxShadow: "0 30px 80px rgba(0,0,0,0.5)",
            background: "var(--panel)",
          }}
        >
          <video
            controls
            preload="metadata"
            style={{ width: "100%", display: "block", aspectRatio: "16 / 9", objectFit: "cover" }}
          >
            <source src="/product-demo.mp4" type="video/mp4" />
          </video>
        </div>
      </div>
      */}

      {/* Section « Ils l'ont testé » retirée le 29/11 : l'image (format typique
          d'une image générée par IA) affirmait « Conversations réelles » sans que
          ce soit vérifiable. Image supprimée le 24/12. À remettre UNIQUEMENT avec
          de vraies captures, avec l'accord écrit des personnes. */}

      {/* Questions fréquentes — réponses alignées sur le fonctionnement réel
          (lib/trial.ts et lib/plan-limits.ts), rien de promis en plus. */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          padding: "8vh 24px 12vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          {t.faqEyebrow}
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 28 }}>
          {t.faqTitle}
        </h2>
        <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 10 }}>
          {t.faq(TRIAL_DURATION_DAYS, TRIAL_MESSAGE_LIMIT).map((item) => (
            <details key={item.q} className="panel" style={{ padding: "14px 18px", borderRadius: 12 }}>
              <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 500 }}>{item.q}</summary>
              <p style={{ marginTop: 10, fontSize: 13, color: "var(--muted)", lineHeight: 1.65 }}>{item.a}</p>
            </details>
          ))}
        </div>
      </div>


    </div>
  );
}

// Progression affichée pendant une attente. Les premières secondes : simple
// « analyse en cours » (une question arrive en général en moins de 10 s).
// Au-delà, c'est la génération du plan complet (environ une minute) : on
// montre une barre qui avance et ce qui se prépare, pour que le visiteur
// sache que ça travaille et ne ferme pas l'onglet.
// (Les étapes affichées sont dans lib/i18n-home.ts : generationSteps.)

function GenerationProgress({ t, seconds, firstCall }: { t: HomeDict; seconds: number; firstCall: boolean }) {
  // Lecture de l'idée (quelques secondes) : on montre tout de suite que l'IA
  // travaille, avec une barre animée — jamais un écran figé.
  if (firstCall && seconds < 8) {
    return (
      <div>
        <div style={{ fontSize: 13.5, color: "var(--text-soft)", marginBottom: 10 }}>{t.progressReading}</div>
        <div style={{ height: 4, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.08)", overflow: "hidden", position: "relative" }}>
          <div style={{ position: "absolute", top: 0, bottom: 0, width: "35%", borderRadius: 999, background: "linear-gradient(90deg, var(--line), var(--line2))", animation: "spark-indeterminate 1.3s ease-in-out infinite" }} />
        </div>
        <style>{`@keyframes spark-indeterminate { 0% { left: -35%; } 100% { left: 100%; } }`}</style>
      </div>
    );
  }
  const stepIndex = Math.min(t.generationSteps.length - 1, Math.floor((seconds - 8) / 9));
  // Avance vite au début puis ralentit, sans jamais atteindre 100 % avant
  // la fin réelle.
  const percent = Math.min(95, Math.round(100 * (1 - Math.exp(-seconds / 45))));
  return (
    <div>
      <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>{t.progressTitle}</div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 12 }}>
        {t.progressDuration}
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        style={{ height: 6, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.08)", overflow: "hidden", marginBottom: 10 }}
      >
        <div
          style={{
            height: "100%",
            width: `${percent}%`,
            borderRadius: 999,
            background: "linear-gradient(90deg, var(--line), var(--line2))",
            transition: "width 0.9s ease",
          }}
        />
      </div>
      <div style={{ fontSize: 13, color: "var(--text-soft)" }}>{t.generationSteps[stepIndex]}</div>
    </div>
  );
}
