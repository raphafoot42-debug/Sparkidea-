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
  const consumed = useRef(false);

  useEffect(() => {
    if (consumed.current) return;
    consumed.current = true;
    try {
      const secret = sessionStorage.getItem("spark_checkout_secret");
      sessionStorage.removeItem("spark_checkout_secret");
      if (secret) setClientSecret(secret);
      else setMissing(true);
    } catch {
      setMissing(true);
    }
  }, []);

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
      <EmbeddedCheckoutProvider stripe={stripePromise} options={{ clientSecret }}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  );
}
