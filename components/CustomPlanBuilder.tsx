"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CUSTOM_ANNUAL_FREE_MONTHS,
  CUSTOM_DEFAULT_EUROS,
  CUSTOM_MAX_EUROS,
  CUSTOM_MIN_EUROS,
  clampCustomAmount,
  matchingFixedPlan,
  nextTierHint,
  summarizeCustomPlan,
} from "@/lib/custom-plan";
import { PLAN_CATALOG, formatEuro, type BillingInterval } from "@/lib/plan-limits";

// Choix mémorisé pendant l'inscription (si la personne n'avait pas de compte),
// pour la ramener ici avec son montant au lieu de tout recommencer.
export const PENDING_CUSTOM_KEY = "spark_pending_custom";

function euros(cents: number): string {
  return formatEuro(Math.round(cents) / 100);
}

export function CustomPlanBuilder() {
  const [amount, setAmountValue] = useState<number>(CUSTOM_DEFAULT_EUROS);
  // Texte du champ chiffré, séparé du montant : on peut taper « 5 » puis
  // « 50 » sans que le champ saute à 19 dès le premier chiffre.
  const [draft, setDraft] = useState<string>(String(CUSTOM_DEFAULT_EUROS));
  const [interval, setBillingInterval] = useState<BillingInterval>("monthly");

  function setAmount(value: number) {
    const clamped = clampCustomAmount(value);
    setAmountValue(clamped);
    setDraft(String(clamped));
  }

  function handleDraftChange(text: string) {
    setDraft(text);
    const n = Number(text);
    if (Number.isInteger(n) && n >= CUSTOM_MIN_EUROS && n <= CUSTOM_MAX_EUROS) setAmountValue(n);
  }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canceled, setCanceled] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setCanceled(params.get("payment") === "canceled");
    try {
      const raw = localStorage.getItem(PENDING_CUSTOM_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { amount?: number; interval?: BillingInterval };
        if (typeof saved.amount === "number") setAmount(clampCustomAmount(saved.amount));
        if (saved.interval === "yearly" || saved.interval === "monthly") setBillingInterval(saved.interval);
        localStorage.removeItem(PENDING_CUSTOM_KEY);
      }
    } catch {
      // Stockage indisponible (navigation privée) : on garde les valeurs par défaut.
    }
  }, []);

  const summary = useMemo(() => summarizeCustomPlan(amount, interval), [amount, interval]);
  const hint = nextTierHint(amount);
  const fixedMatch = matchingFixedPlan(amount);
  const yearly = interval === "yearly";

  async function handlePay() {
    setLoading(true);
    setError(null);
    try {
      let pending: { rawInput?: string; schema?: unknown; sealed?: string | null } | null = null;
      try {
        const raw = sessionStorage.getItem("spark_pending_schema");
        pending = raw ? JSON.parse(raw) : null;
      } catch {
        pending = null;
      }

      const res = await fetch("/api/stripe/checkout-custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          interval,
          ...(pending?.rawInput ? { pendingIdea: { rawInput: pending.rawInput, schemaData: pending.schema, sealed: pending.sealed ?? null } } : {}),
        }),
      });

      if (res.status === 401) {
        try {
          localStorage.setItem(PENDING_CUSTOM_KEY, JSON.stringify({ amount, interval }));
        } catch {
          // Pas grave : la personne devra juste rechoisir son montant.
        }
        window.location.href = "/signup";
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error ?? "Impossible de démarrer le paiement, réessaie dans un instant.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Impossible de contacter le serveur, vérifie ta connexion et réessaie.");
    } finally {
      setLoading(false);
    }
  }

  const features: { label: string; value: string; on: boolean }[] = [
    { label: "Niveau de détail du plan", value: summary.levelName, on: true },
    { label: "Messages avec ton IA personnelle", value: `${summary.messagesPerMonth.toLocaleString("fr-FR")} / mois`, on: true },
    { label: "Projets actifs", value: String(summary.maxIdeas), on: true },
    { label: "Export PDF du dossier", value: summary.pdfExport ? "Inclus" : "À partir de 49 €", on: summary.pdfExport },
    { label: "Suivi dans le temps + historique", value: summary.tracking ? "Inclus" : "À partir de 97 €", on: summary.tracking },
  ];

  return (
    <div style={{ width: "100%", maxWidth: 980, display: "flex", flexWrap: "wrap", gap: 20, justifyContent: "center" }}>
      {/* Colonne réglages */}
      <div className="panel" style={{ flex: "1 1 360px", maxWidth: 520, padding: "26px 24px" }}>
        <div
          role="group"
          aria-label="Période de facturation"
          className="panel"
          style={{ display: "inline-flex", padding: 4, borderRadius: 999, gap: 4, marginBottom: 24 }}
        >
          {(["monthly", "yearly"] as const).map((value) => {
            const active = interval === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setBillingInterval(value)}
                aria-pressed={active}
                style={{
                  border: "none",
                  cursor: "pointer",
                  borderRadius: 999,
                  padding: "7px 16px",
                  fontSize: 13,
                  fontWeight: 500,
                  color: active ? "#05070a" : "var(--muted)",
                  background: active ? "linear-gradient(90deg, var(--line), var(--line2))" : "transparent",
                }}
              >
                {value === "monthly" ? "Mensuel" : `Annuel · ${CUSTOM_ANNUAL_FREE_MONTHS} mois offerts`}
              </button>
            );
          })}
        </div>

        <label htmlFor="custom-amount" style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>
          Combien veux-tu investir par mois ?
        </label>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 14 }}>
          <input
            id="custom-amount"
            type="number"
            inputMode="numeric"
            min={CUSTOM_MIN_EUROS}
            max={CUSTOM_MAX_EUROS}
            step={1}
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            onBlur={() => setAmount(Number(draft))}
            style={{
              width: 120,
              fontSize: 34,
              fontWeight: 700,
              background: "transparent",
              border: "none",
              borderBottom: "2px solid var(--border)",
              color: "var(--text)",
              outline: "none",
            }}
          />
          <span style={{ fontSize: 16, color: "var(--muted)" }}>€ / mois</span>
        </div>
        <input
          type="range"
          min={CUSTOM_MIN_EUROS}
          max={CUSTOM_MAX_EUROS}
          step={1}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          aria-label="Montant mensuel"
          style={{ width: "100%", accentColor: "var(--line)" }}
        />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
          <span>{CUSTOM_MIN_EUROS} €</span>
          <span>{CUSTOM_MAX_EUROS} €</span>
        </div>

        {hint && (
          <div
            style={{
              marginTop: 18,
              padding: "12px 14px",
              borderRadius: 10,
              border: "1px solid rgba(34,211,238,0.35)",
              fontSize: 13,
              lineHeight: 1.55,
            }}
          >
            💡 Avec <strong>{hint.deltaEuros} € de plus</strong> ({hint.targetEuros} €), tu passes au niveau{" "}
            <strong>{hint.levelName}</strong>
            {hint.targetEuros === 49 ? " : plan détaillé, 5 projets et export PDF." : " : suivi dans le temps, 15 projets et 2 000 messages."}{" "}
            <button
              type="button"
              onClick={() => setAmount(hint.targetEuros)}
              style={{ background: "none", border: "none", color: "var(--line)", cursor: "pointer", fontSize: 13, padding: 0 }}
            >
              Passer à {hint.targetEuros} €
            </button>
          </div>
        )}

        {fixedMatch && yearly && (
          <div style={{ marginTop: 14, fontSize: 12.5, color: "var(--muted)", lineHeight: 1.55 }}>
            À ce montant, le forfait {PLAN_CATALOG[fixedMatch].name} en annuel est encore plus avantageux.{" "}
            <Link href="/pricing" style={{ color: "var(--line)" }}>
              Voir les forfaits
            </Link>
          </div>
        )}
      </div>

      {/* Colonne récapitulatif */}
      <div className="panel" style={{ flex: "1 1 320px", maxWidth: 420, padding: "26px 24px", display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 14 }}>
          Ce que tu débloques
        </div>
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12, marginBottom: 22 }}>
          {features.map((f) => (
            <li key={f.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13.5 }}>
              <span style={{ color: f.on ? "#cbd5e1" : "var(--muted)" }}>
                <span style={{ color: f.on ? "var(--line)" : "var(--muted)", marginRight: 8 }}>{f.on ? "✓" : "–"}</span>
                {f.label}
              </span>
              <strong style={{ color: f.on ? "var(--text)" : "var(--muted)", whiteSpace: "nowrap" }}>{f.value}</strong>
            </li>
          ))}
        </ul>

        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 16, marginTop: "auto" }}>
          <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>
            {yearly ? "Tu paies aujourd'hui, pour 12 mois" : "Tu paies chaque mois"}
          </div>
          <div style={{ fontSize: 30, fontWeight: 700 }}>
            {euros(summary.chargeCents)}
            <span style={{ fontSize: 13, fontWeight: 400, color: "var(--muted)" }}> {yearly ? "/ an" : "/ mois"}</span>
          </div>
          {yearly && (
            <div style={{ fontSize: 12.5, color: "var(--success)", marginTop: 4 }}>
              au lieu de {euros(summary.fullYearCents)} · {CUSTOM_ANNUAL_FREE_MONTHS} mois offerts
            </div>
          )}

          <button
            type="button"
            onClick={handlePay}
            disabled={loading}
            className="btn-primary"
            style={{ width: "100%", marginTop: 18, padding: "12px 18px", fontSize: 14 }}
          >
            {loading ? "Un instant..." : `Payer ${euros(summary.chargeCents)} et commencer`}
          </button>

          {error && (
            <div className="error-text" style={{ marginTop: 12 }}>
              {error}
            </div>
          )}
          {canceled && !error && (
            <div style={{ marginTop: 12, fontSize: 12.5, color: "var(--muted)" }}>
              Paiement annulé : rien n&apos;a été débité. Tu peux ajuster ton montant et réessayer.
            </div>
          )}

          <p style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.55, marginTop: 14 }}>
            Paiement sécurisé par Stripe. Sans engagement : tu peux résilier à tout moment depuis tes paramètres.
            {yearly
              ? " En annuel, une résiliation est remboursée, sauf un mois (ou le temps déjà utilisé s'il est plus long)."
              : " En mensuel, le mois en cours n'est pas remboursé."}{" "}
            <Link href="/cgv" style={{ color: "var(--line)" }}>
              Conditions générales de vente
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
