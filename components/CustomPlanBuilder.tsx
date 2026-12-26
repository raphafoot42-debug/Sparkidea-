"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { TermsConsent, TERMS_REQUIRED_MESSAGE, TERMS_REQUIRED_MESSAGE_EN } from "./TermsConsent";
import { useSiteLang } from "./LangProvider";
import {
  CUSTOM_ANNUAL_FREE_MONTHS,
  CUSTOM_DEFAULT_EUROS,
  CUSTOM_MAX_EUROS,
  CUSTOM_MIN_EUROS,
  CUSTOM_TIERS,
  clampCustomAmount,
  extrasBeyondElite,
  matchingFixedPlan,
  nextTierHint,
  summarizeCustomPlan,
  tierIndexFor,
} from "@/lib/custom-plan";
import { PLAN_CATALOG, formatEuro, formatTokens, type BillingInterval } from "@/lib/plan-limits";
import { VIP_MIN_EUROS, WATCH_EMAIL_MIN_EUROS } from "@/lib/market-watch";

// Choix mémorisé pendant l'inscription (si la personne n'avait pas de compte),
// pour la ramener ici avec son montant au lieu de tout recommencer.
export const PENDING_CUSTOM_KEY = "spark_pending_custom";

function euros(cents: number): string {
  return formatEuro(Math.round(cents) / 100);
}

