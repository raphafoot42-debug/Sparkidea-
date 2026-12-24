"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSiteLang } from "@/components/LangProvider";
import { readConsent, writeConsent } from "@/lib/cookie-consent";

// Bandeau cookies / vie privée (26/12), affiché tant qu'aucun choix n'a été
// fait. "Gérer mes choix" reste accessible ensuite depuis le pied de page
// (voir Footer.tsx, événement "spark:open-cookies"). Honnête : Spark Idea
// n'a aujourd'hui qu'un seul cookie non indispensable (le parrainage), donc
// un seul réglage est proposé — pas de fausse case "publicité ciblée" pour
// faire "professionnel" alors qu'elle ne servirait à rien.

const T = {
  fr: {
    title: "Spark Idea respecte ta vie privée",
    intro:
      "Pour fonctionner, créer ton compte et te contacter si besoin (connexion, sécurité, factures), Spark Idea a besoin de tes coordonnées. Les analyses et plans que Spark te donne t'aident vraiment à prendre les bonnes décisions pour réussir — la suite, elle, t'appartient.",
    cookiesIntro: "Côté cookies : seuls ceux indispensables au fonctionnement du site sont toujours actifs. Un seul autre cookie existe, optionnel, détaillé ci-dessous.",
    acceptAll: "Tout accepter",
    manage: "Gérer mes choix",
    save: "Enregistrer mes choix",
    back: "← Retour",
    essentialTitle: "Cookies indispensables",
    essentialDesc: "Connexion, sécurité du compte, protection contre les abus. Toujours actifs : le site ne peut pas fonctionner sans eux.",
    referralTitle: "Cookie de parrainage",
    referralDesc: "Si tu arrives via le lien d'un partenaire, ce cookie lui attribue ton inscription. Aucun effet si tu n'arrives pas par ce type de lien.",
    always: "Toujours actif",
    moreBefore: "En savoir plus : notre page",
    moreCookies: "Cookies",
    moreMid: "et notre page",
    morePrivacy: "Confidentialité",
  },
  en: {
    title: "Spark Idea respects your privacy",
    intro:
      "To work, create your account and contact you if needed (sign-in, security, invoices), Spark Idea needs your contact details. The analyses and plans Spark gives you really help you make the right calls to succeed — what happens next is up to you.",
    cookiesIntro: "On cookies: only the ones needed for the site to work are always on. One other, optional cookie exists, detailed below.",
    acceptAll: "Accept all",
    manage: "Manage my choices",
    save: "Save my choices",
    back: "← Back",
    essentialTitle: "Essential cookies",
    essentialDesc: "Sign-in, account security, abuse protection. Always on: the site cannot work without them.",
    referralTitle: "Referral cookie",
    referralDesc: "If you arrive via a partner's link, this cookie credits your sign-up to them. No effect otherwise.",
    always: "Always on",
    moreBefore: "Learn more: our",
    moreCookies: "Cookies page",
    moreMid: "and our",
    morePrivacy: "Privacy page",
  },
} as const;

export function CookieConsent() {
  const lang = useSiteLang();
  const t = T[lang] ?? T.fr;
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState(false);
  const [referral, setReferral] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!readConsent()) setOpen(true);
    const reopen = () => {
      setReferral(readConsent()?.referral ?? false);
      setOpen(true);
      setPanel(true);
    };
    window.addEventListener("spark:open-cookies", reopen);
    return () => window.removeEventListener("spark:open-cookies", reopen);
  }, []);

  useEffect(() => {
    if (!panel) return;
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setPanel(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [panel]);

  function apply(consent: { referral: boolean }) {
    const full = { ...consent, at: new Date().toISOString() };
    writeConsent(full);
    window.dispatchEvent(new CustomEvent("spark:consent-changed", { detail: full }));
    setOpen(false);
    setPanel(false);
  }

  function acceptAll() {
    apply({ referral: true });
  }

  function saveChoices() {
    apply({ referral });
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.title}
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 500,
        display: "flex",
        justifyContent: "center",
        padding: "14px 16px calc(14px + env(safe-area-inset-bottom))",
      }}
    >
      <div
        ref={panelRef}
        style={{
          width: "100%",
          maxWidth: 640,
          background: "var(--panel)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          boxShadow: "0 12px 40px rgba(0,0,0,0.35)",
          padding: 18,
        }}
      >
        {!panel ? (
          <>
            <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 6 }}>{t.title}</div>
            <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, margin: "0 0 10px" }}>{t.intro}</p>
            <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, margin: "0 0 14px" }}>{t.cookiesIntro}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button
                type="button"
                onClick={acceptAll}
                style={{
                  flex: "1 1 160px",
                  padding: "10px 16px",
                  borderRadius: 10,
                  border: "none",
                  fontWeight: 700,
                  fontSize: 13.5,
                  color: "var(--on-accent)",
                  background: "linear-gradient(90deg, var(--line), var(--line2))",
                  cursor: "pointer",
                }}
              >
                {t.acceptAll}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReferral(readConsent()?.referral ?? false);
                  setPanel(true);
                }}
                style={{
                  flex: "1 1 160px",
                  padding: "10px 16px",
                  borderRadius: 10,
                  border: "1px solid var(--border)",
                  background: "transparent",
                  color: "var(--text)",
                  fontWeight: 600,
                  fontSize: 13.5,
                  cursor: "pointer",
                }}
              >
                {t.manage}
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setPanel(false)}
              style={{ background: "none", border: "none", color: "var(--muted)", fontSize: 12.5, cursor: "pointer", padding: 0, marginBottom: 10 }}
            >
              {t.back}
            </button>
            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 14 }}>
              <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", marginBottom: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>{t.essentialTitle}</span>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>{t.always}</span>
                </div>
                <p style={{ fontSize: 12, color: "var(--muted)", margin: 0, lineHeight: 1.5 }}>{t.essentialDesc}</p>
              </div>
              <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", marginBottom: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>{t.referralTitle}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={referral}
                    onClick={() => setReferral((v) => !v)}
                    style={{
                      width: 38,
                      height: 22,
                      borderRadius: 999,
                      border: "1px solid var(--border)",
                      background: referral ? "var(--line)" : "var(--surface-subtle)",
                      position: "relative",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        position: "absolute",
                        top: 2,
                        left: referral ? 18 : 2,
                        width: 16,
                        height: 16,
                        borderRadius: "50%",
                        background: "#fff",
                        transition: "left 0.15s",
                      }}
                    />
                  </button>
                </div>
                <p style={{ fontSize: 12, color: "var(--muted)", margin: 0, lineHeight: 1.5 }}>{t.referralDesc}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={saveChoices}
              style={{
                width: "100%",
                padding: "10px 16px",
                borderRadius: 10,
                border: "none",
                fontWeight: 700,
                fontSize: 13.5,
                color: "var(--on-accent)",
                background: "linear-gradient(90deg, var(--line), var(--line2))",
                cursor: "pointer",
                marginBottom: 10,
              }}
            >
              {t.save}
            </button>
          </>
        )}
        <p style={{ fontSize: 11, color: "var(--muted)", margin: 0 }}>
          {t.moreBefore}{" "}
          <Link href="/cookies" style={{ color: "var(--muted)", textDecoration: "underline" }}>
            {t.moreCookies}
          </Link>{" "}
          {t.moreMid}{" "}
          <Link href="/confidentialite" style={{ color: "var(--muted)", textDecoration: "underline" }}>
            {t.morePrivacy}
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
