"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSettingsDict } from "@/lib/i18n";
import { PASSWORD_RULES, isStrongPassword } from "@/lib/password-policy";
import { CodeField, GroupTitle, Icon, RowButton, errorOf, maskEmailClient, postJson, useEscape, type Lang, type T } from "./shared";

// Paramètres → Compte : adresse e-mail, mot de passe, sécurité, déconnexion.
// Chaque changement demande le mot de passe actuel et un code envoyé par
// e-mail (/api/account/update). Nouvelle adresse : tapée deux fois, un code
// sur l'adresse actuelle, puis un code sur la nouvelle.

const RULES_EN: Record<string, string> = {
  length: "12 characters",
  upper: "an uppercase letter",
  lower: "a lowercase letter",
  digit: "a number",
  special: "a special character",
};
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const noPaste = (e: { preventDefault: () => void }) => e.preventDefault();

type Form = { email: string; email2: string; np: string; np2: string; cur: string; code: string };
const EMPTY: Form = { email: "", email2: "", np: "", np2: "", cur: "", code: "" };

export function AccountSection({
  t,
  lang,
  email,
  onEmailChanged,
  upgrade,
  hasDevices,
}: {
  t: T;
  lang: Lang;
  email: string;
  onEmailChanged: (email: string) => void;
  upgrade: boolean;
  hasDevices: boolean;
}) {
  const router = useRouter();
  const dict = getSettingsDict(lang);
  const [ed, setEd] = useState<null | "email" | "pwd">(upgrade ? "pwd" : null);
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(EMPTY);
  const [sentTo, setSentTo] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<{ k: "email" | "pwd"; m: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  function open(k: "email" | "pwd") {
    setEd(k);
    setStep(0);
    setF(EMPTY);
    setErr(null);
    setOk(null);
  }
  function close() {
    setEd(null);
    setStep(0);
    setF(EMPTY);
    setErr(null);
  }
  useEscape(ed !== null, close);
  const set = (k: keyof Form, v: string) => setF((cur) => ({ ...cur, [k]: v }));
  const needCode = t("Saisis le code à 6 chiffres reçu par e-mail.", "Enter the 6-digit code you received by email.");

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setErr(null);
    const r = await postJson("/api/account/update", { currentPassword: f.cur, ...body });
    setBusy(false);
    return r;
  }

  async function saveEmail() {
    if (busy) return;
    const newEmail = f.email.trim().toLowerCase();
    if (step === 0) {
      if (!EMAIL_RE.test(newEmail)) return setErr(t("Email invalide.", "Invalid email."));
      if (newEmail !== f.email2.trim().toLowerCase()) return setErr(t("Les deux adresses ne correspondent pas.", "The two addresses don't match."));
      if (newEmail === email.toLowerCase()) return setErr(t("C'est déjà ton adresse.", "That's already your address."));
      if (!f.cur) return setErr(dict.currentPasswordRequired);
    } else if (f.code.length !== 6) {
      return setErr(needCode);
    }
    const body: Record<string, unknown> = { newEmail };
    if (step === 1) body.emailCode = f.code;
    if (step === 2) body.newEmailCode = f.code;
    const { status, data } = await send(body);
    if (status === 428 && data.needCode) {
      setSentTo(String(data.sentTo ?? maskEmailClient(email)));
      setStep(1);
      return set("code", "");
    }
    if (status === 428 && data.needNewCode) {
      setSentTo(String(data.sentTo ?? maskEmailClient(newEmail)));
      setStep(2);
      return set("code", "");
    }
    if (status !== 200) return setErr(errorOf(data, dict.genericError));
    const old = email;
    onEmailChanged(typeof data.email === "string" ? data.email : newEmail);
    close();
    setOk({
      k: "email",
      m:
        data.alerted === true
          ? t(
              `Modifications enregistrées. Un e-mail est parti sur ton ancienne adresse (${maskEmailClient(old)}) pour te prévenir.`,
              `Changes saved. An email went to your old address (${maskEmailClient(old)}) to let you know.`
            )
          : dict.accountSaved,
    });
    router.refresh();
  }

  const missing = PASSWORD_RULES.filter((r) => !r.test(f.np)).map((r) => (lang === "en" ? RULES_EN[r.id] ?? r.label : r.label));

  async function savePwd() {
    if (busy) return;
    if (step === 0) {
      if (!isStrongPassword(f.np)) {
        return setErr(missing.length ? t("Il manque : ", "Missing: ") + missing.join(", ") + "." : t("128 caractères maximum.", "128 characters maximum."));
      }
      if (f.np !== f.np2) return setErr(dict.passwordMismatch);
      if (!f.cur) return setErr(dict.currentPasswordRequired);
    } else if (f.code.length !== 6) {
      return setErr(needCode);
    }
    const { status, data } = await send(step === 1 ? { newPassword: f.np, emailCode: f.code } : { newPassword: f.np });
    if (status === 428 && data.needCode) {
      setSentTo(String(data.sentTo ?? maskEmailClient(email)));
      setStep(1);
      return set("code", "");
    }
    if (status !== 200) return setErr(errorOf(data, dict.genericError));
    close();
    setOk({
      k: "pwd",
      m:
        data.alerted === true
          ? t(
              "Modifications enregistrées. Tes autres appareils ont été déconnectés, et un e-mail de confirmation est parti sur ton adresse.",
              "Changes saved. Your other devices were logged out, and a confirmation email went to your address."
            )
          : t("Modifications enregistrées. Tes autres appareils ont été déconnectés.", "Changes saved. Your other devices were logged out."),
    });
    router.refresh();
  }

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/");
  }

  const steps = (n: number, all: string[]) => (
    <div className="st-steps">
      {all.map((s, i) => (
        <span key={s} style={{ display: "contents" }}>
          {i > 0 && <span>·</span>}
          {i === n ? (
            <b>
              {i + 1}. {s}
            </b>
          ) : (
            <span>
              {i + 1}. {s}
            </span>
          )}
        </span>
      ))}
    </div>
  );
  const buttons = (label: string, onOk: () => void) => (
    <div className="st-r2">
      <button type="button" className="btn-secondary" onClick={close}>
        {t("Annuler", "Cancel")}
      </button>
      <button type="button" className="btn-primary" onClick={onOk} disabled={busy}>
        {busy ? "…" : label}
      </button>
    </div>
  );
  const errLine = err ? (
    <div className="st-msg err" role="alert">
      {err}
    </div>
  ) : null;
  const editRow = (k: "email" | "pwd", label: string, value: string) => (
    <div className="st-li">
      <div className="st-lb">{label}</div>
      <div className="st-vl">{value}</div>
      {ed !== k && (
        <button type="button" className="st-sm" onClick={() => open(k)}>
          {t("Modifier", "Edit")}
        </button>
      )}
    </div>
  );
  const onEnter = (fn: () => void) => (e: { key: string }) => {
    if (e.key === "Enter") fn();
  };

  const emSteps = [t("Nouvelle adresse", "New address"), t("Code sur l'adresse actuelle", "Code to current address"), t("Code sur la nouvelle", "Code to the new one")];
  let emailEditor = null;
  if (ed === "email") {
    emailEditor =
      step === 0 ? (
        <div className="st-ed">
          {steps(0, emSteps)}
          <span className="st-lbl">{t("Nouvelle adresse e-mail", "New email address")}</span>
          <input className="field-input" type="email" autoComplete="email" value={f.email} onChange={(e) => set("email", e.target.value)} autoFocus />
          <span className="st-lbl">{t("Confirme la nouvelle adresse", "Confirm the new address")}</span>
          <input
            className="field-input"
            type="email"
            autoComplete="off"
            value={f.email2}
            onChange={(e) => set("email2", e.target.value)}
            onPaste={noPaste}
            onDrop={noPaste}
          />
          <span className="st-lbl">{t("Mot de passe actuel", "Current password")}</span>
          <input
            className="field-input"
            type="password"
            autoComplete="current-password"
            placeholder={t("Mot de passe actuel", "Current password")}
            value={f.cur}
            onChange={(e) => set("cur", e.target.value)}
            onKeyDown={onEnter(saveEmail)}
          />
          {errLine}
          {buttons(t("Continuer", "Continue"), saveEmail)}
        </div>
      ) : (
        <div className="st-ed">
          {steps(step, emSteps)}
          <CodeField sentTo={sentTo} value={f.code} onChange={(v) => set("code", v)} t={t} />
          {step === 2 && <p className="st-note">{t("Ce deuxième code prouve que la nouvelle adresse est bien à toi.", "This second code proves the new address is really yours.")}</p>}
          {errLine}
          {buttons(t("Valider", "Confirm"), saveEmail)}
        </div>
      );
  }

  let pwdEditor = null;
  if (ed === "pwd") {
    pwdEditor =
      step === 0 ? (
        <div className="st-ed">
          <span className="st-lbl">{t("Nouveau mot de passe", "New password")}</span>
          <input
            className="field-input"
            type="password"
            autoComplete="new-password"
            placeholder={t("12 caractères minimum", "12 characters minimum")}
            value={f.np}
            onChange={(e) => set("np", e.target.value)}
            autoFocus
          />
          <div className="st-rules">
            {PASSWORD_RULES.map((r) => (
              <span key={r.id} className={r.test(f.np) ? "ok" : ""}>
                <i />
                {lang === "en" ? RULES_EN[r.id] ?? r.label : r.label}
              </span>
            ))}
          </div>
          <input
            className="field-input"
            type="password"
            autoComplete="new-password"
            placeholder={t("Confirme le nouveau mot de passe", "Confirm the new password")}
            value={f.np2}
            onChange={(e) => set("np2", e.target.value)}
            onPaste={noPaste}
            onDrop={noPaste}
          />
          {f.np2 && (
            <div className={`st-msg ${f.np2 === f.np ? "ok" : "err"}`}>
              {f.np2 === f.np
                ? t("Les deux mots de passe correspondent.", "Both passwords match.")
                : t("Les deux mots de passe ne correspondent pas encore.", "The two passwords don't match yet.")}
            </div>
          )}
          <span className="st-lbl">{t("Mot de passe actuel", "Current password")}</span>
          <input
            className="field-input"
            type="password"
            autoComplete="current-password"
            placeholder={t("Mot de passe actuel", "Current password")}
            value={f.cur}
            onChange={(e) => set("cur", e.target.value)}
            onKeyDown={onEnter(savePwd)}
          />
          {errLine}
          {buttons(t("Continuer", "Continue"), savePwd)}
        </div>
      ) : (
        <div className="st-ed">
          <CodeField sentTo={sentTo} value={f.code} onChange={(v) => set("code", v)} t={t} />
          {errLine}
          {buttons(t("Valider", "Confirm"), savePwd)}
        </div>
      );
  }

  const trust = (icon: string, title: string, text: string) => (
    <div className="st-trust">
      <span className="st-pic">
        <Icon name={icon} />
      </span>
      <div>
        <b>{title}</b>
        <p>{text}</p>
      </div>
    </div>
  );

  return (
    <>
      {upgrade && (
        <div className="st-ban warn">
          <p style={{ marginBottom: 0 }}>{t("Choisis un nouveau mot de passe plus sûr ci-dessous.", "Choose a new, stronger password below.")}</p>
        </div>
      )}
      <div className="st-cd">
        {editRow("email", t("Adresse e-mail", "Email address"), email)}
        {emailEditor}
        {ok?.k === "email" && <div className="st-li-msg">{ok.m}</div>}
        {editRow("pwd", t("Mot de passe", "Password"), "••••••••••••")}
        {pwdEditor}
        {ok?.k === "pwd" && <div className="st-li-msg">{ok.m}</div>}
      </div>

      <GroupTitle>{t("Sécurité", "Security")}</GroupTitle>
      <div className="st-cd">
        {trust(
          "mail",
          t("Un code pour chaque changement important", "A code for every important change"),
          t(
            "Pour changer d'e-mail, de mot de passe ou pour résilier, un code à 6 chiffres est envoyé à ton adresse. Pour une nouvelle adresse, un deuxième code part sur la nouvelle.",
            "To change your email or password, or to cancel, a 6-digit code is sent to your address. For a new address, a second code goes to the new one."
          )
        )}
        {trust(
          "shield",
          t("Tu es prévenu à chaque changement", "You're told about every change"),
          t(
            "Après un changement d'e-mail ou de mot de passe, un e-mail part sur ton adresse : si ce n'est pas toi, tu le sais tout de suite.",
            "After an email or password change, an email goes to your address: if it wasn't you, you know right away."
          )
        )}
        {trust(
          "devices",
          t("Alerte de connexion", "Sign-in alert"),
          t(
            "Un e-mail te prévient quand ton compte s'ouvre sur un appareil inconnu. Après plusieurs mauvais mots de passe, le compte se bloque 10 minutes.",
            "An email warns you when your account is opened on an unknown device. After several wrong passwords, the account locks for 10 minutes."
          )
        )}
        {trust(
          "key",
          t("Mot de passe solide", "Strong password"),
          t(
            "12 caractères minimum, avec une majuscule, une minuscule, un chiffre et un caractère spécial, tapé deux fois. Il est enregistré sous une forme illisible : personne ne peut le lire, pas même nous. Quand tu le changes, tes autres appareils sont déconnectés.",
            "At least 12 characters, with an uppercase letter, a lowercase letter, a number and a special character, typed twice. It is stored in an unreadable form: nobody can read it, not even us. When you change it, your other devices are logged out."
          )
        )}
      </div>

      <div className="st-cd" style={{ marginTop: 14 }}>
        <button type="button" className="st-li st-click" onClick={() => void logout()} disabled={loggingOut}>
          <span className="st-lb">
            {loggingOut ? "…" : t("Se déconnecter", "Log out")}
            <small>
              {hasDevices
                ? t("Sur cet appareil. Pour les autres, va dans Appareils.", "On this device. For the others, go to Devices.")
                : t("Sur cet appareil.", "On this device.")}
            </small>
          </span>
        </button>
      </div>
      <div className="st-cd">
        <RowButton
          href="/contact"
          label={t("Supprimer mon compte", "Delete my account")}
          sub={t(
            "Demande-le depuis Aide et contact : tu as une réponse sous un mois, comme le prévoit la page Confidentialité.",
            "Ask from Help and contact: you get an answer within a month, as the Privacy page says."
          )}
        />
      </div>
    </>
  );
}