export function CustomPlanBuilder() {
  const en = useSiteLang() === "en";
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
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [termsHighlight, setTermsHighlight] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canceled, setCanceled] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setCanceled(params.get("payment") === "canceled");
    // Lien « Choisir Veille / VIP » des forfaits (23/12) : ?euros=150.
    const preset = Number(params.get("euros"));
    if (Number.isInteger(preset) && preset >= CUSTOM_MIN_EUROS) setAmount(clampCustomAmount(preset));
    try {
      const raw = localStorage.getItem(PENDING_CUSTOM_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { amount?: number; interval?: BillingInterval; terms?: boolean };
        if (saved.terms) setAcceptTerms(true);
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
  const currentTier = tierIndexFor(amount);
  const beyondElite = extrasBeyondElite(amount);

  async function handlePay() {
    if (!acceptTerms) {
      setTermsHighlight(true);
      setError(en ? TERMS_REQUIRED_MESSAGE_EN : TERMS_REQUIRED_MESSAGE);
      return;
    }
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
          acceptTerms: true,
          ...(pending?.rawInput ? { pendingIdea: { rawInput: pending.rawInput, schemaData: pending.schema, sealed: pending.sealed ?? null } } : {}),
        }),
      });

      if (res.status === 401) {
        try {
          localStorage.setItem(PENDING_CUSTOM_KEY, JSON.stringify({ amount, interval, terms: true }));
        } catch {
          // Pas grave : la personne devra juste rechoisir son montant.
        }
        window.location.href = "/signup";
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { clientSecret?: string; error?: string; paymentsSoon?: boolean };
      if (data.paymentsSoon) {
        try {
          localStorage.removeItem(PENDING_CUSTOM_KEY);
        } catch {
          // Stockage indisponible.
        }
      }
      if (!res.ok || !data.clientSecret) {
        setError(data.error ?? (en ? "Can't start the payment, try again in a moment." : "Impossible de démarrer le paiement, réessaie dans un instant."));
        return;
      }
      // L'idée part avec le paiement : on l'oublie ici (pas de doublon).
      try {
        sessionStorage.removeItem("spark_pending_schema");
      } catch {
        // Stockage indisponible.
      }
      // Paiement intégré (26/12) : on garde le secret le temps de la
      // navigation vers /checkout, qui affiche le formulaire Stripe.
      try {
        sessionStorage.setItem("spark_checkout_secret", data.clientSecret);
        sessionStorage.setItem("spark_checkout_interval", interval);
      } catch {
        // Stockage indisponible.
      }
      window.location.href = "/checkout";
    } catch {
      setError(en ? "Can't reach the server, check your connection and try again." : "Impossible de contacter le serveur, vérifie ta connexion et réessaie.");
    } finally {
      setLoading(false);
    }
  }

  const features: { label: string; value: string; on: boolean }[] = en
    ? [
        { label: "Features included", value: `${summary.levelName} plan`, on: true },
        { label: "Tokens with Spark", value: `${formatTokens(summary.tokensPerMonth)} / month`, on: true },
        { label: "Active projects", value: String(summary.maxIdeas), on: true },
        { label: "PDF export of the file", value: summary.pdfExport ? "Included" : "From €49", on: summary.pdfExport },
        { label: "Tracking over time + history", value: summary.tracking ? "Included" : "From €97", on: summary.tracking },
        {
          label: "Business plan (figures, status, procedures)",
          value: amount >= 97 ? "Full" : amount >= 49 ? "Figures" : "From €49",
          on: amount >= 49,
        },
        { label: "Competition space (official register)", value: "Included", on: true },
        {
          label: "News & official rules",
          value: amount >= 250 ? "Continuous" : amount >= 97 ? "Every day" : amount >= 49 ? "Every week" : "Every month",
          on: true,
        },
        {
          label: "Spark in its most powerful mode (Claude Opus)",
          value: amount >= 97 ? "Included" : "From €97",
          on: amount >= 97,
        },
        {
          label: "Automatic competitor watch",
          value:
            amount >= WATCH_EMAIL_MIN_EUROS
              ? "Every week"
              : amount >= 97
                ? "Every 2 weeks"
                : amount >= 49
                  ? "Every month"
                  : "Monthly list, no alert",
          on: true,
        },
        {
          label: "Email alerts (competitors, rules, grants)",
          value: amount >= WATCH_EMAIL_MIN_EUROS ? "Included" : `From €${WATCH_EMAIL_MIN_EUROS}`,
          on: amount >= WATCH_EMAIL_MIN_EUROS,
        },
        {
          label: "Wider area + Spark knows your competitors",
          value: amount >= VIP_MIN_EUROS ? "Included" : `From €${VIP_MIN_EUROS}`,
          on: amount >= VIP_MIN_EUROS,
        },
      ]
    : [
        { label: "Fonctions incluses", value: `Forfait ${summary.levelName}`, on: true },
        { label: "Tokens avec Spark", value: `${formatTokens(summary.tokensPerMonth)} / mois`, on: true },
        { label: "Projets actifs", value: String(summary.maxIdeas), on: true },
        { label: "Export PDF du dossier", value: summary.pdfExport ? "Inclus" : "À partir de 49 €", on: summary.pdfExport },
        { label: "Suivi dans le temps + historique", value: summary.tracking ? "Inclus" : "À partir de 97 €", on: summary.tracking },
        {
          label: "Business plan (chiffres, statut, démarches)",
          value: amount >= 97 ? "Complet" : amount >= 49 ? "Chiffrage" : "À partir de 49 €",
          on: amount >= 49,
        },
        { label: "Espace Concurrence (annuaire officiel)", value: "Inclus", on: true },
        {
          label: "Actus & règles officielles",
          value: amount >= 250 ? "En continu" : amount >= 97 ? "Chaque jour" : amount >= 49 ? "Chaque semaine" : "Chaque mois",
          on: true,
        },
        {
          label: "Spark en version la plus puissante (Claude Opus)",
          value: amount >= 97 ? "Incluse" : "À partir de 97 €",
          on: amount >= 97,
        },
        {
          label: "Veille automatique de ta concurrence",
          value:
            amount >= WATCH_EMAIL_MIN_EUROS
              ? "Chaque semaine"
              : amount >= 97
                ? "Toutes les 2 semaines"
                : amount >= 49
                  ? "Chaque mois"
                  : "Liste chaque mois, sans alerte",
          on: true,
        },
        {
          label: "Alertes par e-mail (concurrents, règles, aides)",
          value: amount >= WATCH_EMAIL_MIN_EUROS ? "Incluse" : `À partir de ${WATCH_EMAIL_MIN_EUROS} €`,
          on: amount >= WATCH_EMAIL_MIN_EUROS,
        },
        {
          label: "Zone élargie + Spark connaît tes concurrents",
          value: amount >= VIP_MIN_EUROS ? "Inclus" : `À partir de ${VIP_MIN_EUROS} €`,
          on: amount >= VIP_MIN_EUROS,
        },
      ];

  return (
    <div style={{ width: "100%", maxWidth: 980, display: "flex", flexWrap: "wrap", gap: 20, justifyContent: "center" }}>
      {/* Colonne réglages */}
      <div className="panel" style={{ flex: "1 1 360px", maxWidth: 520, padding: "26px 24px" }}>
        <div
          role="group"
          aria-label={en ? "Billing period" : "Période de facturation"}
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
                  color: active ? "var(--on-accent)" : "var(--muted)",
                  background: active ? "linear-gradient(90deg, var(--line), var(--line2))" : "transparent",
                }}
              >
                {en
                  ? value === "monthly"
                    ? "Monthly"
                    : `Yearly · ${CUSTOM_ANNUAL_FREE_MONTHS} months free`
                  : value === "monthly"
                    ? "Mensuel"
                    : `Annuel · ${CUSTOM_ANNUAL_FREE_MONTHS} mois offerts`}
              </button>
            );
          })}
        </div>

        <label htmlFor="custom-amount" style={{ display: "block", fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>
          {en ? "How much do you want to invest per month?" : "Combien veux-tu investir par mois ?"}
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
          <span style={{ fontSize: 16, color: "var(--muted)" }}>{en ? "€ / month" : "€ / mois"}</span>
        </div>
        <input
          type="range"
          min={CUSTOM_MIN_EUROS}
          max={CUSTOM_MAX_EUROS}
          step={1}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          aria-label={en ? "Monthly amount" : "Montant mensuel"}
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
              border: "1px solid rgba(var(--line-rgb), 0.35)",
              fontSize: 13,
              lineHeight: 1.55,
            }}
          >
            {en ? (
              <>
                With <strong>€{hint.deltaEuros} more</strong> (€{hint.targetEuros}), you reach the{" "}
                <strong>{hint.levelName}</strong> tier: {hint.adds}.{" "}
              </>
            ) : (
              <>
                Avec <strong>{hint.deltaEuros} € de plus</strong> ({hint.targetEuros} €), tu passes au palier{" "}
                <strong>{hint.levelName}</strong> : {hint.adds}.{" "}
              </>
            )}
            <button
              type="button"
              onClick={() => setAmount(hint.targetEuros)}
              style={{ background: "none", border: "none", color: "var(--line)", cursor: "pointer", fontSize: 13, padding: 0 }}
            >
              {en ? `Switch to €${hint.targetEuros}` : `Passer à ${hint.targetEuros} €`}
            </button>
          </div>
        )}

        {fixedMatch && yearly && (
          <div style={{ marginTop: 14, fontSize: 12.5, color: "var(--muted)", lineHeight: 1.55 }}>
            {en
              ? `At this amount, the yearly ${PLAN_CATALOG[fixedMatch].name} plan is even better value.`
              : `À ce montant, le forfait ${PLAN_CATALOG[fixedMatch].name} en annuel est encore plus avantageux.`}{" "}
            <Link href="/#tarifs" style={{ color: "var(--line)" }}>
              {en ? "See the plans" : "Voir les forfaits"}
            </Link>
          </div>
        )}
      </div>

      {/* Colonne récapitulatif */}
      <div className="panel" style={{ flex: "1 1 320px", maxWidth: 420, padding: "26px 24px", display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>
          {en ? "Your tier" : "Ton palier"}
        </div>
        <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 2 }}>{CUSTOM_TIERS[currentTier].name}</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 16 }}>{CUSTOM_TIERS[currentTier].tagline}</div>
        <div style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>
          {en ? "What you unlock" : "Ce que tu débloques"}
        </div>
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12, marginBottom: 22 }}>
          {features.map((f) => (
            <li key={f.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13.5 }}>
              <span style={{ color: f.on ? "var(--text-soft)" : "var(--muted)" }}>
                <span style={{ color: f.on ? "var(--line)" : "var(--muted)", marginRight: 8 }}>{f.on ? "✓" : "–"}</span>
                {f.label}
              </span>
              <strong style={{ color: f.on ? "var(--text)" : "var(--muted)", whiteSpace: "nowrap" }}>{f.value}</strong>
            </li>
          ))}
        </ul>

        {beyondElite.length > 0 && (
          <div
            style={{
              marginBottom: 20,
              padding: "12px 14px",
              borderRadius: 10,
              border: "1px solid rgba(var(--line2-rgb), 0.45)",
              background: "rgba(var(--line2-rgb), 0.07)",
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--line2)", marginBottom: 8 }}>
              {en ? "In addition to the €97 Élite plan" : "En plus du forfait Élite à 97 €"}
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
              {beyondElite.map((x) => (
                <li key={x} style={{ fontSize: 12.5, color: "var(--text-soft)", paddingLeft: 16, position: "relative", lineHeight: 1.45 }}>
                  <span style={{ position: "absolute", left: 0, color: "var(--line2)" }}>+</span>
                  {x}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 16, marginTop: "auto" }}>
          <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 4 }}>
            {en ? (yearly ? "You pay today, for 12 months" : "You pay every month") : yearly ? "Tu paies aujourd'hui, pour 12 mois" : "Tu paies chaque mois"}
          </div>
          <div style={{ fontSize: 30, fontWeight: 700 }}>
            {euros(summary.chargeCents)}
            <span style={{ fontSize: 13, fontWeight: 400, color: "var(--muted)" }}> {en ? (yearly ? "/ year" : "/ month") : yearly ? "/ an" : "/ mois"}</span>
          </div>
          {yearly && (
            <div style={{ fontSize: 12.5, color: "var(--success)", marginTop: 4 }}>
              {en
                ? `instead of ${euros(summary.fullYearCents)} · ${CUSTOM_ANNUAL_FREE_MONTHS} months free`
                : `au lieu de ${euros(summary.fullYearCents)} · ${CUSTOM_ANNUAL_FREE_MONTHS} mois offerts`}
            </div>
          )}

          <div style={{ marginTop: 18 }}>
            <TermsConsent
              checked={acceptTerms}
              highlight={termsHighlight}
              onChange={(v) => {
                setAcceptTerms(v);
                if (v && error === TERMS_REQUIRED_MESSAGE) setError(null);
              }}
            />
          </div>

          <button
            type="button"
            onClick={handlePay}
            disabled={loading}
            className="btn-primary"
            style={{ width: "100%", marginTop: 18, padding: "12px 18px", fontSize: 14 }}
          >
            {loading ? (en ? "One moment..." : "Un instant...") : en ? `Pay ${euros(summary.chargeCents)} and start` : `Payer ${euros(summary.chargeCents)} et commencer`}
          </button>

          {error && (
            <div className="error-text" style={{ marginTop: 12 }}>
              {error}
            </div>
          )}
          {canceled && !error && (
            <div style={{ marginTop: 12, fontSize: 12.5, color: "var(--muted)" }}>
              {en ? "Payment canceled: nothing was charged. You can adjust your amount and try again." : "Paiement annulé : rien n'a été débité. Tu peux ajuster ton montant et réessayer."}
            </div>
          )}

          <p style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.55, marginTop: 14 }}>
            {en
              ? "Secure payment by Stripe. Cancel from your settings; its conditions depend on the billing period."
              : "Paiement sécurisé par Stripe. Résiliation depuis tes paramètres ; ses conditions dépendent de la périodicité."}
            {en
              ? yearly
                ? " For yearly billing, canceling within the first 7 days is refunded minus one month (or the time already used if longer); after that, access continues until the end of the paid year, with no refund."
                : " For monthly billing, the current month is not refunded."
              : yearly
                ? " En annuel, une résiliation dans les 7 premiers jours est remboursée, sauf un mois (ou le temps déjà utilisé s'il est plus long) ; passé ce délai, l'accès continue jusqu'à la fin de l'année payée, sans remboursement."
                : " En mensuel, le mois en cours n'est pas remboursé."}{" "}
            <Link href="/cgv" style={{ color: "var(--line)" }}>
              {en ? "Terms of sale (in French)" : "Conditions générales de vente"}
            </Link>
          </p>
        </div>
      </div>

      {/* Échelle des paliers : le client voit d'un coup d'œil ce que chaque
          palier ajoute, où il se trouve, et ce qu'il débloquerait en
          montant. Cliquer sur un palier règle le montant dessus. */}
      <div className="panel" style={{ flex: "1 1 100%", padding: "24px 22px" }}>
        <div style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>
          {en ? "The tiers" : "Les paliers"}
        </div>
        <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 18 }}>
          {en ? "The more you invest, the more Spark Idea does for you. Each tier keeps everything from the one before it." : "Plus tu investis, plus Spark Idea en fait pour toi. Chaque palier garde tout ce qu'il y a avant lui."}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
          {CUSTOM_TIERS.map((tier, i) => {
            const reached = i <= currentTier;
            const isCurrent = i === currentTier;
            return (
              <button
                key={tier.name}
                type="button"
                onClick={() => setAmount(tier.minEuros)}
                style={{
                  textAlign: "left",
                  cursor: "pointer",
                  padding: "14px 14px 16px",
                  borderRadius: 12,
                  border: isCurrent ? "1.5px solid var(--line)" : "1px solid var(--border)",
                  background: isCurrent ? "rgba(var(--line-rgb), 0.07)" : "transparent",
                  color: "var(--text)",
                  opacity: reached ? 1 : 0.6,
                  fontFamily: "inherit",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 2 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700 }}>{tier.name}</span>
                  <span style={{ fontSize: 12, color: reached ? "var(--line)" : "var(--muted)", whiteSpace: "nowrap" }}>
                    {reached ? "✓ " : ""}{en ? `from €${tier.minEuros}` : `dès ${tier.minEuros} €`}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>{tier.tagline}</div>
                <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
                  {tier.perks.map((p) => (
                    <li key={p.text} style={{ fontSize: 12, color: "var(--text-soft)", lineHeight: 1.45, paddingLeft: 12, position: "relative" }}>
                      <span style={{ position: "absolute", left: 0, color: reached ? "var(--line)" : "var(--muted)" }}>•</span>
                      {p.text}
                      {p.human && <span style={{ color: "var(--muted)" }}> {en ? "(handled by the founder)" : "(assuré par le fondateur)"}</span>}
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 14, lineHeight: 1.55 }}>
          {en ? "Tokens with Spark and the number of projects also grow with your amount, even between two tiers." : "Les tokens avec Spark et le nombre de projets augmentent aussi avec ton montant, même entre deux paliers."}
        </div>
      </div>
    </div>
  );
}
