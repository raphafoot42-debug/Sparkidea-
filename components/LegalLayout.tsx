import Link from "next/link";
import { LEGAL_INFO } from "@/lib/legal-info";
import { AnimatedGrid } from "@/components/AnimatedGrid";

// Mise en page commune des pages légales (mentions légales, CGV,
// confidentialité, cookies) : lisible, sobre, aux couleurs du site.

export type LegalSection = {
  title: string;
  paragraphs: string[];
};

// Lien "retour" coloré (26/12, revu avec Raphaël) : avant, une simple ligne
// grise discrète ("une ligne morte") — maintenant une pastille colorée, dans
// les mêmes tons que le reste du site (cyan/violet), réutilisée PARTOUT où
// ce type de lien apparaît (pages légales, Contact, connexion, inscription,
// mot de passe oublié, sécuriser le compte) — jamais plus de version grise.
export function BackHomeLink({ en = false, href = "/", label }: { en?: boolean; href?: string; label?: string }) {
  return (
    <Link
      href={href}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 13,
        fontWeight: 600,
        padding: "7px 16px 7px 12px",
        borderRadius: 999,
        background: "linear-gradient(90deg, rgba(var(--line-rgb), 0.12), rgba(var(--line2-rgb), 0.12))",
        border: "1px solid rgba(var(--line-rgb), 0.3)",
        color: "var(--line)",
      }}
    >
      <span aria-hidden>←</span>
      {label ?? (en ? "Back to home" : "Retour à l'accueil")}
    </Link>
  );
}

export function LegalLayout({
  title,
  intro,
  sections,
}: {
  title: string;
  intro?: string;
  sections: LegalSection[];
}) {
  return (
    <main style={{ position: "relative", minHeight: "100vh", background: "var(--bg)", padding: "48px 20px 32px" }}>
      <AnimatedGrid intensity="intense" />
      <div style={{ position: "relative", zIndex: 2, maxWidth: 760, margin: "0 auto" }}>
        <BackHomeLink />
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: "18px 0 6px" }}>{title}</h1>
        <p style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 28 }}>
          Dernière mise à jour : {LEGAL_INFO.lastUpdate}
        </p>
        {intro && (
          <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "var(--text)", marginBottom: 28 }}>{intro}</p>
        )}
        {sections.map((section) => (
          <section key={section.title} className="panel" style={{ padding: "20px 22px", marginBottom: 14 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 10 }}>{section.title}</h2>
            {section.paragraphs.map((p, i) => (
              <p key={i} style={{ fontSize: 14, lineHeight: 1.7, color: "var(--text-soft)", marginTop: i === 0 ? 0 : 10 }}>
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
