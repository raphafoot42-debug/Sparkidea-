"use client";

import { useEffect, useState, type FormEvent } from "react";
import { EmailCodeInput, Notice, PinInput, callPin, errMsg } from "./PinFields";
import { useSiteLang } from "./LangProvider";

// Fenêtre de l'Historique :
//   unlock : saisir le code PIN pour entrer (avec « Code PIN oublié »)
//   offer  : proposer de protéger le projet (les 3 premières ouvertures)

export type LockMode = "unlock" | "offer";

type Props = {
  mode: LockMode;
  ideaId: string;
  projectTitle: string;
  onClose: () => void;
  onUnlocked: () => void;
  onAccept: () => void; // « Protéger ce projet » → Paramètres
  onLater: () => void; // « Plus tard » → entrer dans le projet
};

type Step = "pin" | "forgot-send" | "forgot-code";

export function ProjectLockDialog({ mode, ideaId, projectTitle, onClose, onUnlocked, onAccept, onLater }: Props) {
  const en = useSiteLang() === "en";
  const [step, setStep] = useState<Step>("pin");
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPin2, setNewPin2] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e, en));
    } finally {
      setBusy(false);
    }
  }

  function submitPin(e: FormEvent) {
    e.preventDefault();
    if (pin.length !== 6) return setError(en ? "The PIN code is 6 digits." : "Le code PIN fait 6 chiffres.");
    run(async () => {
      try {
        await callPin({ action: "unlock", ideaId, pin });
        onUnlocked();
      } finally {
        setPin("");
      }
    });
  }

  function sendForgot() {
    run(async () => {
      const r = await callPin({ action: "forgot-start", ideaId });
      setSentTo(r.sentTo ?? (en ? "your email" : "ton e-mail"));
      setStep("forgot-code");
    });
  }

  function submitForgot(e: FormEvent) {
    e.preventDefault();
    if (code.length !== 6) return setError(en ? "Enter the 6-digit code you received by email." : "Saisis le code à 6 chiffres reçu par e-mail.");
    if (newPin.length !== 6) return setError(en ? "The new PIN code must be 6 digits." : "Le nouveau code PIN doit faire 6 chiffres.");
    if (newPin !== newPin2) return setError(en ? "The two PIN codes don't match." : "Les deux codes PIN ne correspondent pas.");
    run(async () => {
      await callPin({ action: "forgot-confirm", ideaId, code, newPin });
      onUnlocked();
    });
  }

  const title =
    mode === "offer"
      ? en
        ? "Protect this project"
        : "Protéger ce projet"
      : step === "pin"
        ? en
          ? "PIN code"
          : "Code PIN"
        : en
          ? "Forgotten code"
          : "Code oublié";

  return (
    <div className="goal-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="goal-modal panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-title"
        style={{ maxWidth: 380, width: "100%", padding: "26px 22px" }}
      >
        <button className="goal-modal-close" onClick={onClose} aria-label={en ? "Close" : "Fermer"}>
          ×
        </button>
        <h2 id="pin-title" style={{ fontSize: 17, fontWeight: 700, textAlign: "center", marginBottom: 6 }}>
          {title}
        </h2>

        {mode === "offer" && (
          <>
            <p style={{ fontSize: 12.5, color: "var(--muted)", textAlign: "center", marginBottom: 18, lineHeight: 1.6 }}>
              {en ? (
                <>
                  Add a PIN code so only you can open{" "}
                  <strong style={{ color: "var(--text)" }}>{projectTitle}</strong>.
                </>
              ) : (
                <>
                  Ajoute un code PIN pour que toi seul puisses ouvrir{" "}
                  <strong style={{ color: "var(--text)" }}>{projectTitle}</strong>.
                </>
              )}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button className="btn-primary" onClick={onAccept}>
                {en ? "Turn on the PIN code" : "Activer le code PIN"}
              </button>
              <button className="btn-secondary" onClick={onLater}>
                {en ? "Later" : "Plus tard"}
              </button>
            </div>
          </>
        )}

        {mode === "unlock" && step === "pin" && (
          <form onSubmit={submitPin} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 12.5, color: "var(--muted)", textAlign: "center", marginBottom: 8, lineHeight: 1.6 }}>
              <strong style={{ color: "var(--text)" }}>{projectTitle}</strong>
            </p>
            <PinInput value={pin} onChange={setPin} placeholder={en ? "PIN code" : "Code PIN"} autoFocus />
            {error && <Notice kind="error">{error}</Notice>}
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? "…" : en ? "Continue" : "Continuer"}
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep("forgot-send");
              }}
              style={{ background: "none", border: "none", color: "var(--muted)", fontSize: 12, cursor: "pointer" }}
            >
              {en ? "Forgot the code?" : "Code oublié ?"}
            </button>
          </form>
        )}

        {mode === "unlock" && step === "forgot-send" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 12.5, color: "var(--muted)", textAlign: "center", marginBottom: 8, lineHeight: 1.6 }}>
              {en ? "A code will be sent to the project's recovery email." : "Un code sera envoyé à l'e-mail de récupération du projet."}
            </p>
            {error && <Notice kind="error">{error}</Notice>}
            <button className="btn-primary" onClick={sendForgot} disabled={busy}>
              {busy ? "…" : en ? "Send the code" : "Envoyer le code"}
            </button>
            <button className="btn-secondary" onClick={() => setStep("pin")}>
              {en ? "Back" : "Retour"}
            </button>
          </div>
        )}

        {mode === "unlock" && step === "forgot-code" && (
          <form onSubmit={submitForgot} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 12.5, color: "var(--muted)", textAlign: "center", marginBottom: 8, lineHeight: 1.6 }}>
              {en ? "Code sent to" : "Code envoyé à"} <strong style={{ color: "var(--text)" }}>{sentTo}</strong>.
            </p>
            <EmailCodeInput value={code} onChange={setCode} en={en} />
            <PinInput value={newPin} onChange={setNewPin} placeholder={en ? "New PIN code" : "Nouveau code PIN"} />
            <PinInput value={newPin2} onChange={setNewPin2} placeholder={en ? "Confirm the PIN code" : "Confirme le code PIN"} />
            {error && <Notice kind="error">{error}</Notice>}
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? "…" : en ? "Save and open" : "Enregistrer et ouvrir"}
            </button>
            <button type="button" onClick={sendForgot} disabled={busy} style={{ background: "none", border: "none", color: "var(--muted)", fontSize: 12, cursor: "pointer" }}>
              {en ? "Resend a code" : "Renvoyer un code"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
