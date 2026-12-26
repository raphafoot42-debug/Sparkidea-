"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSiteLang } from "@/components/LangProvider";
import {
  planCatalogFor,
  planComparisonFor,
  PLAN_PRICES,
  formatEuro,
  maxYearlyDiscountPercent,
  yearlyPerMonth,
  yearlySavings,
  type BillingInterval,
  type PlanKey,
  type ComparisonCell,
} from "@/lib/plan-limits";
import { TRIAL_DURATION_DAYS, TRIAL_MESSAGE_LIMIT } from "@/lib/trial";
import { persoPlansFor } from "@/lib/perso-plans";
import { ANNUAL_REFUND_WINDOW_DAYS } from "@/lib/refund";
import { useIsWide } from "@/components/useIsWide";

// Une ligne qui finit par « : » (« Tout le forfait Pro, plus : ») est un
// intitulé, pas un avantage : affichée sans coche.
function Feature({ text }: { text: string }) {
  const heading = text.trim().endsWith(":");
  return (
    <li
      style={{
        fontSize: 13,
        color: heading ? "var(--text)" : "var(--text-soft)",
        fontWeight: heading ? 600 : 400,
        paddingLeft: heading ? 0 : 18,
        position: "relative",
        lineHeight: 1.45,
      }}
    >
      {!heading && <span style={{ position: "absolute", left: 0, color: "var(--line)" }}>✓</span>}
      {text}
    </li>
  );
}

// Une cellule du tableau comparatif (26/12, façon TradingView) : coche,
// tiret grisé (n'a pas, mais la ligne reste visible pour montrer ce qui
// manque), ou valeur courte en texte.
function Cell({ cell, highlight, scale = 1 }: { cell: ComparisonCell; highlight: boolean; scale?: number }) {
  if (cell.kind === "check") {
    return (
      <span aria-label="✓" style={{ color: highlight ? "var(--line)" : "var(--text-soft)", fontSize: 15 * scale, fontWeight: 600 }}>
        ✓
      </span>
    );
  }
  if (cell.kind === "cross") {
    return (
      <span aria-hidden="true" style={{ color: "var(--muted)", opacity: 0.45, fontSize: 14 * scale }}>
        –
      </span>
    );
  }
  return (
    <span style={{ fontSize: 12.5 * scale, color: highlight ? "var(--text)" : "var(--text-soft)", fontWeight: highlight ? 600 : 400, lineHeight: 1.35 }}>
      {cell.value}
    </span>
  );
}

type Props = {
  // "buy" : boutons de paiement (page /pricing).
  // "display" : affichage seul, sans bouton (page d'accueil) — décidé avec
  // Raphaël : on montre les prix et ce que contient chaque forfait, sans
  // pousser vers une autre page.
  mode: "buy" | "display";
  onChoose?: (plan: PlanKey, interval: BillingInterval) => void;
  loadingPlan?: PlanKey | null;
  // Achat direct des formules perso (Veille, VIP), au montant préréglé de la
  // carte — sans passer par le composeur de /sur-mesure (26/12, décidé avec
  // Raphaël : les 5 formules doivent toutes acheter directement ; composer
  // son propre montant reste possible via le lien tout en bas de la page).
  onChooseCustom?: (euros: number, interval: BillingInterval) => void;
  loadingCustomEuros?: number | null;
};

const ORDER: PlanKey[] = ["STARTER", "PRO", "STUDIO"];

