"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { getSettingsDict } from "@/lib/i18n";
import { PAUSED_FEATURES } from "@/components/ReadOnlyPlan";
import { PasswordRules } from "@/components/PasswordRules";
import { isStrongPassword } from "@/lib/password-policy";

type Props = {
  blocked: boolean;
  subscriptionStatus: string;
  email: string;
  theme: "dark" | "light";
  language: "fr" | "en" | "ja" | "ru";
  // Infos Stripe de l'abonnement payant (null pendant l'essai ou si Stripe
  // n'a pas répondu).
  billing?: { yearly: boolean; periodEndMs: number; cancelScheduled: boolean } | null;
  // Arrivée après une connexion avec un mot de passe trop faible.
  upgrade?: boolean;
};

// Champ du code à 6 chiffres reçu par e-mail (actions sensibles).
function EmailCodeField({ sentTo, value, onChange }: { sentTo: string; value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <p style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.55, marginBottom: 8 }}>
        Code envoyé à <strong style={{ color: "var(--text)" }}>{sentTo}</strong>.
      </p>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="000000"
        className="field-input"
        style={{ textAlign: "center", fontSize: 18, letterSpacing: 6 }}
      />
    </div>
  );
}

// Date lisible, identique côté serveur et navigateur (fuseau de Paris).
function formatEndDate(ms: number, lang: string): string {
  const locale = lang === "en" ? "en-GB" : lang === "ja" ? "ja-JP" : lang === "ru" ? "ru-RU" : "fr-FR";
  return new Date(ms).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
}

