"use client";

import { useState } from "react";
import Link from "next/link";
import { PENDING_PLAN_KEY } from "@/lib/pending-plan";
import { useRouter } from "next/navigation";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { BrandLogo } from "@/components/BrandLogo";
import { BackHomeLink } from "@/components/LegalLayout";
import { useSiteLang } from "@/components/LangProvider";

export default function LoginPage() {
  const router = useRouter();
  const en = useSiteLang() === "en";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(""); 
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    let res: Response;
    try {
      res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
    } catch {
      setError(en ? "Can't reach the server, check your connection and try again." : "Impossible de contacter le serveur, vérifie ta connexion et réessaie.");
      setLoading(false);
      return;
    }
    const data = await res.json().catch(() => ({ error: en ? "The server isn't responding correctly, try again in a moment." : "Le serveur ne répond pas correctement, réessaie dans un instant." }));

    if (!res.ok) {
      setError(data.error ?? (en ? "An error occurred." : "Une erreur est survenue."));
      setLoading(false);
      return;
    }

    // Elle avait choisi un forfait (ou composé un sur-mesure) avant de se
    // connecter : on la ramène au paiement.
    try {
      if (!data.isAdmin && localStorage.getItem("spark_pending_custom")) {
        router.push("/sur-mesure");
        return;
      }
      const pendingPlan = !data.isAdmin ? localStorage.getItem(PENDING_PLAN_KEY) : null;
      if (pendingPlan) {
        const at = (JSON.parse(pendingPlan) as { at?: number }).at ?? 0;
        if (Date.now() - at < 2 * 60 * 60 * 1000) {
          router.push("/pricing?resume=1");
          return;
        }
        localStorage.removeItem(PENDING_PLAN_KEY); // choix trop ancien : oublié
      }
      // Il venait de faire analyser une idée avant de se connecter : on
      // l'enregistre dans son compte au lieu de la perdre.
      if (!data.isAdmin && sessionStorage.getItem("spark_pending_schema")) {
        router.push("/welcome");
        return;
      }
    } catch {
      // Stockage indisponible : parcours normal.
    }
    if (!data.isAdmin && data.weakPassword) {
      router.push("/dashboard/settings?upgrade=1");
      return;
    }
    router.push(data.isAdmin ? "/admin" : typeof data.home === "string" && data.home.startsWith("/dashboard") ? data.home : "/dashboard");
  }

  return (
    <div style={{ position: "relative", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <AnimatedGrid intensity="intense" />
      <div style={{ position: "absolute", top: 20, left: 20, zIndex: 2 }}>
        <BackHomeLink en={en} />
      </div>
      <form
        onSubmit={handleSubmit}
        className="panel"
        style={{ position: "relative", zIndex: 2, width: 340, maxWidth: "90vw", padding: "30px 26px" }}
      >
        <Link
          href="/"
          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, fontWeight: 600, fontSize: 14, color: "var(--text)" }}
        >
          <BrandLogo size={64} />
          Spark Idea
        </Link>
        <h1 style={{ textAlign: "center", fontSize: 17, fontWeight: 600, margin: "12px 0 4px" }}>
          {en ? "Log in" : "Connexion"}
        </h1>

        <div style={{ marginBottom: 13, marginTop: 20 }}>
          <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="field-input"
            placeholder={en ? "you@example.com" : "toi@exemple.com"}
          />
        </div>
        <div style={{ marginBottom: 13 }}>
          <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>{en ? "Password" : "Mot de passe"}</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field-input"
            placeholder="••••••••"
          />
        </div>

        {error && <div className="error-text">{error}</div>}

        <button type="submit" disabled={loading} className="btn-primary" style={{ width: "100%", marginTop: 8 }}>
          {loading ? "..." : en ? "Log in" : "Se connecter"}
        </button>

        <div style={{ textAlign: "center", fontSize: 11.5, color: "var(--muted)", marginTop: 12 }}>
          <a href="/forgot-password" style={{ color: "var(--line)" }}>
            {en ? "Forgot your password?" : "Mot de passe oublié ?"}
          </a>
        </div>
        <div style={{ textAlign: "center", marginTop: 14, fontSize: 13, color: "var(--muted)" }}>
          {en ? "No account yet?" : "Pas encore de compte ?"}{" "}
          <a href="/signup" style={{ color: "var(--line)", fontWeight: 600, textDecoration: "none" }}>
            {en ? "Create an account" : "Créer un compte"}
          </a>
        </div>

        <div style={{ textAlign: "center", marginTop: 16 }}>
          <a
            href="/"
            style={{
              fontSize: 12,
              color: "var(--muted)",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              textDecoration: "none",
            }}
          >
            {en ? "← Go back" : "← Revenir en arrière"}
          </a>
        </div>
      </form>
    </div>
  );
}
