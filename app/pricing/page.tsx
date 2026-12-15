"use client";

import { useEffect, useState } from "react";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { PricingPlans } from "@/components/PricingPlans";
import type { BillingInterval, PlanKey } from "@/lib/plan-limits";
import { TRIAL_REFUSED_MESSAGE } from "@/lib/trial-guard-messages";
import { PENDING_PLAN_KEY } from "@/lib/pending-plan";
import { TRIAL_DURATION_DAYS } from "@/lib/trial";
import { TermsConsent, TERMS_REQUIRED_MESSAGE } from "@/components/TermsConsent";

export default function PricingPage() {
  const [loadingPlan, setLoadingPlan] = useState<PlanKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [trialUsed, setTrialUsed] = useState(false);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [termsHighlight, setTermsHighlight] = useState(false);
  const [hasPendingIdea, setHasPendingIdea] = useState(false);
  const [canceledNotice, setCanceledNotice] = useState(false);
  // Paiements pas encore ouverts (SIRET manquant) : message + vrai bouton
  // vers l'essai, au lieu d'un message sans issue.
  const [paymentsSoon, setPaymentsSoon] = useState(false);

  // Lecture directe de l'URL (pas useSearchParams, qui impose un <Suspense>).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTrialUsed(params.get("trial") === "used");
    setCanceledNotice(params.get("payment") === "canceled");
    try {
      setHasPendingIdea(!!sessionStorage.getItem("spark_pending_schema"));
    } catch {
      // Stockage indisponible.
    }
    const refund = params.get("refund");
    if (refund === "error") {
      setRefundNotice("Ton abonnement est résilié, mais le remboursement automatique a rencontré un problème. Contacte-nous : on te rembourse manuellement.");
    } else if (params.get("canceled") === "1") {
      setRefundNotice("Ton abonnement est bien résilié. Ton plan reste consultable en lecture seule depuis ton tableau de bord.");
    } else if (refund && Number(refund) > 0) {
      const euros = (Number(refund) / 100).toFixed(2).replace(".", ",");
      setRefundNotice(`Ton abonnement est résilié. Un remboursement de ${euros} € a été émis : il arrive sur ta carte sous quelques jours.`);
    }
  }, []);

  async function handleChoose(plan: PlanKey, interval: BillingInterval, termsOk: boolean = acceptTerms) {
    if (!termsOk) {
      setTermsHighlight(true);
      setError(TERMS_REQUIRED_MESSAGE);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setLoadingPlan(plan);
    setError(null);

    // Tout est entouré d'un try/catch/finally : quoi qu'il arrive (panne
    // réseau, réponse non-JSON, erreur serveur inattendue), le bouton ne
    // doit plus jamais rester bloqué indéfiniment sur "...".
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

      let data: { url?: string; error?: string } = {};
      try {
        data = await res.json();
      } catch {
        // Le serveur a renvoyé une réponse qui n'est pas du JSON valide
        // (page d'erreur générique par exemple) — on traite ça comme une
        // erreur propre plutôt que de planter silencieusement.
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
        try {
          localStorage.removeItem(PENDING_PLAN_KEY);
        } catch {
          // Stockage indisponible.
        }
        setPaymentsSoon(true);
        setError(null);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (!res.ok || !data.url) {
        setError(data.error ?? "Impossible de démarrer le paiement, réessaie dans un instant.");
        // Le message s'affiche en haut de la page : sur téléphone, sans ce
        // défilement, on ne le voyait pas (le bouton semblait ne rien faire).
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      // L'idée analysée part avec le paiement (créée par le webhook) : on
      // l'oublie ici pour ne pas la recréer en double plus tard.
      try {
        sessionStorage.removeItem("spark_pending_schema");
      } catch {
        // Stockage indisponible.
      }
      window.location.href = data.url;
    } catch {
      setError("Impossible de contacter le serveur, vérifie ta connexion et réessaie.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setLoadingPlan(null);
    }
  }


  // Reprise du paiement après inscription ou connexion (?resume=1).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("resume") !== "1") return;
    try {
      const raw = localStorage.getItem(PENDING_PLAN_KEY);
      localStorage.removeItem(PENDING_PLAN_KEY);
      if (!raw) return;
      const pending = JSON.parse(raw) as { plan?: PlanKey; interval?: BillingInterval; terms?: boolean; at?: number };
      const fresh = typeof pending.at === "number" && Date.now() - pending.at < 2 * 60 * 60 * 1000;
      if (pending.terms) setAcceptTerms(true);
      if (pending.plan && pending.interval && fresh) handleChoose(pending.plan, pending.interval, !!pending.terms);
    } catch {
      // Rien à reprendre.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div style={{ position: "relative", minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "60px 20px" }}>
      <AnimatedGrid intensity="discrete" />

      <div style={{ position: "relative", zIndex: 2, textAlign: "center", marginBottom: 26 }}>
        <h1 style={{ fontSize: 24, fontWeight: 600, marginBottom: 6 }}>Choisis ton forfait</h1>
        <div style={{ color: "var(--muted)", fontSize: 13 }}>
          {hasPendingIdea
            ? "Ton idée est prête. Passe à l'étape suivante."
            : "Plan, quêtes, concurrence réelle et Spark, ton assistant : choisis le niveau qui te va."}
        </div>
      </div>

      {error && (
        <div
          id="pricing-error"
          className="panel"
          role="alert"
          style={{
            position: "relative",
            zIndex: 2,
            maxWidth: 560,
            padding: "12px 18px",
            marginBottom: 24,
            fontSize: 13.5,
            lineHeight: 1.55,
            textAlign: "center",
            border: "1px solid rgba(var(--danger-rgb), 0.45)",
          }}
        >
          {error}
        </div>
      )}

      {paymentsSoon && (
        <div
          className="panel"
          role="status"
          style={{ position: "relative", zIndex: 2, maxWidth: 560, padding: "16px 18px", marginBottom: 24, fontSize: 13.5, lineHeight: 1.6, textAlign: "center" }}
        >
          <div style={{ marginBottom: trialUsed ? 0 : 12 }}>
            Les abonnements ouvrent très bientôt : on finalise l&apos;immatriculation de Spark Idea.
            {trialUsed ? " Reviens dans quelques jours, ton compte est prêt." : ` En attendant, tout est accessible gratuitement pendant l'essai de ${TRIAL_DURATION_DAYS} jours.`}
          </div>
          {!trialUsed && (
            <a href={hasPendingIdea ? "/welcome" : "/"} className="btn-primary" style={{ display: "inline-block" }}>
              {hasPendingIdea ? "Commencer mon essai gratuit →" : "Analyser mon idée gratuitement →"}
            </a>
          )}
        </div>
      )}

      {refundNotice && (
        <div
          className="panel"
          style={{
            position: "relative",
            zIndex: 2,
            maxWidth: 560,
            padding: "12px 18px",
            marginBottom: 24,
            fontSize: 13,
            lineHeight: 1.55,
            textAlign: "center",
          }}
        >
          {refundNotice}
        </div>
      )}

      {canceledNotice && !error && (
        <div className="panel" style={{ position: "relative", zIndex: 2, maxWidth: 560, padding: "12px 18px", marginBottom: 24, fontSize: 13, lineHeight: 1.55, textAlign: "center" }}>
          Paiement annulé : rien n&apos;a été débité. Tu peux choisir un forfait quand tu veux.
        </div>
      )}

      {trialUsed && (
        <div
          className="panel"
          style={{
            position: "relative",
            zIndex: 2,
            maxWidth: 560,
            padding: "12px 18px",
            marginBottom: 24,
            fontSize: 13,
            lineHeight: 1.55,
            textAlign: "center",
            border: "1px solid rgba(var(--danger-rgb), 0.45)",
          }}
        >
          {TRIAL_REFUSED_MESSAGE}
        </div>
      )}

      <div style={{ position: "relative", zIndex: 2, width: "100%", maxWidth: 560, marginBottom: 22 }}>
        <TermsConsent
          checked={acceptTerms}
          highlight={termsHighlight}
          onChange={(v) => {
            setAcceptTerms(v);
            if (v && error === TERMS_REQUIRED_MESSAGE) setError(null);
          }}
        />
      </div>

      <div style={{ position: "relative", zIndex: 2, width: "100%", maxWidth: 1000 }}>
        <PricingPlans mode="buy" onChoose={(p, i) => handleChoose(p, i)} loadingPlan={loadingPlan} />
      </div>

    </div>
  );
}
