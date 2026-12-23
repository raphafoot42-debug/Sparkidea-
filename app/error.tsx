"use client";

import { useEffect } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/BrandLogo";

// Page affichée si une erreur inattendue survient sur une page : le visiteur
// voit un message clair et peut réessayer, au lieu d'un écran blanc.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[page error]", error);
  }, [error]);

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "var(--bg)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div className="panel" style={{ maxWidth: 420, width: "100%", padding: "32px 28px", textAlign: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600  }}>
          <BrandMark size={22} />
          Spark Idea
        </div>
        <h1 style={{ fontSize: 18, fontWeight: 600, margin: "16px 0 8px" }}>Oups, un souci technique</h1>
        <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: 22 }}>
          Ce n&apos;est pas de ta faute. Réessaie dans un instant ; si le problème continue, écris-nous depuis la page
          Contact.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" onClick={() => reset()} className="btn-primary">
            Réessayer
          </button>
          <Link href="/" className="btn-secondary" style={{ display: "inline-block" }}>
            Accueil
          </Link>
        </div>
      </div>
    </main>
  );
}