const LANGUAGES: { value: "fr" | "en" | "ja" | "ru"; label: string }[] = [
  { value: "fr", label: "Français" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
  { value: "ru", label: "Русский" },
];

export function SettingsClient({ blocked, subscriptionStatus, email, theme, language, billing = null, upgrade = false }: Props) {
  const router = useRouter();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelCodeSentTo, setCancelCodeSentTo] = useState<string | null>(null);
  const [cancelCode, setCancelCode] = useState("");
  // Résiliation proposée seulement à un abonné payant (pas pendant l'essai).
  const [cancelScheduled, setCancelScheduled] = useState(!!billing?.cancelScheduled);
  const [scheduledEndMs, setScheduledEndMs] = useState<number | null>(billing?.periodEndMs ?? null);
  const [resumeLoading, setResumeLoading] = useState(false);
  const canCancel = subscriptionStatus === "ACTIVE" && !cancelScheduled;

  // --- Thème + langue ---
  const [currentTheme, setCurrentTheme] = useState(theme);
  const [currentLanguage, setCurrentLanguage] = useState(language);
  const [prefsLoading, setPrefsLoading] = useState(false);
  const t = getSettingsDict(currentLanguage);

  async function savePrefs(next: { theme?: "dark" | "light"; language?: "fr" | "en" | "ja" | "ru" }) {
    setPrefsLoading(true);
    if (next.theme) {
      setCurrentTheme(next.theme);
      document.documentElement.setAttribute("data-theme", next.theme);
      // Mémorisé sur cet appareil pendant 1 an : le thème reste même en
      // quittant le site, en se déconnectant ou sur les pages publiques.
      document.cookie = `spark_theme=${next.theme}; path=/; max-age=31536000; samesite=lax`;
    }
    if (next.language) setCurrentLanguage(next.language);
    try {
      await fetch("/api/account/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
    } catch {
      // Hors ligne : le thème reste quand même appliqué sur cet appareil.
    } finally {
      setPrefsLoading(false);
    }
  }

  // --- Formulaire email / mot de passe ---
  const [currentPassword, setCurrentPassword] = useState("");
  const [newEmail, setNewEmail] = useState(email);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);
  const [accountCodeSentTo, setAccountCodeSentTo] = useState<string | null>(null);
  const [accountCode, setAccountCode] = useState("");
  const [passwordTried, setPasswordTried] = useState(false);

  async function handleAccountSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAccountError(null);
    setAccountSuccess(null);

    if (newPassword && !isStrongPassword(newPassword)) {
      setPasswordTried(true);
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setAccountError(t.passwordMismatch);
      return;
    }
    if (accountCodeSentTo && accountCode.length !== 6) {
      setAccountError("Saisis le code à 6 chiffres reçu par e-mail.");
      return;
    }
    if (!currentPassword) {
      setAccountError(t.currentPasswordRequired);
      return;
    }

    setAccountLoading(true);
    const res = await fetch("/api/account/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword,
        newEmail: newEmail !== email ? newEmail : undefined,
        newPassword: newPassword || undefined,
        emailCode: accountCodeSentTo ? accountCode : undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setAccountLoading(false);

    // Étape 2 : un code vient d'être envoyé à l'e-mail du compte.
    if (res.status === 428 && data.needCode) {
      setAccountCodeSentTo(data.sentTo ?? "ton e-mail");
      setAccountCode("");
      return;
    }
    if (!res.ok) {
      setAccountError(data.error ?? t.genericError);
      return;
    }

    setAccountSuccess(t.accountSaved);
    setAccountCodeSentTo(null);
    setAccountCode("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    router.refresh();
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  async function handleCancel() {
    if (cancelCodeSentTo && cancelCode.length !== 6) {
      setCancelError("Saisis le code à 6 chiffres reçu par e-mail.");
      return;
    }
    setCancelLoading(true);
    setCancelError(null);
    const res = await fetch("/api/stripe/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cancelCodeSentTo ? { emailCode: cancelCode } : {}),
    }).catch(() => null);
    setCancelLoading(false);
    if (res && res.status === 428) {
      const data = await res.json().catch(() => ({}));
      setCancelCodeSentTo((data as { sentTo?: string }).sentTo ?? "ton e-mail");
      setCancelCode("");
      return;
    }
    if (!res || !res.ok) {
      const data = res ? await res.json().catch(() => ({})) : {};
      setCancelError(
        (data as { error?: string }).error ?? "La résiliation n'a pas pu être faite. Réessaie dans un instant ou contacte-nous."
      );
      return;
    }
    {
      // Affiche sur /pricing le résultat du remboursement (forfait annuel).
      const data = await res.json().catch(() => ({}));
      // Mensuel : résiliation programmée à la fin du mois payé, le client
      // garde l'accès d'ici là — on reste sur cette page avec l'info.
      if (data.scheduled) {
        if (typeof data.endsAt === "number" && data.endsAt > 0) setScheduledEndMs(data.endsAt);
        setCancelScheduled(true);
        setConfirmCancel(false);
        router.refresh();
        return;
      }
      if (data.refundFailed) router.push("/pricing?refund=error");
      else if (data.refundedCents > 0) router.push(`/pricing?refund=${data.refundedCents}`);
      else router.push("/pricing?canceled=1");
    }
  }

  async function handleResume() {
    setResumeLoading(true);
    setCancelError(null);
    const res = await fetch("/api/stripe/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resume: true }),
    }).catch(() => null);
    setResumeLoading(false);
    if (!res || !res.ok) {
      const data = res ? await res.json().catch(() => ({})) : {};
      setCancelError((data as { error?: string }).error ?? t.genericError);
      return;
    }
    setCancelScheduled(false);
    router.refresh();
  }

  const endDate = scheduledEndMs ? formatEndDate(scheduledEndMs, currentLanguage) : "";

  return (
    <div style={{ width: "100%", maxWidth: 480 }}>
      <h1 style={{ fontSize: 18, fontWeight: 600, marginBottom: 20 }}>{t.title}</h1>

      {upgrade && (
        <div className="panel" style={{ marginBottom: 16, padding: "12px 16px", fontSize: 13 }}>
          Choisis un nouveau mot de passe plus sûr ci-dessous.
        </div>
      )}

      {/* Apparence + langue */}
      <div className="panel" style={{ marginBottom: 16, padding: "18px 20px" }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 14 }}>{t.appearance}</div>

        <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>{t.wallpaper}</label>
        <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
          <button
            type="button"
            onClick={() => savePrefs({ theme: "dark" })}
            disabled={prefsLoading}
            className={currentTheme === "dark" ? "btn-primary" : "btn-secondary"}
            style={{ flex: 1 }}
          >
            {t.dark}
          </button>
          <button
            type="button"
            onClick={() => savePrefs({ theme: "light" })}
            disabled={prefsLoading}
            className={currentTheme === "light" ? "btn-primary" : "btn-secondary"}
            style={{ flex: 1 }}
          >
            {t.light}
          </button>
        </div>

        <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>{t.language}</label>
        <select
          value={currentLanguage}
          onChange={(e) => savePrefs({ language: e.target.value as "fr" | "en" | "ja" | "ru" })}
          disabled={prefsLoading}
          className="field-input"
        >
          {LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
        <p style={{ fontSize: 11, color: "var(--muted)", marginTop: 8, lineHeight: 1.5 }}>
          {t.langNote}
        </p>
      </div>

      {/* Essai terminé (24/12) : le moment où le client choisit, donc un
          message chaleureux aux couleurs de Spark, qui rappelle que tout est
          gardé. Jamais l'encadré rouge « Accès bloqué » pour un essai. */}
      {blocked && subscriptionStatus === "TRIAL" && (
        <div
          className="panel"
          style={{
            marginBottom: 16,
            padding: "18px 20px",
            border: "1px solid rgba(var(--line-rgb), 0.4)",
            background: "linear-gradient(135deg, rgba(var(--line-rgb), 0.12), rgba(var(--line2-rgb), 0.1)), var(--panel)",
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 650, marginBottom: 6 }}>{t.trialOverTitle}</div>
          <p style={{ fontSize: 13.5, color: "var(--text-soft, var(--text))", lineHeight: 1.6, marginBottom: 14 }}>
            {t.trialOverText}
          </p>
          <button className="btn-primary" onClick={() => router.push("/pricing")}>
            {t.trialOverCta}
          </button>
        </div>
      )}

      {blocked && subscriptionStatus !== "TRIAL" && (
        <div
          className="panel"
          style={{
            marginBottom: 16,
            padding: "16px 18px",
            border: "1px solid rgba(var(--danger-rgb), 0.4)",
            background: "rgba(var(--danger-rgb), 0.08)",
          }}
        >
          <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--danger-text)", marginBottom: 6 }}>
            {t.blockedTitle}
          </div>
          <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: 14 }}>
            {subscriptionStatus === "CANCELED" ? t.blockedCanceled : t.blockedNoPlan}
          </p>
          <button className="btn-primary" onClick={() => router.push("/pricing")}>
            {t.viewPlans}
          </button>
        </div>
      )}

      {/* Email + mot de passe — vrai formulaire fonctionnel */}
      <form onSubmit={handleAccountSubmit} className="panel" style={{ marginBottom: 16, padding: "18px 20px" }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 14 }}>{t.account}</div>

        <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>{t.email}</label>
        <input
          type="email"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          className="field-input"
          style={{ marginBottom: 14 }}
        />

        <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
          {t.newPasswordLabel} <span style={{ opacity: 0.6 }}>{t.newPasswordHint}</span>
        </label>
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className="field-input"
          placeholder={t.newPasswordPlaceholder}
          autoComplete="new-password"
          maxLength={128}
          style={{ marginBottom: passwordTried ? 0 : 10 }}
        />
        {passwordTried && (
          <div style={{ marginBottom: 10 }}>
            <PasswordRules password={newPassword} show />
          </div>
        )}
        {newPassword && (
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="field-input"
            placeholder={t.confirmPasswordPlaceholder}
            style={{ marginBottom: 10 }}
          />
        )}

        <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginTop: 8, marginBottom: 6 }}>
          {t.currentPasswordLabel} <span style={{ opacity: 0.6 }}>{t.currentPasswordHint}</span>
        </label>
        <input
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          className="field-input"
          placeholder={t.currentPasswordPlaceholder}
          style={{ marginBottom: 14 }}
        />

        {accountCodeSentTo && <EmailCodeField sentTo={accountCodeSentTo} value={accountCode} onChange={setAccountCode} />}
        {accountError && <div className="error-text" style={{ marginBottom: 10 }}>{accountError}</div>}
        {accountSuccess && (
          <div style={{ fontSize: 12.5, color: "var(--success-text)", marginBottom: 10 }}>{accountSuccess}</div>
        )}

        <button type="submit" disabled={accountLoading} className="btn-primary" style={{ width: "100%" }}>
          {accountLoading ? t.saving : t.save}
        </button>
      </form>

      {!blocked && cancelScheduled && (
        <div className="panel" style={{ marginBottom: 16, padding: "16px 18px", border: "1px solid rgba(var(--warning-rgb), 0.45)" }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>{t.scheduledTitle}</div>
          <p suppressHydrationWarning style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: 12 }}>
            {t.scheduledText.replace("{date}", endDate || "—")}
          </p>
          {cancelError && <div className="error-text" style={{ marginBottom: 10 }}>{cancelError}</div>}
          <button className="btn-primary" onClick={handleResume} disabled={resumeLoading}>
            {resumeLoading ? "..." : t.keepPlan}
          </button>
        </div>
      )}

      {!blocked && !cancelScheduled && (
        <div className="panel" style={{ marginBottom: 16, overflow: "hidden" }}>
          <Row label={t.changePlan} sub={t.changePlanSub} last={!canCancel} onClick={() => router.push("/pricing")} />
          {!canCancel ? null : !confirmCancel ? (
            <Row
              label={t.cancelPlan}
              sub={t.cancelPlanSub}
              danger
              last
              onClick={() => setConfirmCancel(true)}
            />
          ) : (
            <div style={{ padding: "15px 18px" }}>
              <p style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 10 }}>
                {billing?.yearly ? t.cancelConfirmText : billing ? t.cancelConfirmMonthly.replace("{date}", endDate) : t.cancelConfirmGeneric}
              </p>
              {/* Ce que la résiliation met en pause (le plan reste lisible). Une
                  simple information : la résiliation reste à un clic. */}
              <div style={{ fontSize: 12.5, color: "var(--text-soft)", marginBottom: 6 }}>{t.pausedTitle}</div>
              <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 3, marginBottom: 8 }}>
                {PAUSED_FEATURES.map((f) => (
                  <li key={f} style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.45 }}>
                    ⏸ {f}
                  </li>
                ))}
              </ul>
              <p style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>
                {t.pausedNote}
              </p>
              {cancelCodeSentTo && <EmailCodeField sentTo={cancelCodeSentTo} value={cancelCode} onChange={setCancelCode} />}
              {cancelError && <div className="error-text" style={{ marginBottom: 10 }}>{cancelError}</div>}
              <div style={{ display: "flex", gap: 10 }}>
                <button className="btn-secondary" onClick={() => setConfirmCancel(false)} style={{ flex: 1 }}>
                  {t.cancel}
                </button>
                <button className="btn-danger" onClick={handleCancel} disabled={cancelLoading} style={{ flex: 1 }}>
                  {cancelLoading ? t.confirming : t.confirm}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!blocked && (
        <div className="panel" style={{ marginBottom: 16, padding: "15px 18px" }}>
          <div style={{ fontSize: 13, color: "var(--text)", marginBottom: 4 }}>
            {t.telegramTeaser}
          </div>
          <a href="https://t.me/Raphael42r" target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: "var(--accent, var(--line))" }}>
            {t.telegramLink}
          </a>
        </div>
      )}

      <div className="panel" style={{ overflow: "hidden" }}>
        <Row label={t.logout} onClick={handleLogout} last />
      </div>
    </div>
  );
}

function Row({
  label,
  sub,
  danger,
  last,
  onClick,
}: {
  label: string;
  sub?: string;
  danger?: boolean;
  last?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "15px 18px",
        borderBottom: last ? "none" : "1px solid var(--border)",
        fontSize: 13.5,
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ color: danger ? "var(--danger-text)" : "var(--text)" }}>{label}</span>
        {sub && <span style={{ color: "var(--muted)", fontSize: 11.5 }}>{sub}</span>}
      </div>
      {onClick && <span style={{ color: "var(--muted)" }}>›</span>}
    </div>
  );
}
