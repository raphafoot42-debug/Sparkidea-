import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { LEGAL_INFO } from "@/lib/legal-info";
import { SITE_LANG_COOKIE, toSiteLang } from "@/lib/site-lang";
import { AnimatedGrid } from "@/components/AnimatedGrid";

export const metadata: Metadata = {
  title: "Contact — Spark Idea",
};

export default function ContactPage() {
  const email = LEGAL_INFO.contactEmail;
  const en = toSiteLang(cookies().get(SITE_LANG_COOKIE)?.value) === "en";

  return (
    <main style={{ position: "relative", minHeight: "100vh", background: "var(--bg)", padding: "48px 20px 32px" }}>
      <AnimatedGrid intensity="discrete" />
      <div style={{ position: "relative", zIndex: 2, maxWidth: 620, margin: "0 auto" }}>
        <Link href="/" style={{ fontSize: 13, color: "var(--muted)" }}>
          {en ? "← Back to home" : "← Retour à l'accueil"}
        </Link>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: "18px 0 10px" }}>Contact</h1>
        <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "var(--text-soft)", marginBottom: 24 }}>
          {en
            ? "A question about your project, your subscription, or an issue on the site? Write to us, we reply personally."
            : "Une question sur ton projet, ton abonnement ou un problème sur le site ? Écris-nous, on te répond personnellement."}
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
            <p style={{ fontSize: 14, color: "var(--muted)" }}>{en ? "The contact address will be shown here very soon." : "L'adresse de contact sera affichée ici très bientôt."}</p>
          )}
        </div>

        <div className="panel" style={{ padding: "22px 24px" }}>
          <div style={{ fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>
            {en ? "Before you write" : "Avant d'écrire"}
          </div>
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, fontSize: 14, color: "var(--text-soft)", lineHeight: 1.6 }}>
            <li>
              {en ? (
                <>• Forgot your password: <Link href="/forgot-password" style={{ color: "var(--line)" }}>reset it here</Link>.</>
              ) : (
                <>• Mot de passe oublié : <Link href="/forgot-password" style={{ color: "var(--line)" }}>réinitialise-le ici</Link>.</>
              )}
            </li>
            <li>
              {en ? (
                <>• Cancel your subscription: from <strong>Settings</strong> in your dashboard.</>
              ) : (
                <>• Résilier ton abonnement : depuis <strong>Paramètres</strong> dans ton tableau de bord.</>
              )}
            </li>
            <li>
              {en ? (
                <>• Pricing, trial and refunds: see the <Link href="/cgv" style={{ color: "var(--line)" }}>terms of sale (in French)</Link>.</>
              ) : (
                <>• Prix, essai et remboursements : voir les <Link href="/cgv" style={{ color: "var(--line)" }}>conditions générales de vente</Link>.</>
              )}
            </li>
          </ul>
        </div>
      </div>
    </main>
  );
}
