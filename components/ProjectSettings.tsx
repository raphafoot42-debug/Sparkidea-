"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { EmailCodeInput, Notice, PinInput, callPin, errMsg } from "./PinFields";

// Paramètres → carte du projet en cours (celui d'où l'on vient : ?idea=).
// Deux lignes cliquables, comme les réglages d'un téléphone :
//   Propriétaire  → le petit nom affiché sur la carte de l'Historique
//   Code PIN      → activer / modifier / désactiver, e-mail de récupération
// Le code PIN est géré par lib/project-lock.ts (API /api/projects/lock).

type Props = {
  ideaId: string;
  title: string;
  owner: string | null;
  locked: boolean;
  opened: boolean; // code PIN déjà saisi sur cet appareil
  recoveryEmail: string | null; // masqué (r•••@gmail.com)
  accountEmail: string;
  startSetup: boolean; // arrivée depuis la proposition de l'Historique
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

const chevron = (
  <span aria-hidden style={{ color: "var(--muted)", fontSize: 16, lineHeight: 1, marginLeft: 8 }}>
    ›
  </span>
);

function Row({
  label,
  value,
  onClick,
  danger,
}: {
  label: string;
  value?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      style={{
        width: "100%",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 12,
        padding: "12px 0",
        background: "none",
        border: "none",
        borderTop: "1px solid var(--border)",
        color: danger ? "var(--danger-text)" : "var(--text)",
        font: "inherit",
        fontSize: 13,
        cursor: onClick ? "pointer" : "default",
        textAlign: "left",
      }}
    >
      <span>{label}</span>
      <span style={{ display: "inline-flex", alignItems: "center", color: "var(--muted)", fontSize: 12.5 }}>
        {value}
        {onClick && !danger && chevron}
      </span>
    </button>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>{children}</label>;
}

export function ProjectSettings({ ideaId, title, owner, locked, opened, recoveryEmail, accountEmail, startSetup }: Props) {
  const router = useRouter();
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

  function go(v: View) {
    if (v === "email") setEmail("");
    setView(v);
    setError(null);
    setSuccess(null);
    setPin("");
    setPin2("");
    setCurrent("");
    setCode("");
  }

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e));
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
      setError("Le code PIN doit faire 6 chiffres.");
      return false;
    }
    if (/^(\d)\1{5}$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) {
      setError("Code trop simple.");
      return false;
    }
    if (pin !== pin2) {
      setError("Les deux codes ne correspondent pas.");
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
      if (!res.ok) throw new Error(data.error ?? "Erreur, réessaie.");
      done("Enregistré.", "home");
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
      done("Code PIN activé.");
    });
  };
  const onUnlock = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      try {
        await callPin({ action: "unlock", ideaId, pin: current });
        done("Projet déverrouillé.");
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
      done("Code PIN modifié.");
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
      done("E-mail modifié.");
    });
  };
  const onRemove = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await callPin({ action: "remove", ideaId, currentPin: current });
      done("Code PIN désactivé.");
    });
  };
  const onForgot = () =>
    run(async () => {
      const r = await callPin({ action: "forgot-start", ideaId });
      setSentTo(r.sentTo ?? "ton e-mail");
      setCode("");
      setView("forgot-code");
    });
  const onForgotCode = (e: FormEvent) => {
    e.preventDefault();
    if (!checkNewPin()) return;
    run(async () => {
      await callPin({ action: "forgot-confirm", ideaId, code, newPin: pin });
      done("Code PIN modifié.");
    });
  };
  const onLockNow = () =>
    run(async () => {
      await callPin({ action: "lock", ideaId });
      done("Projet verrouillé sur cet appareil.");
    });

  const form = { display: "flex", flexDirection: "column", gap: 10 } as const;
  const submit = (label: string, danger?: boolean) => (
    <button type="submit" className={danger ? "btn-danger" : "btn-primary"} disabled={busy} style={{ width: "100%" }}>
      {busy ? "…" : label}
    </button>
  );
  const backTo = (v: View, label = "Retour") => (
    <button
      type="button"
      onClick={() => go(v)}
      style={{ background: "none", border: "none", color: "var(--muted)", fontSize: 12.5, cursor: "pointer", padding: 0, marginBottom: 12 }}
    >
      ‹ {label}
    </button>
  );
  const heading = (text: string) => <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 12 }}>{text}</div>;
  const errorLine = error && <Notice kind="error">{error}</Notice>;

  return (
    <div id="code-pin" className="panel" style={{ width: "100%", maxWidth: 480, marginBottom: 16, padding: "18px 20px" }}>
      {success && (
        <div style={{ marginBottom: 12 }}>
          <Notice kind="ok">{success}</Notice>
        </div>
      )}

      {view === "home" && (
        <>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Projet</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2, marginBottom: 12, overflowWrap: "anywhere" }}>{title}</div>
          <Row
            label="Propriétaire"
            value={owner ?? "Ajouter"}
            onClick={canEdit ? () => go("owner") : undefined}
          />
          <Row label="Code PIN" value={locked ? "Activé" : "Désactivé"} onClick={() => go("pin")} />
        </>
      )}

      {view === "owner" && (
        <form onSubmit={onOwner} style={form}>
          {backTo("home")}
          {heading("Propriétaire")}
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 20))}
            placeholder="Ton prénom"
            className="field-input"
            autoFocus
            maxLength={20}
          />
          <Notice kind="info">Affiché sur la carte du projet dans l&apos;Historique.</Notice>
          {errorLine}
          {submit("Enregistrer")}
        </form>
      )}

      {view === "pin" && (
        <>
          {backTo("home")}
          {heading("Code PIN")}
          <Notice kind="info">
            {locked ? "Le code est demandé pour ouvrir ce projet." : "Le projet s'ouvre sans code."}
          </Notice>
          <div style={{ marginTop: 12 }}>
            {!locked && (
              <button className="btn-primary" style={{ width: "100%" }} onClick={() => go("setup")}>
                Activer le code PIN
              </button>
            )}
            {locked && !opened && (
              <>
                <Row label="Saisir le code PIN" onClick={() => go("unlock")} />
                <Row label="Code oublié" onClick={() => go("forgot")} />
              </>
            )}
            {locked && opened && (
              <>
                <Row label="Modifier le code" onClick={() => go("change")} />
                <Row label="E-mail de récupération" value={recoveryEmail ?? ""} onClick={() => go("email")} />
                <Row label="Code oublié" onClick={() => go("forgot")} />
                <Row label="Verrouiller sur cet appareil" onClick={onLockNow} />
                <Row label="Désactiver le code PIN" onClick={() => go("remove")} danger />
              </>
            )}
          </div>
          {errorLine}
        </>
      )}

      {view === "setup" && (
        <form onSubmit={onSetup} style={form}>
          {backTo("pin")}
          {heading("Activer le code PIN")}
          <div>
            <Label>Code PIN à 6 chiffres</Label>
            <PinInput value={pin} onChange={setPin} placeholder="Code PIN" autoFocus />
          </div>
          <PinInput value={pin2} onChange={setPin2} placeholder="Confirme le code" />
          <div>
            <Label>E-mail de récupération</Label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field-input"
              autoComplete="email"
            />
          </div>
          {errorLine}
          {submit("Continuer")}
        </form>
      )}

      {(view === "setup-code" || view === "email-code" || view === "forgot-code") && (
        <form
          onSubmit={view === "setup-code" ? onSetupCode : view === "email-code" ? onEmailCode : onForgotCode}
          style={form}
        >
          {backTo("pin")}
          {heading("Vérification")}
          <Notice kind="info">
            Code envoyé à <strong style={{ color: "var(--text)" }}>{sentTo}</strong>.
          </Notice>
          <EmailCodeInput value={code} onChange={setCode} />
          {view === "forgot-code" && (
            <>
              <PinInput value={pin} onChange={setPin} placeholder="Nouveau code PIN" />
              <PinInput value={pin2} onChange={setPin2} placeholder="Confirme le code" />
            </>
          )}
          {errorLine}
          {submit("Valider")}
        </form>
      )}

      {view === "unlock" && (
        <form onSubmit={onUnlock} style={form}>
          {backTo("pin")}
          {heading("Saisir le code PIN")}
          <PinInput value={current} onChange={setCurrent} placeholder="Code PIN" autoFocus />
          {errorLine}
          {submit("Continuer")}
        </form>
      )}

      {view === "change" && (
        <form onSubmit={onChange} style={form}>
          {backTo("pin")}
          {heading("Modifier le code")}
          <PinInput value={current} onChange={setCurrent} placeholder="Code actuel" autoFocus />
          <PinInput value={pin} onChange={setPin} placeholder="Nouveau code" />
          <PinInput value={pin2} onChange={setPin2} placeholder="Confirme le nouveau code" />
          {errorLine}
          {submit("Enregistrer")}
        </form>
      )}

      {view === "email" && (
        <form onSubmit={onEmail} style={form}>
          {backTo("pin")}
          {heading("E-mail de récupération")}
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Nouvel e-mail"
            className="field-input"
          />
          <PinInput value={current} onChange={setCurrent} placeholder="Code PIN actuel" />
          {errorLine}
          {submit("Envoyer le code")}
        </form>
      )}

      {view === "remove" && (
        <form onSubmit={onRemove} style={form}>
          {backTo("pin")}
          {heading("Désactiver le code PIN")}
          <PinInput value={current} onChange={setCurrent} placeholder="Code PIN actuel" autoFocus />
          {errorLine}
          {submit("Désactiver", true)}
        </form>
      )}

      {view === "forgot" && (
        <div style={form}>
          {backTo("pin")}
          {heading("Code oublié")}
          <Notice kind="info">Un code sera envoyé à l&apos;e-mail de récupération du projet.</Notice>
          {errorLine}
          <button className="btn-primary" onClick={onForgot} disabled={busy}>
            {busy ? "…" : "Envoyer le code"}
          </button>
        </div>
      )}
    </div>
  );
}
