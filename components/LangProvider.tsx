"use client";

import { createContext, useContext } from "react";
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

// Petit sélecteur FR | EN, discret, pour l'en-tête des pages publiques.
export function LangSwitch() {
  const lang = useSiteLang();
  return (
    <div
      role="group"
      aria-label={lang === "en" ? "Language" : "Langue"}
      style={{ display: "inline-flex", border: "1px solid var(--border)", borderRadius: 999, padding: 2, gap: 2 }}
    >
      {(["fr", "en"] as const).map((value) => {
        const active = lang === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => !active && setSiteLang(value)}
            aria-pressed={active}
            style={{
              border: "none",
              cursor: active ? "default" : "pointer",
              borderRadius: 999,
              padding: "4px 9px",
              fontSize: 11.5,
              fontWeight: 600,
              letterSpacing: "0.04em",
              background: active ? "var(--surface-subtle)" : "transparent",
              color: active ? "var(--text)" : "var(--muted)",
            }}
          >
            {value.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
