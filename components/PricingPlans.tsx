"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSiteLang } from "@/components/LangProvider";
import {
  planCatalogFor,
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
import { persoPlansFor, fullComparisonFor } from "@/lib/perso-plans";
import { ANNUAL_REFUND_WINDOW_DAYS } from "@/lib/refund";

// Tailles en clamp() (26/12, 3e passe avec Raphaël) : le texte suit la
// largeur d'écran en continu plutôt que de sauter entre deux paliers fixes —
// « adapte-toi à l'écran », sur un petit comme sur un très grand moniteur.
function cl(min: number, vw: number, max: number): string {
  return `clamp(${min}px, ${vw}vw, ${max}px)`;
}

// Une ligne de carte (26/12, revu avec Raphaël) : chaque forfait garde sa
// propre carte arrondie — la même liste de lignes partout, mais grisée dès
// que CE forfait ne l'a pas. Plus on monte vers Élite, moins il y a de gris.
function FeatureRow({ label, cell }: { label: string; cell: ComparisonCell }) {
  const has = cell.kind !== "cross";
  return (
    <li
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 8,
        fontSize: cl(12.5, 0.9, 18),
        lineHeight: 1.45,
        color: has ? "var(--text-soft)" : "var(--muted)",
        opacity: has ? 1 : 0.55,
      }}
    >
      <span aria-hidden style={{ flex: "none", color: has ? "var(--line)" : "var(--muted)", fontWeight: 600 }}>
        {has ? "✓" : "–"}
      </span>
      <span>
        {label}
        {cell.kind === "text" && (
          <>
            {" "}
            <strong style={{ color: "var(--text)", fontWeight: 600 }}>{cell.value}</strong>
          </>
        )}
      </span>
    </li>
  );
}

