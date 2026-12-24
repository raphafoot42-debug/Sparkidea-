"use client";

import { useEffect } from "react";
import { hasReferralConsent } from "@/lib/cookie-consent";

const PENDING_KEY = "spark_pending_click_id";

function setAffitorCookie(clickId: string) {
  const expires = new Date();
  expires.setTime(expires.getTime() + 30 * 24 * 60 * 60 * 1000);
  document.cookie = `affitor_click_id=${encodeURIComponent(
    clickId
  )};expires=${expires.toUTCString()};path=/;SameSite=Lax`;
}

// Attribution à un partenaire (26/12) : ce cookie n'est posé que si le
// visiteur a accepté le cookie de parrainage (bandeau vie privée, voir
// components/CookieConsent.tsx). Si le choix n'est pas encore fait au moment
// où le lien partenaire est ouvert, l'identifiant est gardé en mémoire de
// session (pas un cookie) et posé seulement si "Tout accepter" est choisi.
export function AffitorTracker() {
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const clickId =
        params.get("affitor_click_id") ||
        params.get("click_id") ||
        params.get("clickid") ||
        params.get("ref") ||
        params.get("via") ||
        params.get("aff");

      if (clickId) {
        if (hasReferralConsent()) setAffitorCookie(clickId);
        else sessionStorage.setItem(PENDING_KEY, clickId);
      }
    } catch {
      // Ignorer silencieusement si inaccessible (SSR, restrictions navigateur, etc.)
    }

    const onConsent = (e: Event) => {
      try {
        const accepted = (e as CustomEvent<{ referral: boolean }>).detail?.referral;
        const pending = sessionStorage.getItem(PENDING_KEY);
        if (accepted && pending) {
          setAffitorCookie(pending);
          sessionStorage.removeItem(PENDING_KEY);
        }
      } catch {
        // Ignorer silencieusement.
      }
    };
    window.addEventListener("spark:consent-changed", onConsent);
    return () => window.removeEventListener("spark:consent-changed", onConsent);
  }, []);

  return null;
}
