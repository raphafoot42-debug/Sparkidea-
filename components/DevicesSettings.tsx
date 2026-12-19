"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Device } from "@/lib/devices";

// Paramètres → Appareils connectés.

function since(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 15) return "Actif maintenant";
  if (min < 60) return `Il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Il y a ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "Hier" : `Il y a ${d} jours`;
}

export function DevicesSettings({ devices }: { devices: Device[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const others = devices.filter((d) => !d.current).length;

  async function call(body: object, key: string) {
    if (busy) return;
    setBusy(key);
    setError(null);
    const res = await fetch("/api/account/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    setBusy(null);
    if (!res || !res.ok) {
      const data = res ? await res.json().catch(() => ({})) : {};
      setError((data as { error?: string }).error ?? "Erreur, réessaie.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="panel" style={{ width: "100%", maxWidth: 480, marginBottom: 16, padding: "18px 20px" }}>
      <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 12 }}>Appareils connectés</div>
      {devices.map((d) => (
        <div
          key={d.id}
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            padding: "10px 0",
            borderTop: "1px solid var(--border)",
          }}
        >
          <div>
            <div style={{ fontSize: 13 }}>{d.label}</div>
            <div style={{ fontSize: 11.5, color: d.current ? "var(--success-text)" : "var(--muted)", marginTop: 2 }}>
              {d.current ? "Cet appareil" : since(d.lastSeenAt)}
            </div>
          </div>
          {!d.current && (
            <button
              className="btn-secondary"
              style={{ padding: "6px 12px", fontSize: 12 }}
              disabled={!!busy}
              onClick={() => call({ action: "revoke", id: d.id }, d.id)}
            >
              {busy === d.id ? "…" : "Déconnecter"}
            </button>
          )}
        </div>
      ))}
      {error && <div className="error-text" style={{ marginTop: 8 }}>{error}</div>}
      {others > 0 && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
          <button
            className="btn-danger"
            style={{ width: "100%", fontSize: 12.5 }}
            disabled={!!busy}
            onClick={() => call({ action: "revoke-others" }, "all")}
          >
            {busy === "all" ? "…" : "Déconnecter tous les autres appareils"}
          </button>
        </div>
      )}
    </div>
  );
}
