"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Device } from "@/lib/devices";

// Paramètres → Appareils connectés.
// 26/12 : nouvelle présentation (Paramètres) et textes en français et anglais ;
// mêmes appels qu'avant (/api/account/sessions).

function since(iso: string, en: boolean): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 15) return en ? "Active now" : "Actif maintenant";
  if (min < 60) return en ? `${min} min ago` : `Il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return en ? `${h} h ago` : `Il y a ${h} h`;
  const d = Math.round(h / 24);
  if (d === 1) return en ? "Yesterday" : "Hier";
  return en ? `${d} days ago` : `Il y a ${d} jours`;
}

export function DevicesSettings({ devices, lang = "fr" }: { devices: Device[]; lang?: "fr" | "en" }) {
  const router = useRouter();
  const en = lang === "en";
  const t = (fr: string, enText: string) => (en ? enText : fr);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const others = devices.filter((d) => !d.current).length;

  async function call(body: object, key: string) {
    if (busy) return;
    setBusy(key);
    setError(null);
    const res = await fetch("/api/account/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    setBusy(null);
    if (!res || !res.ok) {
      const data = res ? await res.json().catch(() => ({})) : {};
      setError((data as { error?: string }).error ?? t("Erreur, réessaie.", "Error, try again."));
      return;
    }
    router.refresh();
  }

  return (
    <>
      <div className="st-cd">
        {devices.map((d) => (
          <div className="st-li" key={d.id}>
            <div className="st-lb">
              {en ? d.label.replace(" sur ", " on ") : d.label}
              <small className={d.current ? "me" : undefined}>{d.current ? t("Cet appareil", "This device") : since(d.lastSeenAt, en)}</small>
            </div>
            {!d.current && (
              <button type="button" className="st-sm" disabled={!!busy} onClick={() => call({ action: "revoke", id: d.id }, d.id)}>
                {busy === d.id ? "…" : t("Déconnecter", "Log out")}
              </button>
            )}
          </div>
        ))}
      </div>
      {error && (
        <p className="st-msg err st-after" role="alert">
          {error}
        </p>
      )}
      {others > 0 ? (
        <div className="st-cd">
          <button type="button" className="st-li st-click danger" disabled={!!busy} onClick={() => call({ action: "revoke-others" }, "all")}>
            <span className="st-lb">{busy === "all" ? "…" : t("Déconnecter tous les autres appareils", "Log out all other devices")}</span>
          </button>
        </div>
      ) : (
        <p className="st-note st-after">{t("Ton compte n'est ouvert que sur cet appareil.", "Your account is only open on this device.")}</p>
      )}
      <p className="st-note st-after">{t("Un e-mail te prévient quand ton compte s'ouvre sur un appareil inconnu.", "An email warns you when your account is opened on an unknown device.")}</p>
    </>
  );
}