// Les prix, limites et listes de fonctionnalités viennent tous de
// lib/plan-limits.ts : ce composant n'a aucun chiffre en dur, donc la page
// d'accueil et /pricing ne peuvent plus diverger l'une de l'autre.
export function PricingPlans({ mode, onChoose, loadingPlan = null, onChooseCustom, loadingCustomEuros = null }: Props) {
  const [billing, setBilling] = useState<BillingInterval>("monthly");
  // « Passer à l'annuel » depuis Paramètres (26/12) : /pricing?billing=yearly.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("billing") === "yearly") setBilling("yearly");
  }, []);
  const en = useSiteLang() === "en";
  const catalog = planCatalogFor(en ? "en" : "fr");
  // Grand écran (26/12) : le tableau s'étale sur toute la largeur dispo au
  // lieu de rester tassé au milieu, et le texte grandit un peu pour rester
  // confortable à lire d'un peu plus loin.
  const wide = useIsWide();
  const scale = wide ? 1.2 : 1;

  return (
    <div style={{ width: "100%", maxWidth: wide ? 1280 : 1000, display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div
        className="panel"
        style={{
          display: "inline-flex",
          padding: 4,
          borderRadius: 999,
          gap: 4,
          marginBottom: 14,
        }}
        role="group"
        aria-label={en ? "Billing period" : "Période de facturation"}
      >
        {(["monthly", "yearly"] as const).map((value) => {
          const active = billing === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => setBilling(value)}
              aria-pressed={active}
              style={{
                border: "none",
                cursor: "pointer",
                borderRadius: 999,
                padding: "7px 16px",
                fontSize: 13 * scale,
                fontWeight: 500,
                color: active ? "var(--on-accent)" : "var(--muted)",
                background: active ? "linear-gradient(90deg, var(--line), var(--line2))" : "transparent",
              }}
            >
              {value === "monthly" ? (en ? "Monthly" : "Mensuel") : en ? `Yearly · up to -${maxYearlyDiscountPercent()}%` : `Annuel · jusqu'à -${maxYearlyDiscountPercent()} %`}
            </button>
          );
        })}
      </div>

      <div style={{ fontSize: 12.5 * scale, color: "var(--muted)", marginBottom: 30, textAlign: "center", maxWidth: wide ? 680 : 520, lineHeight: 1.6 }}>
        {en ? (
          <>
            {TRIAL_DURATION_DAYS}-day free trial, no credit card: your project map, your first actions, a preview of your real competition
            and Spark (1 project, {TRIAL_MESSAGE_LIMIT} messages with Spark). The full plan, the bank-ready PDF and the detailed financial plan
            are for subscribers.
          </>
        ) : (
          <>
            {TRIAL_DURATION_DAYS} jours d&apos;essai gratuit, sans carte bancaire : ta carte du projet, tes premières actions, un aperçu de
            ta concurrence réelle et Spark (1 projet, {TRIAL_MESSAGE_LIMIT} messages avec Spark). Le plan complet, le PDF pour la banque et le
            business plan chiffré sont réservés aux abonnés.
          </>
        )}
      </div>

      {/* Tableau comparatif façon TradingView (26/12) : 1 colonne d'intitulés
          + 1 colonne par forfait, partagé par les 3 plans — plus de 3 listes
          à puces qui répètent les mêmes longues phrases. Ce qu'un forfait
          n'a pas reste visible, grisé, pour que le client voie ce qu'il
          gagnerait en changeant de forfait. */}
      <div style={{ width: "100%", overflowX: "auto" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: wide ? "220px repeat(3, minmax(200px, 1fr))" : "180px repeat(3, minmax(148px, 1fr))",
            minWidth: 680,
            width: "100%",
          }}
        >
          <div />
          {ORDER.map((key) => {
            const plan = catalog[key];
            const price = PLAN_PRICES[key];
            const yearly = billing === "yearly";
            return (
              <div
                key={key}
                className="panel"
                style={{
                  padding: "20px 14px",
                  position: "relative",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  borderColor: plan.highlight ? "rgba(var(--line-rgb), 0.4)" : undefined,
                  boxShadow: plan.highlight ? "0 0 30px rgba(var(--line-rgb), 0.08)" : undefined,
                }}
              >
                {plan.badge && (
                  <div
                    style={{
                      position: "absolute",
                      top: -11,
                      left: "50%",
                      transform: "translateX(-50%)",
                      background: plan.highlight ? "linear-gradient(90deg, var(--line), var(--line2))" : "linear-gradient(90deg, var(--warning), #f97316)",
                      color: "var(--on-accent)",
                      fontSize: 10,
                      fontWeight: 600,
                      padding: "4px 10px",
                      borderRadius: 20,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {plan.badge}
                  </div>
                )}

                <div style={{ fontSize: 14 * scale, fontWeight: 600, marginBottom: 4 }}>{plan.name}</div>
                <div style={{ fontSize: 11.5 * scale, color: "var(--muted)", marginBottom: 12, lineHeight: 1.4 }}>{plan.tagline}</div>

                <div style={{ fontSize: 28 * scale, fontWeight: 700, lineHeight: 1.1 }}>
                  {formatEuro(yearly ? price.yearly : price.monthly)}
                  <span style={{ fontSize: 12 * scale, color: "var(--muted)", fontWeight: 400 }}>
                    {" "}
                    / {yearly ? (en ? "year" : "an") : en ? "month" : "mois"}
                  </span>
                </div>
                <div style={{ fontSize: 11 * scale, color: yearly ? "var(--success)" : "var(--muted)", marginTop: 6, minHeight: 15 }}>
                  {yearly
                    ? en
                      ? `${formatEuro(yearlyPerMonth(key))} / mo`
                      : `${formatEuro(yearlyPerMonth(key))} / mois`
                    : en
                      ? "Billed monthly"
                      : "Facturé chaque mois"}
                </div>
                {yearly && (
                  <div style={{ fontSize: 10.5 * scale, color: "var(--muted)", marginTop: 2 }}>
                    {en ? `Refundable ${ANNUAL_REFUND_WINDOW_DAYS} days` : `Remboursable ${ANNUAL_REFUND_WINDOW_DAYS} jours`}
                  </div>
                )}

                {mode === "buy" && onChoose && (
                  <button
                    onClick={() => onChoose(key, billing)}
                    disabled={loadingPlan !== null}
                    className={plan.highlight ? "btn-primary" : "btn-secondary"}
                    style={{ width: "100%", marginTop: 14 }}
                  >
                    {loadingPlan === key ? "..." : en ? "Choose" : "Choisir"}
                  </button>
                )}
              </div>
            );
          })}

          {planComparisonFor(en ? "en" : "fr").map((category) => (
            <div key={category.title} style={{ display: "contents" }}>
              <div style={{ gridColumn: "1 / -1", marginTop: 22, marginBottom: 6 }}>
                <div style={{ fontSize: 11 * scale, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted)" }}>
                  {category.title}
                </div>
              </div>
              {category.rows.map((row) => (
                <div key={row.label} style={{ display: "contents" }}>
                  <div
                    style={{
                      fontSize: 12.5 * scale,
                      color: "var(--text-soft)",
                      padding: wide ? "12px 10px 12px 0" : "9px 10px 9px 0",
                      borderTop: "1px solid var(--border)",
                      display: "flex",
                      alignItems: "center",
                    }}
                  >
                    {row.label}
                  </div>
                  {ORDER.map((key) => (
                    <div
                      key={key}
                      style={{
                        padding: wide ? "12px 8px" : "9px 8px",
                        borderTop: "1px solid var(--border)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        textAlign: "center",
                        background: catalog[key].highlight ? "rgba(var(--line-rgb), 0.05)" : undefined,
                      }}
                    >
                      <Cell cell={row.values[key]} highlight={catalog[key].highlight} scale={scale} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Formules perso (23/12) : Veille et VIP, paliers de l'abonnement sur
          mesure, payés sur /sur-mesure préréglé au bon montant. */}
      <div style={{ marginTop: 40, textAlign: "center", maxWidth: 560 }}>
        <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--muted)" }}>
          {en ? "Personal plans" : "Formules perso"}
        </div>
        <div style={{ fontSize: 13.5, color: "var(--text-soft)", marginTop: 6, lineHeight: 1.6 }}>
          {en
            ? "For those who want to go further: everything in Élite, with your market watched for you."
            : "Pour aller plus loin : tout Élite, avec ton marché surveillé pour toi."}
        </div>
      </div>
      <div style={{ display: "flex", gap: 20, flexWrap: "wrap", justifyContent: "center", width: "100%", marginTop: 22 }}>
        {persoPlansFor(en ? "en" : "fr").map((plan) => {
          const yearly = billing === "yearly";
          return (
            <div
              key={plan.key}
              className="panel"
              style={{ width: 280, padding: "28px 24px", position: "relative", display: "flex", flexDirection: "column" }}
            >
              <div
                style={{
                  position: "absolute",
                  top: -11,
                  left: "50%",
                  transform: "translateX(-50%)",
                  background: "var(--panel)",
                  border: "1px solid var(--border)",
                  color: "var(--text-soft)",
                  fontSize: 10,
                  fontWeight: 600,
                  padding: "3px 10px",
                  borderRadius: 20,
                  whiteSpace: "nowrap",
                }}
              >
                {en ? "Personal plan" : "Formule perso"}
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{plan.name}</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 16, minHeight: 32, lineHeight: 1.4 }}>{plan.tagline}</div>
              <div
                style={{
                  fontSize: 12.5,
                  lineHeight: 1.5,
                  color: "var(--text-soft)",
                  background: "rgba(var(--line-rgb), 0.07)",
                  border: "1px solid rgba(var(--line-rgb), 0.18)",
                  borderRadius: 10,
                  padding: "9px 11px",
                  marginBottom: 16,
                }}
              >
                {plan.forWho}
              </div>
              <div style={{ fontSize: 34, fontWeight: 700, lineHeight: 1.1 }}>
                {formatEuro(yearly ? plan.yearlyEuros : plan.euros)}{" "}
                <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 400 }}>
                  / {yearly ? (en ? "year" : "an") : en ? "month" : "mois"}
                </span>
              </div>
              <div style={{ fontSize: 12, color: yearly ? "var(--success)" : "var(--muted)", marginTop: 6, minHeight: 18 }}>
                {yearly
                  ? en
                    ? `i.e. ${formatEuro(plan.yearlyEuros / 12)} / month · ${formatEuro(plan.euros * 12 - plan.yearlyEuros)} saved`
                    : `soit ${formatEuro(plan.yearlyEuros / 12)} / mois · ${formatEuro(plan.euros * 12 - plan.yearlyEuros)} économisés`
                  : en
                    ? "Billed monthly"
                    : "Facturé chaque mois"}
              </div>
              {yearly && (
                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                  {en
                    ? `Refundable within the first ${ANNUAL_REFUND_WINDOW_DAYS} days`
                    : `Remboursable les ${ANNUAL_REFUND_WINDOW_DAYS} premiers jours`}
                </div>
              )}
              <ul style={{ listStyle: "none", margin: "20px 0 22px", display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
                {plan.features.map((f) => (
                  <Feature key={f} text={f} />
                ))}
              </ul>
              {mode === "buy" && onChooseCustom ? (
                <button
                  onClick={() => onChooseCustom(plan.euros, billing)}
                  disabled={loadingCustomEuros !== null}
                  className="btn-secondary"
                  style={{ width: "100%" }}
                >
                  {loadingCustomEuros === plan.euros ? "..." : en ? `Choose ${plan.name}` : `Choisir ${plan.name}`}
                </button>
              ) : (
                <Link href={`/sur-mesure?euros=${plan.euros}`} className="btn-secondary" style={{ display: "block", width: "100%", textAlign: "center" }}>
                  {en ? `Choose ${plan.name}` : `Choisir ${plan.name}`}
                </Link>
              )}
            </div>
          );
        })}
      </div>

      <div
        style={{
          marginTop: 26,
          display: "flex",
          flexWrap: "wrap",
          gap: "8px 22px",
          justifyContent: "center",
          fontSize: 12.5,
          color: "var(--muted)",
        }}
      >
        <span>{en ? "Secure payment by Stripe" : "Paiement sécurisé par Stripe"}</span>
        <span>{en ? "Cancel in 1 click from your account" : "Résiliable en 1 clic depuis ton compte"}</span>
        <span>{en ? "Share your project with anyone via a link" : "Partage ton projet par un lien avec qui tu veux"}</span>
      </div>

      <Link
        href="/sur-mesure"
        className="panel"
        style={{
          marginTop: 26,
          padding: "14px 20px",
          display: "flex",
          flexWrap: "wrap",
          gap: "4px 10px",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 13.5,
          textAlign: "center",
        }}
      >
        <span style={{ color: "var(--muted)" }}>{en ? "None of these plans fits you?" : "Aucun forfait ne te correspond ?"}</span>
        <span style={{ color: "var(--line)", fontWeight: 600 }}>
          {en ? "Build your own plan, at the price you choose →" : "Compose ton abonnement, au prix que tu choisis →"}
        </span>
      </Link>
    </div>
  );
}
