"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSiteLang } from "@/components/LangProvider";
import { readConsent, writeConsent } from "@/lib/cookie-consent";

// Fenêtre d'acceptation des conditions (26/12), centrée, bloquante : il faut
// cocher la case puis appuyer sur "Accepter et continuer" pour utiliser le
// site, pas de fermeture en tapant à côté. Elle couvre en un seul geste les
// CGV, la Confidentialité et les Cookies (liens vers les pages existantes,
// pas de texte réécrit ici). Rouvrable en lecture seule depuis le pied de
// page ("Gérer les cookies", événement "spark:open-cookies") : une fois
// acceptées, les conditions ne sont pas bloquantes une deuxième fois.
//
// Les pages des conditions elles-mêmes (EXEMPT_PATHS) ne sont jamais
// bloquées : sinon, impossible de les lire avant d'accepter (26/12, bug
// signalé). Dès qu'on revient sur une autre page sans avoir accepté, la
// fenêtre réapparaît.
//
// Le seul cookie non indispensable aujourd'hui est le parrainage
// (affitor_click_id) : accepter ici l'active, voir lib/cookie-consent.ts et
// components/AffitorTracker.tsx. Les cookies indispensables (session,
// sécurité) fonctionnent de toute façon, avec ou sans ce choix.

const EXEMPT_PATHS = ["/cgv", "/confidentialite", "/cookies", "/mentions-legales"];

const T = {
  fr: {
    title: "Avant de continuer",
    intro: "Pour utiliser Spark Idea, il faut accepter nos conditions.",
    checkboxBefore: "J'accepte les",
    cgv: "Conditions générales de vente",
    mid1: ", la",
    privacy: "Confidentialité",
    mid2: "et les",
    cookies: "Cookies",
    checkboxAfter: "de Spark Idea.",
    accept: "Accepter et continuer",
    alreadyTitle: "Tu as déjà accepté les conditions de Spark Idea",
    alreadyDesc: "Tu peux les relire à tout moment.",
    withdraw: "Retirer mon accord",
    close: "Fermer",
  },
  en: {
    title: "Before you continue",
    intro: "To use Spark Idea, you need to accept our terms.",
    checkboxBefore: "I accept Spark Idea's",
    cgv: "Terms of sale",
    mid1: ",",
    privacy: "Privacy policy",
    mid2: "and",
    cookies: "Cookies policy",
    checkboxAfter: ".",
    accept: "Accept and continue",
    alreadyTitle: "You've already accepted Spark Idea's terms",
    alreadyDesc: "You can read them again any time.",
    withdraw: "Withdraw my agreement",
    close: "Close",
  },
} as const;

export function CookieConsent() {
  const lang = useSiteLang();
  const t = T[lang] ?? T.fr;
  const pathname = usePathname() || "/";
  const exempt = EXEMPT_PATHS.includes(pathname);
  const [open, setOpen] = useState(false);
  const [alreadyAccepted, setAlreadyAccepted] = useState(false);
  const [checked, setChecked] = useState(false);

  // Se réévalue à chaque page : bloque partout sauf sur les pages des
  // conditions elles-mêmes, qu'on doit pouvoir lire sans être bloqué.
  useEffect(() => {
    setOpen(!readConsent() && !exempt);
  }, [pathname, exempt]);

  useEffect(() => {
    const reopen = () => {
      setAlreadyAccepted(!!readConsent());
      setChecked(false);
      setOpen(true);
    };
    window.addEventListener("spark:open-cookies", reopen);
    return () => window.removeEventListener("spark:open-cookies", reopen);
  }, []);

  function accept() {
    const full = { referral: true, at: new Date().toISOString() };
    writeConsent(full);
    window.dispatchEvent(new CustomEvent("spark:consent-changed", { detail: full }));
    setOpen(false);
  }

  function withdraw() {
    document.cookie = "spark_consent=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    setAlreadyAccepted(false);
    setChecked(false);
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.title}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 600,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        background: "var(--overlay)",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          background: "var(--panel)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          boxShadow: "0 12px 40px rgba(0,0,0,0.35)",
          padding: 20,
        }}
      >
        {alreadyAccepted ? (
          <>
            <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 6 }}>{t.alreadyTitle}</div>
            <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, margin: "0 0 14px" }}>{t.alreadyDesc}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
              <LegalLink href="/cgv" label={t.cgv} />
              <LegalLink href="/confidentialite" label={t.privacy} />
              <LegalLink href="/cookies" label={t.cookies} />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" onClick={withdraw} style={outlineBtn}>
                {t.withdraw}
              </button>
              <button type="button" onClick={() => setOpen(false)} style={primaryBtn}>
                {t.close}
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 6 }}>{t.title}</div>
            <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, margin: "0 0 16px" }}>{t.intro}</p>
            <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 18, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
              />
              <span style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                {t.checkboxBefore} <LegalLink href="/cgv" label={t.cgv} inline />
                {t.mid1} <LegalLink href="/confidentialite" label={t.privacy} inline />{" "}
                {t.mid2} <LegalLink href="/cookies" label={t.cookies} inline /> {t.checkboxAfter}
              </span>
            </label>
            <button type="button" disabled={!checked} onClick={accept} style={{ ...primaryBtn, width: "100%", opacity: checked ? 1 : 0.5, cursor: checked ? "pointer" : "not-allowed" }}>
              {t.accept}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function LegalLink({ href, label, inline }: { href: string; label: string; inline?: boolean }) {
  return (
    <Link
      href={href}
      style={inline ? { color: "var(--text)", textDecoration: "underline", fontWeight: 600 } : { ...outlineBtn, display: "inline-block", textDecoration: "none", fontSize: 12 }}
    >
      {label}
    </Link>
  );
}

const primaryBtn: React.CSSProperties = {
  padding: "10px 16px",
  borderRadius: 10,
  border: "none",
  fontWeight: 700,
  fontSize: 13.5,
  color: "var(--on-accent)",
  background: "linear-gradient(90deg, var(--line), var(--line2))",
};

const outlineBtn: React.CSSProperties = {
  padding: "10px 16px",
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text)",
  fontWeight: 600,
  fontSize: 13,
  cursor: "pointer",
};
