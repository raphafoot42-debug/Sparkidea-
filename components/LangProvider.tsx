"use client";

import { createContext, useContext, useState } from "react";
import { SITE_LANG_COOKIE, type SiteLang } from "@/lib/site-lang";

const LangContext = createContext<SiteLang>("fr");

// La langue est lue côté serveur (cookie) dans app/layout.tsx et transmise
// ici : la page s'affiche directement dans la bonne langue, sans flash.
export function LangProvider({ lang, children }: { lang: SiteLang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export function useSiteLang(): SiteLang {
  return useContext(LangContext);
}

export function setSiteLang(lang: SiteLang) {
  document.cookie = `${SITE_LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
  window.location.reload();
}

// Icône globe + menu déroulant (26/12, revu avec Raphaël, à la place du
// bouton FR | EN) : discret, en noir et blanc, le français reste la langue
// de base par défaut tant que le visiteur n'a rien changé.
function GlobeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.8 2.6 4.3 5.7 4.3 9s-1.5 6.4-4.3 9c-2.8-2.6-4.3-5.7-4.3-9S9.2 5.6 12 3Z" />
    </svg>
  );
}

export function LangSwitch() {
  const lang = useSiteLang();
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={lang === "en" ? "Language" : "Langue"}
        aria-expanded={open}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          border: "1px solid var(--border)",
          borderRadius: 999,
          padding: "6px 11px",
          background: "transparent",
          color: "var(--text)",
          cursor: "pointer",
          fontSize: 11.5,
          fontWeight: 600,
          letterSpacing: "0.04em",
        }}
      >
        <GlobeIcon />
        {lang.toUpperCase()}
      </button>
      {open && (
        <>
          <div aria-hidden onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 19 }} />
          <div
            className="panel"
            role="menu"
            style={{
              position: "absolute",
              top: "calc(100% + 6px)",
              right: 0,
              zIndex: 20,
              minWidth: 140,
              padding: 5,
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            {(["fr", "en"] as const).map((value) => {
              const active = lang === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setOpen(false);
                    if (!active) setSiteLang(value);
                  }}
                  style={{
                    textAlign: "left",
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: "none",
                    background: active ? "var(--surface-subtle)" : "transparent",
                    color: "var(--text)",
                    fontSize: 13,
                    fontWeight: active ? 600 : 400,
                    cursor: "pointer",
                  }}
                >
                  {value === "fr" ? "Français" : "English"}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