// Ce que le forfait a (coche ou valeur) en premier, ce qu'il n'a pas
// (grisé) ensuite — comme sur la photo TradingView envoyée par Raphaël.
// Tri stable : l'ordre à l'intérieur de chaque groupe ne bouge pas.
function sortedRowsFor<K extends string>(rows: { label: string; values: Record<K, ComparisonCell> }[], key: K) {
  return [...rows].sort((a, b) => {
    const aHas = a.values[key].kind !== "cross" ? 0 : 1;
    const bHas = b.values[key].kind !== "cross" ? 0 : 1;
    return aHas - bHas;
  });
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
  // Un seul tableau de comparaison pour les 5 formules (26/12, 2e passe avec
  // Raphaël) : Starter, Pro, Élite, Veille et VIP lisent toutes les mêmes
  // lignes, avec le même texte — seule la case change. Calculé une fois ici
  // plutôt que dans chaque carte.
  const fullCategories = fullComparisonFor(en ? "en" : "fr");
  const generalCategory = fullCategories.find((c) => c.title !== (en ? "AI (Spark)" : "IA (Spark)"));
  const aiCategory = fullCategories.find((c) => c.title === (en ? "AI (Spark)" : "IA (Spark)"));

  return (
    <div style={{ width: "100%", maxWidth: "min(1700px, 94vw)", display: "flex", flexDirection: "column", alignItems: "center" }}>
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
                fontSize: cl(13, 0.6, 17),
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

      <div style={{ fontSize: cl(12.5, 0.75, 17), color: "var(--muted)", marginBottom: 30, textAlign: "center", maxWidth: "min(760px, 92vw)", lineHeight: 1.6 }}>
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

      {/* Cartes arrondies (26/12, revu avec Raphaël) : une carte par forfait,
          côte à côte — pas un tableau tout collé. La même liste de lignes
          partout (même texte sur Starter, Pro, Élite), grisée dès que CE
          forfait ne l'a pas : Élite les a toutes, Starter en a le moins.
          Les tokens IA ont leur propre encart en bas de chaque carte. */}
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", justifyContent: "center", width: "100%" }}>
        {ORDER.map((key) => {
          const plan = catalog[key];
          const price = PLAN_PRICES[key];
          const yearly = billing === "yearly";
          return (
            <div
              key={key}
              className="panel"
              style={{
                flex: "1 1 300px",
                maxWidth: 480,
                padding: "28px 24px",
                position: "relative",
                display: "flex",
                flexDirection: "column",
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

              <div style={{ fontSize: cl(14, 1.1, 22), fontWeight: 600, marginBottom: 4 }}>{plan.name}</div>
              <div style={{ fontSize: cl(12, 0.85, 17), color: "var(--muted)", marginBottom: 16, minHeight: 32, lineHeight: 1.4 }}>{plan.tagline}</div>

              <div style={{ fontSize: cl(28, 2.2, 46), fontWeight: 700, lineHeight: 1.1 }}>
                {formatEuro(yearly ? price.yearly : price.monthly)}{" "}
                <span style={{ fontSize: cl(12, 0.6, 16), color: "var(--muted)", fontWeight: 400 }}>
                  / {yearly ? (en ? "year" : "an") : en ? "month" : "mois"}
                </span>
              </div>
              <div style={{ fontSize: cl(12, 0.65, 16), color: yearly ? "var(--success)" : "var(--muted)", marginTop: 6, minHeight: 18 }}>
                {yearly
                  ? en
                    ? `i.e. ${formatEuro(yearlyPerMonth(key))} / month · ${formatEuro(yearlySavings(key))} saved`
                    : `soit ${formatEuro(yearlyPerMonth(key))} / mois · ${formatEuro(yearlySavings(key))} économisés`
                  : en
                    ? "Billed monthly"
                    : "Facturé chaque mois"}
              </div>
              {yearly && (
                <div style={{ fontSize: cl(11, 0.55, 14), color: "var(--muted)", marginTop: 2 }}>
                  {en ? `Refundable within the first ${ANNUAL_REFUND_WINDOW_DAYS} days` : `Remboursable les ${ANNUAL_REFUND_WINDOW_DAYS} premiers jours`}
                </div>
              )}

              {mode === "buy" && onChoose && (
                <button
                  onClick={() => onChoose(key, billing)}
                  disabled={loadingPlan !== null}
                  className={plan.highlight ? "btn-primary" : "btn-secondary"}
                  style={{ width: "100%", marginTop: 18, fontSize: cl(13, 0.6, 16) }}
                >
                  {loadingPlan === key ? "..." : en ? `Choose ${plan.name}` : `Choisir ${plan.name}`}
                </button>
              )}

              {generalCategory && (
                <ul style={{ listStyle: "none", margin: "20px 0 0", display: "flex", flexDirection: "column", gap: 9 }}>
                  {sortedRowsFor(generalCategory.rows, key).map((row) => (
                    <FeatureRow key={row.label} label={row.label} cell={row.values[key]} />
                  ))}
                </ul>
              )}

              {aiCategory && (
                <div
                  style={{
                    marginTop: 18,
                    padding: "14px 14px 12px",
                    borderRadius: 10,
                    background: "rgba(var(--line-rgb), 0.07)",
                    border: "1px solid rgba(var(--line-rgb), 0.18)",
                  }}
                >
                  <div style={{ fontSize: cl(10.5, 0.6, 13), fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
                    {aiCategory.title}
                  </div>
                  <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 7 }}>
                    {aiCategory.rows.map((row) => (
                      <FeatureRow key={row.label} label={row.label} cell={row.values[key]} />
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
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
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", justifyContent: "center", width: "100%", maxWidth: "min(1100px, 90vw)", margin: "22px auto 0" }}>
        {persoPlansFor(en ? "en" : "fr").map((plan) => {
          const yearly = billing === "yearly";
          return (
            <div
              key={plan.key}
              className="panel"
              style={{ flex: "1 1 300px", maxWidth: 480, padding: "28px 24px", position: "relative", display: "flex", flexDirection: "column" }}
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
              <div style={{ fontSize: cl(14, 1.1, 22), fontWeight: 600, marginBottom: 4 }}>{plan.name}</div>
              <div style={{ fontSize: cl(12, 0.85, 17), color: "var(--muted)", marginBottom: 16, minHeight: 32, lineHeight: 1.4 }}>{plan.tagline}</div>
              <div
                style={{
                  fontSize: cl(12.5, 0.75, 17),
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
              <div style={{ fontSize: cl(28, 2.2, 46), fontWeight: 700, lineHeight: 1.1 }}>
                {formatEuro(yearly ? plan.yearlyEuros : plan.euros)}{" "}
                <span style={{ fontSize: cl(12, 0.6, 16), color: "var(--muted)", fontWeight: 400 }}>
                  / {yearly ? (en ? "year" : "an") : en ? "month" : "mois"}
                </span>
              </div>
              <div style={{ fontSize: cl(12, 0.65, 16), color: yearly ? "var(--success)" : "var(--muted)", marginTop: 6, minHeight: 18 }}>
                {yearly
                  ? en
                    ? `i.e. ${formatEuro(plan.yearlyEuros / 12)} / month · ${formatEuro(plan.euros * 12 - plan.yearlyEuros)} saved`
                    : `soit ${formatEuro(plan.yearlyEuros / 12)} / mois · ${formatEuro(plan.euros * 12 - plan.yearlyEuros)} économisés`
                  : en
                    ? "Billed monthly"
                    : "Facturé chaque mois"}
              </div>
              {yearly && (
                <div style={{ fontSize: cl(11, 0.55, 14), color: "var(--muted)", marginTop: 2 }}>
                  {en
                    ? `Refundable within the first ${ANNUAL_REFUND_WINDOW_DAYS} days`
                    : `Remboursable les ${ANNUAL_REFUND_WINDOW_DAYS} premiers jours`}
                </div>
              )}

              {/* Le bouton juste après le prix, exactement comme sur les 3
                  autres cartes (26/12) : même position partout. */}
              {mode === "buy" && onChooseCustom ? (
                <button
                  onClick={() => onChooseCustom(plan.euros, billing)}
                  disabled={loadingCustomEuros !== null}
                  className="btn-secondary"
                  style={{ width: "100%", marginTop: 18, fontSize: cl(13, 0.6, 16) }}
                >
                  {loadingCustomEuros === plan.euros ? "..." : en ? `Choose ${plan.name}` : `Choisir ${plan.name}`}
                </button>
              ) : (
                <Link
                  href={`/sur-mesure?euros=${plan.euros}`}
                  className="btn-secondary"
                  style={{ display: "block", width: "100%", textAlign: "center", marginTop: 18, fontSize: cl(13, 0.6, 16) }}
                >
                  {en ? `Choose ${plan.name}` : `Choisir ${plan.name}`}
                </Link>
              )}

              {generalCategory && (
                <ul style={{ listStyle: "none", margin: "20px 0 0", display: "flex", flexDirection: "column", gap: 9 }}>
                  {sortedRowsFor(generalCategory.rows, plan.key).map((row) => (
                    <FeatureRow key={row.label} label={row.label} cell={row.values[plan.key]} />
                  ))}
                </ul>
              )}

              {aiCategory && (
                <div
                  style={{
                    marginTop: 18,
                    padding: "14px 14px 12px",
                    borderRadius: 10,
                    background: "rgba(var(--line-rgb), 0.07)",
                    border: "1px solid rgba(var(--line-rgb), 0.18)",
                  }}
                >
                  <div style={{ fontSize: cl(10.5, 0.6, 13), fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
                    {aiCategory.title}
                  </div>
                  <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 7 }}>
                    {aiCategory.rows.map((row) => (
                      <FeatureRow key={row.label} label={row.label} cell={row.values[plan.key]} />
                    ))}
                  </ul>
                </div>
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
