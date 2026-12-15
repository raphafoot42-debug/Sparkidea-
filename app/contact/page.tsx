import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_INFO } from "@/lib/legal-info";

export const metadata: Metadata = {
  title: "Contact — Spark Idea",
};

export default function ContactPage() {
  const email = LEGAL_INFO.contactEmail;

  return (
    <main style={{ minHeight: "100vh", background: "var(--bg)", padding: "48px 20px 32px" }}>
      <div style={{ maxWidth: 620, margin: "0 auto" }}>
        <Link href="/" style={{ fontSize: 13, color: "var(--muted)" }}>
          ← Retour à l&apos;accueil
        </Link>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: "18px 0 10px" }}>Contact</h1>
        <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "var(--text-soft)", marginBottom: 24 }}>
          Une question sur ton projet, ton abonnement ou un problème sur le site ? Écris-nous, on te répond
          personnellement.
        </p>

        <div className="panel" style={{ padding: "22px 24px", marginBottom: 14 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
            Email
          </div>
          {email ? (
            <a href={`mailto:${email}`} style={{ fontSize: 17, fontWeight: 600, color: "var(--line)" }}>
              {email}
            </a>
          ) : (
            <p style={{ fontSize: 14, color: "var(--muted)" }}>L&apos;adresse de contact sera affichée ici très bientôt.</p>
          )}
        </div>

        <div className="panel" style={{ padding: "22px 24px" }}>
          <div style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>
            Avant d&apos;écrire
          </div>
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, fontSize: 14, color: "var(--text-soft)", lineHeight: 1.6 }}>
            <li>
              • Mot de passe oublié : <Link href="/forgot-password" style={{ color: "var(--line)" }}>réinitialise-le ici</Link>.
            </li>
            <li>
              • Résilier ton abonnement : depuis <strong>Paramètres</strong> dans ton tableau de bord.
            </li>
            <li>
              • Prix, essai et remboursements : voir les <Link href="/cgv" style={{ color: "var(--line)" }}>conditions générales de vente</Link>.
            </li>
          </ul>
        </div>
      </div>
    </main>
  );
}
