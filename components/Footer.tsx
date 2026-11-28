"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Pied de page des pages publiques : liens légaux obligatoires + contact.
// Masqué dans l'espace connecté (dashboard, carte mentale plein écran),
// l'admin et les pages de partage, où il gênerait l'interface.
const HIDDEN_PREFIXES = ["/dashboard", "/result", "/admin", "/share"];

const LINKS = [
  { href: "/mentions-legales", label: "Mentions légales" },
  { href: "/cgv", label: "CGV" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/cookies", label: "Cookies" },
  { href: "/contact", label: "Contact" },
];

export function Footer() {
  const pathname = usePathname() || "/";
  if (HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;

  return (
    <footer
      style={{
        position: "relative",
        zIndex: 2,
        borderTop: "1px solid var(--border)",
        background: "var(--bg)",
        padding: "22px 20px 28px",
      }}
    >
      <div
        style={{
          maxWidth: 1000,
          margin: "0 auto",
          display: "flex",
          flexWrap: "wrap",
          gap: "10px 22px",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 600 }}>
          ◆ Spark Idea <span style={{ color: "var(--muted)", fontWeight: 400 }}>· © {new Date().getFullYear()}</span>
        </div>
        <nav style={{ display: "flex", flexWrap: "wrap", gap: "8px 18px" }} aria-label="Informations légales">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} style={{ fontSize: 12.5, color: "var(--muted)" }}>
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
