"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PinInput, callPin, errMsg } from "./PinFields";
import { Icon, useEscape } from "./settings/shared";

// Paramètres → Projets → « Ce projet » (celui d'où l'on vient : ?idea=).
// Un projet par personne : son propriétaire et son code PIN se règlent ici,
// seulement pour ce projet. Lignes cliquables, comme les réglages d'un téléphone :
//   Propriétaire  → le petit nom affiché sur la carte de l'Accueil
//   Code PIN      → activer / modifier / désactiver, e-mail de récupération
// Le code PIN est géré par lib/project-lock.ts (API /api/projects/lock).
// 26/12 : nouvelle présentation (Paramètres) et textes en français et anglais ;
// les étapes et les appels sont les mêmes qu'avant.

type Props = {
  ideaId: string;
  title: string;
  owner: string | null;
  locked: boolean;
  opened: boolean; // code PIN déjà saisi sur cet appareil
  recoveryEmail: string | null; // masqué (r•••@gmail.com)
  accountEmail: string;
  startSetup: boolean; // arrivée depuis la proposition de l'Accueil
  lang?: "fr" | "en";
  extraRows?: ReactNode; // tokens du mois, date de création
};

type View =
  | "home"
  | "owner"
  | "pin"
  | "setup"
  | "setup-code"
  | "unlock"
  | "change"
  | "email"
  | "email-code"
  | "remove"
  | "forgot"
  | "forgot-code";

