"use client";

import { useState } from "react";

// Colonne de droite de l'admin : « Mon compte test ». Un clic règle le forfait
// du compte de test et ouvre le site connecté dessus, comme un vrai client.
export function TestAccountPanel({
  tiers,
  current,
  ideasCount,
}: {
  tiers: { key: string; label: string }[];
  current: string | null;
  ideasCount: number;
}) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(tier: string) {
    setLoading(tier);
    setError(null);
    try {
      const res = await fetch("/api/admin/test-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Impossible d'ouvrir le compte de test.");
      window.location.href = "/dashboard";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
      setLoading(null);
    }
  }

  return (
    <div className="panel" style={{ padding: "18px 20px", borderColor: "rgba(var(--line-rgb), 0.4)" }}>
      <div style={{ fontSize: 11, color: "var(--line)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
        Mon compte test
      </div>
      <h2 style={{ fontSize: 17, fontWeight: 700, margin: "4px 0 6px" }}>Tester le site comme un client</h2>
      <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.55, marginBottom: 14 }}>
        Choisis un forfait : tu arrives sur le tableau de bord avec ce forfait, sans rien payer. Le compte de test n&apos;est
        relié à aucun paiement et n&apos;entre pas dans les chiffres à gauche.
      </p>
      <div style={{ fontSize: 12.5, color: "var(--text-soft)", marginBottom: 12 }}>
        Forfait actuel : <strong>{current ? tiers.find((t) => t.key === current)?.label ?? current : "pas encore créé"}</strong>
        {current ? ` · ${ideasCount} projet${ideasCount > 1 ? "s" : ""}` : ""}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {tiers.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => open(t.key)}
            disabled={loading !== null}
            className={t.key === current ? "btn-primary" : "btn-secondary"}
            style={{ textAlign: "left", fontSize: 13.5 }}
          >
            {loading === t.key ? "Ouverture…" : `${t.label} →`}
          </button>
        ))}
      </div>
      {error && <div style={{ fontSize: 12.5, color: "var(--danger-text)", marginTop: 10 }}>{error}</div>}
      <p style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 12, lineHeight: 1.5 }}>
        Pour revenir ici ensuite : déconnecte-toi du compte de test, puis retourne sur /admin.
      </p>
    </div>
  );
}
