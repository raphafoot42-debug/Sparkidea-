import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { LEGAL_INFO } from "@/lib/legal-info";
import { SITE_LANG_COOKIE, toSiteLang } from "@/lib/site-lang";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { BackHomeLink } from "@/components/LegalLayout";
import { BrandMark } from "@/components/BrandLogo";

export const metadata: Metadata = {
  title: "Contact — Spark Idea",
};

// Page Contact (26/12, revue avec Raphaël) : avant, deux cartes grises qui
// faisaient vide. Maintenant un vrai en-tête avec le logo, l'email mis en
// avant comme un vrai bouton, et les liens utiles en 3 petites cartes
// colorées au lieu d'une liste à puces.
export default function ContactPage() {
  const email = LEGAL_INFO.contactEmail;
  const en = toSiteLang(cookies().get(SITE_LANG_COOKIE)?.value) === "en";

  const quickLinks = [
    {
      label: en ? "Forgot your password?" : "Mot de passe oublié ?",
      detail: en ? "Reset it in one click" : "Réinitialise-le en un clic",
      href: "/forgot-password",
    },
    {
      label: en ? "Want to cancel?" : "Envie de résilier ?",
      detail: en ? "From Settings in your dashboard" : "Depuis Paramètres, dans ton tableau de bord",
      href: "/dashboard/settings",
    },
    {
      label: en ? "Pricing and refunds" : "Prix et remboursements",
      detail: en ? "See the terms of sale" : "Voir les conditions générales de vente",
      href: "/cgv",
    },
  ];

  return (
    <main style={{ position: "relative", minHeight: "100vh", background: "var(--bg)", padding: "48px 20px 60px" }}>
      <AnimatedGrid intensity="intense" />
      <div style={{ position: "relative", zIndex: 2, maxWidth: 680, margin: "0 auto" }}>
        <BackHomeLink en={en} />

        <div style={{ textAlign: "center", margin: "36px 0 8px" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: "linear-gradient(135deg, rgba(var(--line-rgb), 0.15), rgba(var(--line2-rgb), 0.15))",
              border: "1px solid rgba(var(--line-rgb), 0.3)",
              marginBottom: 14,
            }}
          >
            <BrandMark size={28} />
          </span>
          <h1 style={{ fontSize: 30, fontWeight: 700 }}>Contact</h1>
        </div>
        <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "var(--text-soft)", textAlign: "center", maxWidth: 480, margin: "0 auto 30px" }}>
          {en
            ? "A question about your project, your subscription, or an issue on the site? Write to us, we reply personally."
            : "Une question sur ton projet, ton abonnement ou un problème sur le site ? Écris-nous, on te répond personnellement."}
        </p>

        <div
          className="panel"
          style={{
            padding: "26px 24px",
            marginBottom: 20,
            textAlign: "center",
            borderColor: "rgba(var(--line-rgb), 0.3)",
            boxShadow: "0 0 30px rgba(var(--line-rgb), 0.08)",
          }}
        >
          <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>
            {en ? "Write to us directly" : "Écris-nous directement"}
          </div>
          {email ? (
            <a href={`mailto:${email}`} className="btn-primary" style={{ display: "inline-flex", fontSize: 16, padding: "10px 24px" }}>
              {email}
            </a>
          ) : (
            <p style={{ fontSize: 14, color: "var(--muted)" }}>
              {en ? "The contact address will be shown here very soon." : "L'adresse de contact sera affichée ici très bientôt."}
            </p>
          )}
        </div>

        <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10, textAlign: "center" }}>
          {en ? "Before you write" : "Avant d'écrire"}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          {quickLinks.map((q) => (
            <Link
              key={q.href}
              href={q.href}
              className="panel"
              style={{
                padding: "16px 16px",
                display: "block",
                background: "rgba(var(--line-rgb), 0.05)",
                border: "1px solid rgba(var(--line-rgb), 0.16)",
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 4 }}>{q.label}</div>
              <div style={{ fontSize: 12.5, color: "var(--text-soft)", lineHeight: 1.5 }}>{q.detail}</div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
