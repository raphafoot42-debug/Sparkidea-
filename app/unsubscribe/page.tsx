"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatedGrid } from "@/components/AnimatedGrid";

// Page ouverte depuis le lien « Ne plus recevoir ces e-mails ». Le choix
// n'est enregistré qu'au clic sur le bouton (voir /api/email/unsubscribe).
function UnsubscribeContent() {
  const params = useSearchParams();
  const u = params.get("u") ?? "";
  const t = params.get("t") ?? "";
  const [state, setState] = useState<"idle" | "loading" | "off" | "on" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function choose(off: boolean) {
    setState("loading");
    setError(null);
    try {
      const res = await fetch("/api/email/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ u, t, off }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Une erreur est survenue, réessaie plus tard.");
        setState("error");
        return;
      }
      setState(off ? "off" : "on");
    } catch {
      setError("Une erreur est survenue, réessaie plus tard.");
      setState("error");
    }
  }

  const invalid = !u || !t;

  return (
    <div className="panel" style={{ maxWidth: 460, width: "100%", padding: "28px 26px", textAlign: "center" }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 10 }}>Tes e-mails Spark Idea</h1>
      {invalid ? (
        <p style={{ fontSize: 14, color: "var(--muted)" }}>Ce lien est incomplet. Utilise le lien présent en bas d&apos;un e-mail.</p>
      ) : state === "off" ? (
        <>
          <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, marginBottom: 16 }}>
            C&apos;est noté : tu ne recevras plus nos e-mails automatiques (actions du jour, alertes). Tout reste
            disponible sur ton tableau de bord.
          </p>
          <button type="button" className="btn-secondary" onClick={() => choose(false)} style={{ fontSize: 13 }}>
            Finalement, je veux les recevoir
          </button>
        </>
      ) : state === "on" ? (
        <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6 }}>
          C&apos;est réactivé : tu recevras de nouveau nos e-mails.
        </p>
      ) : (
        <>
          <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, marginBottom: 18 }}>
            Tu ne veux plus recevoir nos e-mails automatiques (actions du jour, alertes « Du nouveau pour ton
            projet ») ? Les e-mails importants liés à ton compte, comme le mot de passe oublié, continueront
            d&apos;arriver.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => choose(true)}
            disabled={state === "loading"}
            style={{ fontSize: 14 }}
          >
            {state === "loading" ? "Un instant…" : "Ne plus recevoir ces e-mails"}
          </button>
          {error && <p style={{ color: "var(--danger-text)", fontSize: 13, marginTop: 12 }}>{error}</p>}
        </>
      )}
      <div style={{ marginTop: 20 }}>
        <Link href="/dashboard" style={{ fontSize: 13, color: "var(--line)" }}>
          Aller à mon tableau de bord →
        </Link>
      </div>
    </div>
  );
}

export default function UnsubscribePage() {
  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <div
        style={{
          position: "relative",
          zIndex: 2,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "40px 20px",
        }}
      >
        <Suspense fallback={null}>
          <UnsubscribeContent />
        </Suspense>
      </div>
    </div>
  );
}
