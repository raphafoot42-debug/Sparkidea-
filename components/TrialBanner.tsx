"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { trialMsRemaining } from "@/lib/trial";
import { useSiteLang } from "./LangProvider";

type Props = {
  trialStartedAt: Date | null;
  // Messages de l'essai qui restent (8 en tout, lib/trial-messages.ts).
  messagesLeft: number;
};

// Affiché uniquement pour un utilisateur en essai gratuit (subscriptionStatus
// === "TRIAL") — le composant appelant est responsable de ce check, pour
// éviter un import inutile de lib/trial côté pages qui ne l'utilisent pas.
// Client Component : le temps restant descend en direct (mis à jour chaque
// minute), pas juste calculé une fois au chargement de la page.
export function TrialBanner({ trialStartedAt, messagesLeft }: Props) {
  const en = useSiteLang() === "en";
  const [msLeft, setMsLeft] = useState(() => trialMsRemaining({ trialStartedAt }));

  useEffect(() => {
    const interval = setInterval(() => {
      setMsLeft(trialMsRemaining({ trialStartedAt }));
    }, 60_000);
    return () => clearInterval(interval);
  }, [trialStartedAt]);

  const daysLeft = Math.floor(msLeft / (24 * 60 * 60 * 1000));
  const hoursLeft = Math.floor((msLeft % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const minutesLeft = Math.floor((msLeft % (60 * 60 * 1000)) / (60 * 1000));
  // Plus de 24h restantes : "6 j 4 h" suffit ; en dernier jour, on repasse au
  // détail heures/minutes qui descend en direct.
  const timeLabel =
    daysLeft >= 1 ? `${daysLeft} ${en ? "d" : "j"} ${hoursLeft} h` : `${hoursLeft} h ${String(minutesLeft).padStart(2, "0")}`;
  const urgent = msLeft < 2 * 60 * 60 * 1000; // moins de 2h restantes

  return (
    <div
      className="panel"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        padding: "12px 18px",
        marginBottom: 20,
        fontSize: 13,
        border: `1px solid ${urgent ? "rgba(var(--danger-rgb), 0.45)" : "var(--border)"}`,
      }}
    >
      <span style={{ color: "var(--muted)" }}>
        {en ? "Free trial" : "Essai gratuit"} · <strong style={{ color: urgent ? "var(--danger)" : "var(--text)" }}>{timeLabel}</strong>{" "}
        {en ? "left" : "restants"} · <strong style={{ color: "var(--text)" }}>{messagesLeft}</strong>{" "}
        {en ? (messagesLeft > 1 ? "messages left with Spark" : "message left with Spark") : messagesLeft > 1 ? "messages restants avec Spark" : "message restant avec Spark"}
      </span>
      <Link href="/pricing" className="btn-secondary" style={{ borderRadius: 20, fontSize: 12.5 }}>
        {en ? "Choose my plan" : "Choisir mon forfait"}
      </Link>
    </div>
  );
}