export function ProjectSettings({ ideaId, title, owner, locked, opened, recoveryEmail, accountEmail, startSetup, lang = "fr", extraRows }: Props) {
  const router = useRouter();
  const t = (fr: string, en: string) => (lang === "en" ? en : fr);
  const [view, setView] = useState<View>(!locked && startSetup ? "setup" : "home");
  const [name, setName] = useState(owner ?? "");
  const [email, setEmail] = useState(accountEmail);
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [current, setCurrent] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canEdit = !locked || opened;
  const hidden = locked && !opened;

  function go(v: View) {
    if (v === "email") setEmail("");
    if (v === "owner") setName(owner ?? "");
    setView(v);
    setError(null);
    setSuccess(null);
    setPin("");
    setPin2("");
    setCurrent("");
    setCode("");
  }
  // Échap : retour à la carte du projet.
  useEscape(view !== "home", () => go(hidden || view === "pin" || view === "owner" ? "home" : "pin"));

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e, lang === "en"));
    } finally {
      setBusy(false);
    }
  }

  function done(message: string, back: View = "pin") {
    go(back);
    setSuccess(message);
    router.refresh();
  }

  function checkNewPin(): boolean {
    if (pin.length !== 6) {
      setError(t("Le code PIN doit faire 6 chiffres.", "The PIN code must be 6 digits."));
      return false;
    }
    if (/^(\d)\1{5}$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) {
      setError(t("Code trop simple.", "Code too simple."));
      return false;
    }
    if (pin !== pin2) {
      setError(t("Les deux codes ne correspondent pas.", "The two codes don't match."));
      return false;
    }
    return true;
  }

  const onOwner = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await fetch("/api/projects/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ideaId, name: name.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("Erreur, réessaie.", "Error, try again."));
      done(t("Enregistré.", "Saved."), "home");
    });
  };
  const onSetup = (e: FormEvent) => {
    e.preventDefault();
    if (!checkNewPin()) return;
    run(async () => {
      const r = await callPin({ action: "setup-start", ideaId, pin, email });
      setSentTo(r.sentTo ?? email);
      setCode("");
      setView("setup-code");
    });
  };
  const onSetupCode = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await callPin({ action: "setup-confirm", ideaId, code });
      done(t("Code PIN activé.", "PIN code turned on."));
    });
  };
  const onUnlock = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      try {
        await callPin({ action: "unlock", ideaId, pin: current });
        done(t("Projet déverrouillé.", "Project unlocked."), "home");
      } finally {
        setCurrent("");
      }
    });
  };
  const onChange = (e: FormEvent) => {
    e.preventDefault();
    if (!checkNewPin()) return;
    run(async () => {
      await callPin({ action: "change-pin", ideaId, currentPin: current, newPin: pin });
      done(t("Code PIN modifié.", "PIN code changed."));
    });
  };
  const onEmail = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await callPin({ action: "email-start", ideaId, currentPin: current, email });
      setSentTo(r.sentTo ?? email);
      setCode("");
      setView("email-code");
    });
  };
  const onEmailCode = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await callPin({ action: "email-confirm", ideaId, code });
      done(t("E-mail modifié.", "Email changed."));
    });
  };
  const onRemove = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await callPin({ action: "remove", ideaId, currentPin: current });
      done(t("Code PIN désactivé.", "PIN code turned off."));
    });
  };
  const onForgot = () =>
    run(async () => {
      const r = await callPin({ action: "forgot-start", ideaId });
      setSentTo(r.sentTo ?? t("ton e-mail", "your email"));
      setCode("");
      setView("forgot-code");
    });
  const onForgotCode = (e: FormEvent) => {
    e.preventDefault();
    if (!checkNewPin()) return;
    run(async () => {
      await callPin({ action: "forgot-confirm", ideaId, code, newPin: pin });
      done(t("Code PIN modifié.", "PIN code changed."), hidden ? "home" : "pin");
    });
  };
  const onLockNow = () =>
    run(async () => {
      await callPin({ action: "lock", ideaId });
      done(t("Projet verrouillé sur cet appareil.", "Project locked on this device."), "home");
    });

  // --- Petits éléments ---------------------------------------------------------
  const form = { display: "grid", gap: 10 } as const;
  const submit = (label: string, danger?: boolean) => (
    <button type="submit" className={`${danger ? "btn-danger" : "btn-primary"} st-w`} disabled={busy}>
      {busy ? "…" : label}
    </button>
  );
  const backTo = (v: View) => (
    <button type="button" className="st-linkbtn st-note" style={{ justifySelf: "start", marginBottom: 2 }} onClick={() => go(v)}>
      ‹ {t("Retour", "Back")}
    </button>
  );
  const heading = (text: string) => <div style={{ fontSize: 14, fontWeight: 600 }}>{text}</div>;
  const errorLine = error && (
    <div className="st-msg err" role="alert">
      {error}
    </div>
  );
  const codeInput = (
    <input
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={code}
      autoFocus
      onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
      placeholder={t("Code reçu par e-mail", "Code received by email")}
      aria-label={t("Code reçu par e-mail", "Code received by email")}
      className="field-input st-code"
    />
  );
  const pinRow = (label: string, onClick: () => void, value?: ReactNode, danger?: boolean) => (
    <button type="button" className={`st-li st-click${danger ? " danger" : ""}`} style={{ padding: "12px 0", minHeight: 0 }} onClick={onClick} disabled={busy}>
      <span className="st-lb">{label}</span>
      {value ? <span className="st-vl">{value}</span> : null}
      {!danger && (
        <span className="st-chev">
          <Icon name="chevR" />
        </span>
      )}
    </button>
  );

  // --- Le contenu sous le titre ------------------------------------------------
  let body: ReactNode = null;
  if ((view === "home" || view === "owner") && hidden) {
    body = (
      <form onSubmit={onUnlock} className="st-pad" style={{ ...form, borderTop: "1px solid var(--border)" }}>
        <p className="st-note">{t("Ce projet est protégé par un code PIN. Tape-le pour l'afficher sur cet appareil.", "This project is protected by a PIN code. Enter it to show it on this device.")}</p>
        <PinInput value={current} onChange={setCurrent} placeholder={t("Code PIN", "PIN code")} />
        {errorLine}
        {submit(t("Valider", "Confirm"))}
        <button type="button" className="st-linkbtn st-note" style={{ textAlign: "center" }} onClick={() => go("forgot")}>
          {t("Code oublié", "Forgot the code")}
        </button>
      </form>
    );
  } else if (view === "home" || view === "owner") {
    body = (
      <>
        <button
          type="button"
          className="st-li st-click"
          onClick={canEdit ? () => (view === "owner" ? go("home") : go("owner")) : undefined}
          disabled={!canEdit}
        >
          <span className="st-lb">
            {t("Propriétaire", "Owner")}
            <small>{t("Affiché sur la carte du projet, sur l'Accueil.", "Shown on the project card, on Home.")}</small>
          </span>
          <span className="st-vl">{owner ?? t("Ajouter", "Add")}</span>
          {canEdit && (
            <span className="st-chev">
              <Icon name="chevR" />
            </span>
          )}
        </button>
        {view === "owner" && (
          <form onSubmit={onOwner} className="st-ed">
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 20))}
              placeholder={t("Ton prénom", "Your first name")}
              className="field-input"
              autoFocus
              maxLength={20}
            />
            {errorLine}
            <div className="st-r2">
              <button type="button" className="btn-secondary" onClick={() => go("home")}>
                {t("Annuler", "Cancel")}
              </button>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? "…" : t("Enregistrer", "Save")}
              </button>
            </div>
          </form>
        )}
        <button type="button" className="st-li st-click" onClick={() => go("pin")}>
          <span className="st-lb">{t("Code PIN", "PIN code")}</span>
          <span className="st-vl">{locked ? t("Activé", "On") : t("Désactivé", "Off")}</span>
          <span className="st-chev">
            <Icon name="chevR" />
          </span>
        </button>
        {extraRows}
      </>
    );
  } else {
    let inner: ReactNode = null;
    if (view === "pin") {
      inner = (
        <div style={form}>
          {backTo("home")}
          {heading(t("Code PIN", "PIN code"))}
          <p className="st-note">{locked ? t("Le code est demandé pour ouvrir ce projet.", "The code is required to open this project.") : t("Le projet s'ouvre sans code.", "The project opens without a code.")}</p>
          {!locked && (
            <button type="button" className="btn-primary st-w" onClick={() => go("setup")}>
              {t("Activer le code PIN", "Turn on the PIN code")}
            </button>
          )}
          {locked && !opened && (
            <div style={{ borderTop: "1px solid var(--border)" }}>
              {pinRow(t("Saisir le code PIN", "Enter the PIN code"), () => go("unlock"))}
              {pinRow(t("Code oublié", "Forgot the code"), () => go("forgot"))}
            </div>
          )}
          {locked && opened && (
            <div style={{ borderTop: "1px solid var(--border)" }}>
              {pinRow(t("Modifier le code", "Change the code"), () => go("change"))}
              {pinRow(t("E-mail de récupération", "Recovery email"), () => go("email"), recoveryEmail ?? "")}
              {pinRow(t("Code oublié", "Forgot the code"), () => go("forgot"))}
              {pinRow(t("Verrouiller sur cet appareil", "Lock on this device"), onLockNow)}
              {pinRow(t("Désactiver le code PIN", "Turn off the PIN code"), () => go("remove"), undefined, true)}
            </div>
          )}
          {errorLine}
        </div>
      );
    } else if (view === "setup") {
      inner = (
        <form onSubmit={onSetup} style={form}>
          {backTo("pin")}
          {heading(t("Activer le code PIN", "Turn on the PIN code"))}
          <span className="st-note">{t("Code PIN à 6 chiffres", "6-digit PIN code")}</span>
          <PinInput value={pin} onChange={setPin} placeholder={t("Code PIN", "PIN code")} autoFocus />
          <PinInput value={pin2} onChange={setPin2} placeholder={t("Confirme le code", "Confirm the code")} />
          <span className="st-note">{t("E-mail de récupération", "Recovery email")}</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" autoComplete="email" />
          {errorLine}
          {submit(t("Continuer", "Continue"))}
        </form>
      );
    } else if (view === "setup-code" || view === "email-code" || view === "forgot-code") {
      inner = (
        <form onSubmit={view === "setup-code" ? onSetupCode : view === "email-code" ? onEmailCode : onForgotCode} style={form}>
          {backTo(view === "forgot-code" && hidden ? "home" : "pin")}
          {heading(t("Vérification", "Verification"))}
          <p className="st-note">
            {t("Code envoyé à", "Code sent to")} <strong>{sentTo}</strong>.
          </p>
          {codeInput}
          {view === "forgot-code" && (
            <>
              <PinInput value={pin} onChange={setPin} placeholder={t("Nouveau code PIN", "New PIN code")} />
              <PinInput value={pin2} onChange={setPin2} placeholder={t("Confirme le code", "Confirm the code")} />
            </>
          )}
          {errorLine}
          {submit(t("Valider", "Confirm"))}
        </form>
      );
    } else if (view === "unlock") {
      inner = (
        <form onSubmit={onUnlock} style={form}>
          {backTo("pin")}
          {heading(t("Saisir le code PIN", "Enter the PIN code"))}
          <PinInput value={current} onChange={setCurrent} placeholder={t("Code PIN", "PIN code")} autoFocus />
          {errorLine}
          {submit(t("Continuer", "Continue"))}
        </form>
      );
    } else if (view === "change") {
      inner = (
        <form onSubmit={onChange} style={form}>
          {backTo("pin")}
          {heading(t("Modifier le code", "Change the code"))}
          <PinInput value={current} onChange={setCurrent} placeholder={t("Code actuel", "Current code")} autoFocus />
          <PinInput value={pin} onChange={setPin} placeholder={t("Nouveau code", "New code")} />
          <PinInput value={pin2} onChange={setPin2} placeholder={t("Confirme le nouveau code", "Confirm the new code")} />
          {errorLine}
          {submit(t("Enregistrer", "Save"))}
        </form>
      );
    } else if (view === "email") {
      inner = (
        <form onSubmit={onEmail} style={form}>
          {backTo("pin")}
          {heading(t("E-mail de récupération", "Recovery email"))}
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("Nouvel e-mail", "New email")} className="field-input" />
          <PinInput value={current} onChange={setCurrent} placeholder={t("Code PIN actuel", "Current PIN code")} />
          {errorLine}
          {submit(t("Envoyer le code", "Send the code"))}
        </form>
      );
    } else if (view === "remove") {
      inner = (
        <form onSubmit={onRemove} style={form}>
          {backTo("pin")}
          {heading(t("Désactiver le code PIN", "Turn off the PIN code"))}
          <PinInput value={current} onChange={setCurrent} placeholder={t("Code PIN actuel", "Current PIN code")} autoFocus />
          {errorLine}
          {submit(t("Désactiver", "Turn off"), true)}
        </form>
      );
    } else if (view === "forgot") {
      inner = (
        <div style={form}>
          {backTo(hidden ? "home" : "pin")}
          {heading(t("Code oublié", "Forgot the code"))}
          <p className="st-note">{t("Un code sera envoyé à l'e-mail de récupération du projet.", "A code will be sent to the project's recovery email.")}</p>
          {errorLine}
          <button type="button" className="btn-primary st-w" onClick={onForgot} disabled={busy}>
            {busy ? "…" : t("Envoyer le code", "Send the code")}
          </button>
        </div>
      );
    }
    body = (
      <div className="st-pad" style={{ borderTop: "1px solid var(--border)" }}>
        {inner}
      </div>
    );
  }

  return (
    <div id="code-pin" className="st-cd">
      <div className="st-li">
        <span className="st-pic">
          <Icon name={locked ? "lock" : "folder"} />
        </span>
        <div className="st-lb">
          <span style={{ fontSize: 15, fontWeight: 600, overflowWrap: "anywhere" }}>{hidden ? t("Projet protégé", "Protected project") : title}</span>
          <small>{t("Le projet d'où tu viens. Son propriétaire et son code PIN se règlent ici.", "The project you came from. Its owner and PIN code are set here.")}</small>
        </div>
      </div>
      {success && <div className="st-li-msg">{success}</div>}
      {body}
    </div>
  );
}
