"use client";

import { useState } from "react";
import { useSiteLang } from "./LangProvider";

// Bouton « Donner mon avis » du tableau de bord (14/12, demandé par Raphaël) :
// le client met une note de 1 à 5 étoiles et écrit ce qu'il veut (ce qui lui
// plaît, ce qui bloque, ce qui manque). Les avis arrivent dans /admin.
// Monté par DrawerNav, donc présent sur toutes les pages du tableau de bord.
// zIndex 19 : sous le chat des actions sur mobile (21), qui doit rester devant.

const LABELS = ["", "Très déçu", "Déçu", "Correct", "Bien", "Excellent"];
const LABELS_EN = ["", "Very disappointed", "Disappointed", "OK", "Good", "Excellent"];

export function FeedbackWidget() {
  const en = useSiteLang() === "en";
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  function close() {
    setOpen(false);
    if (sent) {
      setSent(false);
      setRating(0);
      setMessage("");
    }
    setError(null);
  }

  async function send() {
    if (rating < 1) {
      setError(en ? "Choose a rating first." : "Choisis d'abord une note.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, message, page: window.location.pathname.slice(0, 120) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? (en ? "Sending failed. Try again in a moment." : "L'envoi n'a pas marché. Réessaie dans un moment."));
      } else {
        setSent(true);
      }
    } catch {
      setError(en ? "Can't reach the server, check your connection." : "Impossible de contacter le serveur, vérifie ta connexion.");
    }
    setSending(false);
  }

  const shown = hover || rating;
  const labels = en ? LABELS_EN : LABELS;

  return (
    <>
      <button
        onClick={() => (open ? close() : setOpen(true))}
        aria-label={en ? "Give my feedback on Spark Idea" : "Donner mon avis sur Spark Idea"}
        style={{
          position: "fixed",
          left: 14,
          bottom: 14,
          zIndex: 19,
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "8px 13px",
          borderRadius: 999,
          background: "var(--panel)",
          border: "1px solid var(--border)",
          color: "var(--text)",
          fontSize: 12.5,
          cursor: "pointer",
          backdropFilter: "blur(6px)",
          boxShadow: "0 6px 20px rgba(0,0,0,0.25)",
        }}
      >
        <span style={{ color: "var(--warning)" }}>★</span> {en ? "Give feedback" : "Donner mon avis"}
      </button>

      {open && (
        <div
          className="panel"
          role="dialog"
          aria-label={en ? "Your feedback on Spark Idea" : "Ton avis sur Spark Idea"}
          style={{
            position: "fixed",
            left: 14,
            bottom: 60,
            zIndex: 45,
            width: "min(340px, calc(100vw - 28px))",
            padding: "18px 18px 16px",
            boxShadow: "0 20px 60px rgba(0,0,0,0.5)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{sent ? (en ? "Thanks for your feedback!" : "Merci pour ton avis !") : en ? "Your feedback on Spark Idea" : "Ton avis sur Spark Idea"}</div>
            <button
              onClick={close}
              aria-label={en ? "Close" : "Fermer"}
              style={{ background: "none", border: "none", color: "var(--muted)", fontSize: 18, cursor: "pointer", lineHeight: 1 }}
            >
              ×
            </button>
          </div>

          {sent ? (
            <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.55, marginTop: 10 }}>
              {en ? "We read every bit of feedback to improve the site. Feel free to send another one anytime." : "On lit chaque avis pour améliorer le site. Tu peux en renvoyer un autre quand tu veux."}
            </p>
          ) : (
            <>
              <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, marginTop: 6 }}>
                {en ? "What you like, what's blocking you, what's missing: it all helps us improve the site." : "Ce qui te plaît, ce qui bloque, ce qui manque : tout nous aide à améliorer le site."}
              </p>

              <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 14 }} onMouseLeave={() => setHover(0)}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    onClick={() => setRating(n)}
                    onMouseEnter={() => setHover(n)}
                    aria-label={en ? `${n} star${n > 1 ? "s" : ""}` : `${n} étoile${n > 1 ? "s" : ""}`}
                    aria-pressed={rating === n}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 2,
                      fontSize: 28,
                      lineHeight: 1,
                      cursor: "pointer",
                      color: n <= shown ? "var(--warning)" : "var(--border)",
                      transition: "color 0.15s",
                    }}
                  >
                    ★
                  </button>
                ))}
                <span style={{ fontSize: 12.5, color: "var(--muted)", marginLeft: 8 }}>{labels[shown]}</span>
              </div>

              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                rows={4}
                className="field-input"
                placeholder={en ? "Write whatever you want (optional)…" : "Écris ce que tu veux (facultatif)…"}
                style={{ marginTop: 14, width: "100%", resize: "vertical", fontFamily: "inherit" }}
              />

              {error && (
                <p className="error-text" style={{ marginTop: 8, fontSize: 12.5 }}>
                  {error}
                </p>
              )}

              <button className="btn-primary" onClick={send} disabled={sending || rating < 1} style={{ marginTop: 12, width: "100%" }}>
                {sending ? (en ? "Sending..." : "Envoi...") : en ? "Send my feedback" : "Envoyer mon avis"}
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
