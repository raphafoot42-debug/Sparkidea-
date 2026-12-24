"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSiteLang } from "@/components/LangProvider";
import { BrandMark } from "./BrandLogo";

// Pied de page des pages publiques : liens légaux obligatoires + contact.
// Masqué dans l'espace connecté (dashboard, carte mentale plein écran),
// l'admin et les pages de partage, où il gênerait l'interface.
const HIDDEN_PREFIXES = ["/dashboard", "/result", "/admin", "/share"];

const LINKS = [
  { href: "/mentions-legales", label: "Mentions légales", en: "Legal notice" },
  { href: "/cgv", label: "CGV", en: "Terms of sale" },
  { href: "/confidentialite", label: "Confidentialité", en: "Privacy" },
  { href: "/cookies", label: "Cookies", en: "Cookies" },
  { href: "/contact", label: "Contact", en: "Contact" },
];

export function Footer() {
  const pathname = usePathname() || "/";
  // Anglais seulement sur les pages traduites (accueil et forfaits).
  const siteLang = useSiteLang();
  const en = siteLang === "en" && (pathname === "/" || pathname === "/pricing");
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
        <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 600 }}>
          <BrandMark size={18} />
          Spark Idea <span style={{ color: "var(--muted)", fontWeight: 400 }}>· © {new Date().getFullYear()}</span>
        </div>
        <nav style={{ display: "flex", flexWrap: "wrap", gap: "8px 18px" }} aria-label={en ? "Legal information" : "Informations légales"}>
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} style={{ fontSize: 12.5, color: "var(--muted)" }}>
              {en ? link.en : link.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("spark:open-cookies"))}
            style={{ fontSize: 12.5, color: "var(--muted)", background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit" }}
          >
            {en ? "Manage cookies" : "Gérer les cookies"}
          </button>
        </nav>
      </div>
    </footer>
  );
}
