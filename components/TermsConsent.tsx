"use client";

import Link from "next/link";

// Case à cocher obligatoire avant tout paiement : acceptation des CGV et
// demande d'accès immédiat au service, qui vaut renonciation au droit de
// rétractation de 14 jours (article L221-28 du Code de la consommation).
// Sans cet accord exprès, la renonciation écrite dans les CGV ne tiendrait pas.
export const TERMS_REQUIRED_MESSAGE =
  "Coche la case d'acceptation des conditions générales de vente avant de payer.";

export function TermsConsent({
  checked,
  onChange,
  highlight = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  highlight?: boolean;
}) {
  return (
    <label
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        fontSize: 12.5,
        lineHeight: 1.55,
        color: "var(--muted)",
        textAlign: "left",
        padding: "10px 12px",
        borderRadius: 10,
        border: `1px solid ${highlight && !checked ? "rgba(var(--danger-rgb), 0.6)" : "var(--border)"}`,
        background: "var(--panel)",
        cursor: "pointer",
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
      />
      <span>
        J&apos;accepte les{" "}
        <Link href="/cgv" target="_blank" style={{ color: "var(--line)" }}>
          conditions générales de vente
        </Link>{" "}
        et je demande l&apos;accès immédiat au service. Je reconnais perdre ainsi mon droit de rétractation de
        14 jours.
      </span>
    </label>
  );
}
