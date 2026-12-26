"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { PENDING_CUSTOM_KEY } from "@/components/CustomPlanBuilder";
import { PENDING_PLAN_KEY } from "@/lib/pending-plan";
import { PasswordRules } from "@/components/PasswordRules";
import { isStrongPassword } from "@/lib/password-policy";
import { BrandLogo } from "@/components/BrandLogo";
import { useSiteLang } from "@/components/LangProvider";
import { BackHomeLink } from "@/components/LegalLayout";

export default function SignupPage() {
  const router = useRouter();
  const en = useSiteLang() === "en";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [backUrl, setBackUrl] = useState("/");

  useEffect(() => {
    try {
      if (sessionStorage.getItem("spark_pending_schema")) {
        setBackUrl("/result");
      }
    } catch {
      // Ignorer
    }
  }, []);

  // Récupère le prénom déjà donné sur la landing page ("C'est comment ton
  // prénom ?", avant même l'inscription) — avant, cette info était utilisée
  // une fois pour l'analyse gratuite puis jetée, jamais reliée au compte.
  function readPendingFirstName(): string | undefined {
    try {
      const raw = sessionStorage.getItem("spark_pending_schema");
      if (!raw) return undefined;
      const parsed = JSON.parse(raw);
      return typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : undefined;
    } catch {
      return undefined;
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    if (!isStrongPassword(password)) {
      setTried(true);
      setLoading(false);
      return;
    }
    if (password !== confirm) {
      setError(en ? "The two passwords don't match." : "Les deux mots de passe ne correspondent pas.");
      setLoading(false);
      return;
    }

    let res: Response;
    try {
      res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, firstName: readPendingFirstName() }),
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

    // La personne venait de composer son abonnement sur /sur-mesure : on la
    // ramène au paiement avec son montant, au lieu du parcours d'essai.
    try {
      if (localStorage.getItem(PENDING_CUSTOM_KEY)) {
        router.push("/sur-mesure");
        return;
      }
      // Elle avait cliqué sur un forfait avant de s'inscrire : on reprend
      // directement le paiement, sans lui imposer l'essai.
      const pendingPlan = localStorage.getItem(PENDING_PLAN_KEY);
      if (pendingPlan) {
        const at = (JSON.parse(pendingPlan) as { at?: number }).at ?? 0;
        if (Date.now() - at < 2 * 60 * 60 * 1000) {
          router.push("/pricing?resume=1");
          return;
        }
        localStorage.removeItem(PENDING_PLAN_KEY); // choix trop ancien : oublié
      }
    } catch {
      // Stockage indisponible : parcours normal.
    }

    // Essai gratuit déjà utilisé sur cet appareil ou ce réseau (voir
    // lib/trial-guard.ts) : le compte existe mais sans essai, direction les
    // forfaits avec un message clair.
    if (data.trialAvailable === false) {
      router.push("/pricing?trial=used");
      return;
    }

    // Enchaîne vers l'écran "Ce qui va se passer" / avis clients, qui mène
    // ensuite lui-même aux forfaits — plus de saut direct inscription→forfaits.
    router.push("/welcome");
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
          {en ? "Create your account" : "Crée ton compte"}
        </h1>
        <p style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", marginBottom: 22 }}>
          {en ? "To save your idea and access your plan" : "Pour sauvegarder ton idée et accéder à ton plan"}
        </p>

        <div style={{ marginBottom: 13 }}>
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
            minLength={12}
            maxLength={128}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field-input"
            placeholder={en ? "12 characters minimum" : "12 caractères minimum"}
          />
          <PasswordRules password={password} show={tried} en={en} />
        </div>
        <div style={{ marginBottom: 13 }}>
          <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>{en ? "Confirm the password" : "Confirme le mot de passe"}</label>
          <input
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="field-input"
            placeholder={en ? "Retype your password" : "Retape ton mot de passe"}
          />
        </div>

        {error && <div className="error-text">{error}</div>}

        <button type="submit" disabled={loading} className="btn-primary" style={{ width: "100%", marginTop: 8 }}>
          {loading ? "..." : en ? "Continue" : "Continuer"}
        </button>

        <div style={{ textAlign: "center", marginTop: 14, fontSize: 13, color: "var(--muted)" }}>
          {en ? "Already have an account?" : "Déjà un compte ?"}{" "}
          <Link href="/login" style={{ color: "var(--line)", fontWeight: 600 }}>
            {en ? "Log in" : "Se connecter"}
          </Link>
        </div>

        <div style={{ textAlign: "center", marginTop: 12 }}>
          <Link href={backUrl} style={{ fontSize: 12, color: "var(--muted)" }}>
            {en ? "← Go back" : "← Revenir en arrière"}
          </Link>
        </div>
      </form>
    </div>
  );
}
