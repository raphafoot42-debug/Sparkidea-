"use client";

import { useEffect, useRef, useState } from "react";
import { useSiteLang } from "./LangProvider";

// ---------------------------------------------------------------------------
// COMPTEUR DE TOKENS (23/12, demandé par Raphaël) : le client voit en
// permanence ce qu'il lui reste, à côté du menu et dans le menu, et le
// chiffre descend tout seul dès qu'il utilise Spark.
// Une seule lecture partagée par tous les compteurs de la page. Elle est
// relancée après chaque appel au serveur qui peut consommer (POST vers
// /api/…), quand la page revient au premier plan, et si une page envoie
// l'évènement "spark:tokens". Lecture en base uniquement : gratuit.
// ---------------------------------------------------------------------------

export type Usage = { used: number; limit: number; left: number; trial: boolean; resetsAt: string | null };

let current: Usage | null = null;
let lastDrop = 0;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let installed = false;

async function load() {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await fetch("/api/usage", { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as Usage;
      if (typeof next.left !== "number") return;
      lastDrop = current && next.left < current.left ? current.left - next.left : 0;
      current = next;
      listeners.forEach((l) => l());
    } catch {
      // Hors ligne : on garde le dernier chiffre.
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Demande une relecture du compteur (après une action IA, par exemple). */
export function refreshTokens(delay = 700) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void load(), delay);
}

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await original(input, init);
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
      if (method !== "GET" && /\/api\//.test(url) && !/\/api\/usage/.test(url)) {
        refreshTokens(900);
        // Réponse en flux (chat) : on relit plus tard, sans copier le flux
        // (une copie empêcherait le bouton Stop d'arrêter vraiment la réponse).
        if ((res.headers.get("content-type") || "").includes("stream")) {
          setTimeout(() => refreshTokens(0), 12_000);
          setTimeout(() => refreshTokens(0), 40_000);
        }
      }
    } catch {
      // Jamais bloquant.
    }
    return res;
  };
  window.addEventListener("spark:tokens", () => refreshTokens(200));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshTokens(200);
  });
  setInterval(() => {
    if (document.visibilityState === "visible") void load();
  }, 120_000);
}

function useUsage(): { usage: Usage | null; drop: number } {
  const [, force] = useState(0);
  const [drop, setDrop] = useState(0);
  useEffect(() => {
    install();
    const l = () => {
      force((n) => n + 1);
      if (lastDrop > 0) {
        setDrop(lastDrop);
        setTimeout(() => setDrop(0), 2200);
      }
    };
    listeners.add(l);
    if (!current) void load();
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { usage: current, drop };
}

export function formatShort(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} M`;
  if (n >= 10_000) return `${Math.round(n / 1000).toLocaleString("fr-FR")} k`;
  return n.toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ");
}

function colorFor(ratio: number): string {
  if (ratio <= 0.05) return "#ef4444";
  if (ratio <= 0.2) return "#f59e0b";
  return "var(--line)";
}

function resetText(u: Usage, en: boolean): string {
  if (u.trial) return en ? "Shared between Spark and the project map" : "Partagés entre Spark et la carte du projet";
  if (!u.resetsAt) return "";
  const d = new Date(u.resetsAt).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long" });
  return en ? `Renews on ${d}` : `Renouvellement le ${d}`;
}

const COSTS_FR: [string, string][] = [
  ["Message, mode Rapide", "1 k – 3 k"],
  ["Message, mode Standard", "4 k – 8 k"],
  ["Message, mode Puissant", "8 k – 15 k"],
  ["Action réalisée par Spark", "20 k – 40 k"],
];
const COSTS_EN: [string, string][] = [
  ["Message, Fast mode", "1k – 3k"],
  ["Message, Standard mode", "4k – 8k"],
  ["Message, Powerful mode", "8k – 15k"],
  ["Action done by Spark", "20k – 40k"],
];

function Ring({ ratio, size = 22 }: { ratio: number; size?: number }) {
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeOpacity={0.15} strokeWidth={3} fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={colorFor(ratio)}
        strokeWidth={3}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.max(0, Math.min(1, ratio)))}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dashoffset .6s ease" }}
      />
    </svg>
  );
}

function Details({ usage, en, onClose }: { usage: Usage; en: boolean; onClose: () => void }) {
  const ratio = usage.limit > 0 ? usage.left / usage.limit : 0;
  const costs = en ? COSTS_EN : COSTS_FR;
  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,.42)", backdropFilter: "blur(10px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(420px,100%)", background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 24, padding: "22px 22px 18px", color: "var(--text)" }}
      >
        <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--muted)" }}>
          {en ? "Usage" : "Utilisation"}
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 8 }}>
          <b style={{ fontSize: 30, letterSpacing: "-.02em", fontVariantNumeric: "tabular-nums" }}>{formatShort(usage.left)}</b>
          <span style={{ color: "var(--muted)", fontSize: 14 }}>
            {usage.trial ? (en ? "messages left of" : "messages restants sur") : en ? "tokens left of" : "tokens restants sur"} {formatShort(usage.limit)}
          </span>
        </div>
        <div style={{ height: 8, borderRadius: 99, background: "var(--surface-subtle, rgba(127,127,127,.15))", marginTop: 12, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${Math.max(2, ratio * 100)}%`, background: colorFor(ratio), borderRadius: 99, transition: "width .6s ease" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>
          <span>{resetText(usage, en)}</span>
          <span style={{ fontVariantNumeric: "tabular-nums" }}>{formatShort(usage.used)} {en ? "used" : "utilisés"}</span>
        </div>
        {usage.trial ? (
          <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.55, marginTop: 16 }}>
            {en
              ? "During your free trial, Spark answers 8 messages in all, whichever model you choose. The map, your actions, the analysis and your competition use none."
              : "Pendant ton essai, Spark répond à 8 messages en tout, quel que soit le modèle choisi. La carte, tes actions, l'analyse et ta concurrence n'en utilisent aucun."}
          </p>
        ) : (
        <>

        <div style={{ fontSize: 12, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--muted)", fontWeight: 600, margin: "20px 0 6px" }}>
          {en ? "Average usage" : "Consommation moyenne"}
        </div>
        {costs.map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderTop: "1px solid var(--border)", fontSize: 14 }}>
            <span>{k}</span>
            <span style={{ color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}>{v}</span>
          </div>
        ))}
        <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.55, marginTop: 12 }}>
          {en
            ? "The map, analysis, business plan and news are included and use no tokens."
            : "La carte, l'analyse, le business plan et les actualités sont inclus et ne consomment pas de tokens."}
        </p>
        </>
        )}
      </div>
    </div>
  );
}

