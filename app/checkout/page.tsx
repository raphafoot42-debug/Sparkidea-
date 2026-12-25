"use client";

import { useEffect, useRef, useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { useSiteLang } from "@/components/LangProvider";

// Paiement intégré (26/12, décidé avec Raphaël) : affiché ici, sur Spark
// Idea, plutôt que de rediriger vers une page Stripe à part — Stripe fait le
// paiement en coulisses (voir app/api/stripe/checkout, qui crée la session
// en ui_mode "embedded" et renvoie le clientSecret stocké juste avant la
// navigation ici).
const stripePromise = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
  ? loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)
  : null;

export default function CheckoutPage() {
  const en = useSiteLang() === "en";
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [yearly, setYearly] = useState(false);
  const [promoState, setPromoState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [promoError, setPromoError] = useState<string | null>(null);
  const consumed = useRef(false);

  useEffect(() => {
    if (consumed.current) return;
    consumed.current = true;
    try {
      const secret = sessionStorage.getItem("spark_checkout_secret");
      sessionStorage.removeItem("spark_checkout_secret");
      const interval = sessionStorage.getItem("spark_checkout_interval");
      sessionStorage.removeItem("spark_checkout_interval");
      setYearly(interval === "yearly");
      if (secret) setClientSecret(secret);
      else setMissing(true);
    } catch {
      setMissing(true);
    }
  }, []);

  // Code de bienvenue -10% (26/12) : seulement à l'année, voir lib/promo.ts.
  // Envoyé à l'email du compte déjà connecté, pas de champ à ressaisir.
  async function requestPromoCode() {
    setPromoState("sending");
    setPromoError(null);
    try {
      const res = await fetch("/api/promo/welcome", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPromoError(data.error ?? (en ? "Couldn't send the code, try again in a moment." : "Impossible d'envoyer le code, réessaie dans un instant."));
        setPromoState("error");
        return;
      }
      setPromoState("sent");
    } catch {
      setPromoError(en ? "Can't reach the server, check your connection." : "Impossible de contacter le serveur, vérifie ta connexion.");
      setPromoState("error");
    }
  }

  if (missing) {
    return (
      <div style={{ maxWidth: 480, margin: "80px auto", padding: "0 16px", textAlign: "center" }}>
        <p style={{ fontSize: 14, color: "var(--muted)" }}>
          {en ? "Your payment session has expired. Please choose a plan again." : "Ta session de paiement a expiré. Choisis à nouveau ton forfait."}
        </p>
        <a href="/pricing" style={{ color: "var(--text)", textDecoration: "underline", fontWeight: 600 }}>
          {en ? "Back to plans" : "Retour aux forfaits"}
        </a>
      </div>
    );
  }

  if (!clientSecret || !stripePromise) {
    return <div style={{ minHeight: "60vh" }} />;
  }

  return (
    <div style={{ maxWidth: 560, margin: "0 auto", padding: "32px 16px" }}>
      {yearly && (
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: 10,
            padding: "12px 14px",
            marginBottom: 18,
            fontSize: 13,
          }}
        >
          {promoState === "sent" ? (
            <span style={{ color: "var(--muted)" }}>
              {en ? "Code sent — check your email, then paste it in the \"Promo code\" field below." : "Code envoyé — regarde tes emails, puis colle-le dans le champ \"Code promo\" juste en dessous."}
            </span>
          ) : (
            <>
              <span style={{ color: "var(--muted)" }}>
                {en ? "No promo code yet? " : "Pas encore de code promo ? "}
              </span>
              <button
                onClick={requestPromoCode}
                disabled={promoState === "sending"}
                style={{ background: "none", border: "none", padding: 0, color: "var(--text)", textDecoration: "underline", fontWeight: 600, cursor: "pointer" }}
              >
                {promoState === "sending" ? (en ? "Sending…" : "Envoi…") : en ? "Get -10% by email" : "Recevoir -10% par email"}
              </button>
              {promoError && <div style={{ color: "var(--danger, #d4524f)", marginTop: 6 }}>{promoError}</div>}
            </>
          )}
        </div>
      )}
      <EmbeddedCheckoutProvider stripe={stripePromise} options={{ clientSecret }}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
      <div style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", marginTop: 18, lineHeight: 1.6 }}>
        {en
          ? "Payment secured by Stripe. We never see or store your card number, and your data is never resold."
          : "Paiement sécurisé par Stripe. Nous ne voyons ni ne stockons jamais ton numéro de carte, et tes données ne sont jamais revendues."}
      </div>
    </div>
  );
}
