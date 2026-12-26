"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { BrandMark } from "@/components/BrandLogo";

// Page des boutons de l'e-mail d'alerte de connexion (lib/login-alerts.ts).
//   ?ok=1 : « Oui, c'est moi » → rien à faire.
//   ?t=…  : « Sécuriser mon compte » → confirmation, puis nouveau mot de passe.
export default function SecuriserPage() {
  return (
    <Suspense fallback={null}>
      <Securiser />
    </Suspense>
  );
}

function Securiser() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("t") ?? "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function secure() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/secure-account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok || typeof data.resetUrl !== "string" || !data.resetUrl.startsWith("/reset-password")) {
      setBusy(false);
      setError(data.error ?? "Impossible pour le moment, réessaie.");
      return;
    }
    router.push(data.resetUrl);
  }

  return (
    <div style={{ position: "relative", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <AnimatedGrid intensity="discrete" />
      <div className="panel" style={{ position: "relative", zIndex: 2, maxWidth: 400, width: "100%", padding: "32px 26px", textAlign: "center" }}>
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, marginBottom: 14, color: "var(--text)" }}>
          <BrandMark size={22} />
          Spark Idea
        </Link>
        {token ? (
          <>
            <h1 style={{ fontSize: 19, fontWeight: 700, marginBottom: 8 }}>Sécuriser ton compte</h1>
            <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.6, marginBottom: 22 }}>
              Tous les appareils seront déconnectés et tu choisiras un nouveau mot de passe.
            </p>
            {error && (
              <div className="error-text" style={{ marginBottom: 12 }}>
                {error}
              </div>
            )}
            <button className="btn-primary" style={{ width: "100%" }} onClick={secure} disabled={busy}>
              {busy ? "…" : "Sécuriser mon compte"}
            </button>
          </>
        ) : (
          <>
            <h1 style={{ fontSize: 19, fontWeight: 700, marginBottom: 8 }}>C&apos;est noté</h1>
            <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.6, marginBottom: 22 }}>
              Tu n&apos;as rien à faire, ton compte est en sécurité.
            </p>
          </>
        )}
        <Link href="/login" style={{ display: "inline-block", marginTop: 16, fontSize: 13, color: "var(--muted)" }}>
          Aller à la connexion
        </Link>
      </div>
    </div>
  );
}