/**
 * variant "pill" : petit compteur à côté du bouton du menu (toujours visible).
 * variant "card" : bloc complet dans le menu.
 * variant "inline" : texte court, par exemple sous un bouton qui consomme.
 */
export function TokenMeter({ variant = "card" }: { variant?: "pill" | "card" | "inline" | "tile" }) {
  const en = useSiteLang() === "en";
  const { usage, drop } = useUsage();
  const [open, setOpen] = useState(false);
  const shown = useAnimated(usage?.left ?? null);
  if (!usage) return null;
  const ratio = usage.limit > 0 ? usage.left / usage.limit : 0;
  const label = usage.trial ? (en ? "messages left" : "messages restants") : en ? "tokens left" : "tokens restants";

  if (variant === "inline") {
    return (
      <span style={{ fontSize: 12, color: ratio <= 0.2 ? colorFor(ratio) : "var(--muted)" }}>
        {formatShort(shown ?? usage.left)} {label}
      </span>
    );
  }

  const dropChip =
    drop > 0 ? (
      <span
        style={{ position: "absolute", right: 6, top: -14, fontSize: 11, fontWeight: 700, color: "var(--muted)", animation: "tokdrop 2.2s ease forwards", pointerEvents: "none" }}
      >
        −{formatShort(drop)}
      </span>
    ) : null;

  return (
    <>
      <style>{`@keyframes tokdrop{0%{opacity:0;transform:translateY(6px)}15%{opacity:1;transform:none}80%{opacity:1}100%{opacity:0;transform:translateY(-6px)}}`}</style>
      {variant === "tile" ? (
        <button
          onClick={() => setOpen(true)}
          style={{ position: "relative", textAlign: "left", background: "none", border: "none", padding: 0, color: "var(--text)", cursor: "pointer", fontFamily: "inherit" }}
        >
          <b style={{ display: "block", fontSize: 26, letterSpacing: "-.02em", fontVariantNumeric: "tabular-nums" }}>{formatShort(shown ?? usage.left)}</b>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {en ? "of" : "sur"} {formatShort(usage.limit)}
          </span>
          <div style={{ height: 5, borderRadius: 99, background: "rgba(127,127,127,.18)", marginTop: 8, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${Math.max(2, ratio * 100)}%`, background: colorFor(ratio), borderRadius: 99, transition: "width .6s ease" }} />
          </div>
          {dropChip}
        </button>
      ) : variant === "pill" ? (
        <button
          onClick={() => setOpen(true)}
          aria-label={`${formatShort(usage.left)} ${label}`}
          style={{ position: "relative", height: 38, padding: "0 12px 0 9px", borderRadius: 10, background: "var(--panel)", border: "1px solid var(--border)", color: "var(--text)", display: "flex", alignItems: "center", gap: 7, cursor: "pointer", backdropFilter: "blur(6px)", fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
        >
          <Ring ratio={ratio} />
          {formatShort(shown ?? usage.left)}
          {dropChip}
        </button>
      ) : (
        <button
          onClick={() => setOpen(true)}
          style={{ position: "relative", width: "100%", textAlign: "left", marginTop: 14, padding: "11px 12px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--surface-subtle)", color: "var(--text)", cursor: "pointer" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 12, color: "var(--muted)" }}>
            <span>{usage.trial ? (en ? "Free trial" : "Essai gratuit") : "Tokens"}</span>
            <span>{usage.trial ? `${usage.left} / ${usage.limit}` : `${Math.round(ratio * 100)} %`}</span>
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>
            {formatShort(shown ?? usage.left)} <span style={{ fontWeight: 400, fontSize: 12.5, color: "var(--muted)" }}>{label}</span>
          </div>
          <div style={{ height: 5, borderRadius: 99, background: "rgba(127,127,127,.18)", marginTop: 8, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${Math.max(2, ratio * 100)}%`, background: colorFor(ratio), borderRadius: 99, transition: "width .6s ease" }} />
          </div>
          <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 6 }}>{resetText(usage, en)}</div>
          {dropChip}
        </button>
      )}
      {open && <Details usage={usage} en={en} onClose={() => setOpen(false)} />}
    </>
  );
}

// Le chiffre descend en douceur au lieu de sauter.
function useAnimated(target: number | null): number | null {
  const [value, setValue] = useState<number | null>(target);
  const from = useRef<number | null>(target);
  useEffect(() => {
    if (target === null) return;
    const start = from.current ?? target;
    if (start === target) {
      setValue(target);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      const v = Math.round(start + (target - start) * (1 - Math.pow(1 - k, 3)));
      setValue(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return value;
}
