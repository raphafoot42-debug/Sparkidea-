"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { PasswordRules } from "@/components/PasswordRules";
import { isStrongPassword } from "@/lib/password-policy";
import { BrandLogo } from "@/components/BrandLogo";

// useSearchParams() force Next.js à bailer du rendu statique pour toute la
// page s'il n'est pas isolé dans un <Suspense> — d'où l'erreur de build
// "should be wrapped in a suspense boundary". On sépare donc le contenu qui
// lit l'URL (ResetPasswordForm) du composant de page lui-même, qui se
// contente de l'envelopper dans <Suspense>.
function ResetPasswordForm() {
  const router = useRouter(); 
  const searchParams = useSearchParams(); 
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [tried, setTried] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isStrongPassword(password)) {
      setTried(true);
      return;
    }
    if (password !== confirm) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }

    setLoading(true);
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    const data = await res.json().catch(() => ({ error: "Le serveur ne répond pas correctement, réessaie dans un instant." }));
    setLoading(false);

    if (!res.ok) {
      setError(data.error ?? "Une erreur est survenue.");
      return;
    }
    setDone(true);
    setTimeout(() => router.push("/login"), 2000);
  }

  return (
    <div className="panel" style={{ position: "relative", zIndex: 2, width: 340, maxWidth: "90vw", padding: "30px 26px" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, fontWeight: 600, fontSize: 14 }}>
          <BrandLogo size={64} />
          Spark Idea
        </div>
      <h1 style={{ textAlign: "center", fontSize: 17, fontWeight: 600, margin: "12px 0 4px" }}>
        Nouveau mot de passe
      </h1>

      {!token ? (
        <p style={{ textAlign: "center", fontSize: 13, color: "var(--muted)", marginTop: 20 }}>
          Lien invalide.{" "}
          <a href="/forgot-password" style={{ color: "var(--line)" }}>
            Refais une demande.
          </a>
        </p>
      ) : done ? (
        <p style={{ textAlign: "center", fontSize: 13, color: "var(--muted)", marginTop: 20 }}>
          Mot de passe mis à jour. Redirection vers la connexion...
        </p>
      ) : (
        <form onSubmit={handleSubmit} style={{ marginTop: 20 }}>
          <div style={{ marginBottom: 13 }}>
            <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>Nouveau mot de passe</label>
            <input
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field-input"
              placeholder="12 caractères minimum"
            />
            <PasswordRules password={password} show={tried} />
          </div>
          <div style={{ marginBottom: 13 }}>
            <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>Confirme-le</label>
            <input
              type="password"
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="field-input"
              placeholder="Retape ton mot de passe"
            />
          </div>

          {error && <div className="error-text">{error}</div>}

          <button type="submit" disabled={loading} className="btn-primary" style={{ width: "100%", marginTop: 8 }}>
            {loading ? "..." : "Valider"}
          </button>
        </form>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div style={{ position: "relative", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <AnimatedGrid intensity="discrete" />
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
