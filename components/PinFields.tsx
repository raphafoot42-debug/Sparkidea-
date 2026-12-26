"use client";

import type { CSSProperties, ReactNode } from "react";

// Petits éléments partagés du code PIN (Historique + Paramètres).

export async function callPin(body: Record<string, unknown>, en?: boolean): Promise<{ sentTo?: string; recoveryEmail?: string }> {
  const res = await fetch("/api/projects/lock", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? (en ? "Error, try again." : "Erreur, réessaie."));
  return data;
}

export function errMsg(e: unknown, en?: boolean): string {
  return e instanceof Error ? e.message : en ? "Error, try again." : "Erreur, réessaie.";
}

const big: CSSProperties = { textAlign: "center", fontSize: 18, letterSpacing: 8 };

/** Champ à 6 chiffres masqués (code PIN). */
export function PinInput({
  value,
  onChange,
  placeholder = "Code PIN",
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <input
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={6}
      value={value}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
      placeholder={placeholder}
      className="field-input"
      style={big}
      aria-label={placeholder}
    />
  );
}

/** Champ du code à 6 chiffres reçu par e-mail (visible). */
export function EmailCodeInput({ value, onChange, en }: { value: string; onChange: (v: string) => void; en?: boolean }) {
  const label = en ? "Code received by email" : "Code reçu par e-mail";
  return (
    <input
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={value}
      autoFocus
      onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
      placeholder={label}
      className="field-input"
      style={big}
      aria-label={label}
    />
  );
}

export function Notice({ kind, children }: { kind: "error" | "ok" | "info"; children: ReactNode }) {
  const color = kind === "error" ? "var(--danger-text)" : kind === "ok" ? "var(--success-text)" : "var(--muted)";
  return (
    <div role={kind === "error" ? "alert" : undefined} style={{ fontSize: 12.5, color, lineHeight: 1.5 }}>
      {children}
    </div>
  );
}
