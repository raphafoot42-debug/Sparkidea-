"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSiteLang } from "./LangProvider";
import { SPARK_CHAT_MODES, type SparkMode } from "@/lib/plan-rights";

// ---------------------------------------------------------------------------
// COMPTEUR DE TOKENS (23/12, demandé par Raphaël) : le client voit en
// permanence ce qu'il lui reste, à côté du menu et dans le menu, et le
// chiffre descend tout seul dès qu'il utilise Spark.
// Une seule lecture partagée par tous les compteurs de la page. Elle est
// relancée après chaque appel au serveur qui peut consommer (POST vers
// /api/…), quand la page revient au premier plan, et si une page envoie
// l'évènement "spark:tokens". Lecture en base uniquement : gratuit.
// ---------------------------------------------------------------------------

// base = tokens du forfait ; extra = tokens en plus achetés ce mois-ci (26/12) ; limit = base + extra.
export type Usage = { used: number; limit: number; left: number; trial: boolean; resetsAt: string | null; level?: number; base?: number; extra?: number };
type ProjectUsage = { title: string; hidden: boolean; month: number; total: number };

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

/** Le même compteur, pour le menu et ton compte (components/AccountMenu.tsx). */
export function useTokenUsage(): { usage: Usage | null; drop: number } {
  return useUsage();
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

export function formatShort(n: number, lang: "fr" | "en" = "fr"): string {
  const loc = lang === "en" ? "en-GB" : "fr-FR";
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString(loc, { maximumFractionDigits: 2 })} M`;
  if (n >= 10_000) return `${Math.round(n / 1000).toLocaleString(loc)} k`;
  return n.toLocaleString(loc).replace(/\u202f|\u00a0/g, " ");
}

export function colorFor(ratio: number): string {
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

export function Ring({ ratio, size = 22, stroke = 3 }: { ratio: number; size?: number; stroke?: number }) {
  const r = size / 2 - stroke;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeOpacity={0.15} strokeWidth={stroke} fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={colorFor(ratio)}
        strokeWidth={stroke}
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

// Consommation moyenne par mode de Spark (ordre de grandeur constaté), et le
// milieu de chaque fourchette pour l'estimation « en pratique ».
export const MODE_COST: Record<SparkMode, { fr: string; en: string; avg: string; avgEn: string; mid: number }> = {
  rapide: { fr: "Rapide", en: "Fast", avg: "1 k – 3 k", avgEn: "1k – 3k", mid: 2_000 },
  standard: { fr: "Standard", en: "Standard", avg: "4 k – 8 k", avgEn: "4k – 8k", mid: 6_000 },
  puissant: { fr: "Puissant", en: "Powerful", avg: "8 k – 15 k", avgEn: "8k – 15k", mid: 11_500 },
  // Fable 5.2 compte double (25/12).
  avance: { fr: "Avancé", en: "Advanced", avg: "16 k – 30 k", avgEn: "16k – 30k", mid: 23_000 },
};
// Recherche sur le web avec Opus 5.5 (25/12) : les pages lues comptent aussi.
export const WEB_COST = { avg: "40 k – 80 k", avgEn: "40k – 80k", mid: 60_000, minTier: 2 };
// « Spark s'en occupe » : à partir d'Élite seulement.
export const ACTION_COST = { avg: "20 k – 40 k", avgEn: "20k – 40k", mid: 30_000, minTier: 2 };

function approx(n: number, en: boolean): string {
  const r = n >= 1000 ? Math.floor(n / 100) * 100 : n >= 100 ? Math.floor(n / 10) * 10 : Math.floor(n);
  return r.toLocaleString(en ? "en-GB" : "fr-FR").replace(/\u202f|\u00a0/g, " ");
}

const US_CSS = `
.us-scrim{position:fixed;inset:0;z-index:95;background:rgba(0,0,0,.42);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;animation:us-fade .2s ease}
.us-sheet{width:min(500px,100%);max-height:calc(100vh - 40px);overflow-y:auto;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:24px;padding:20px 22px 22px;animation:us-pop .25s ease;text-align:left}
.us-handle{display:none;width:38px;height:5px;border-radius:99px;background:rgba(127,127,127,.35);margin:0 auto 12px}
.us-head{display:flex;align-items:flex-start;gap:12px}
.us-head h2{font-size:18px;font-weight:650;letter-spacing:-.01em}
.us-head p{font-size:13px;color:var(--muted);margin-top:2px}
.us-x{margin-left:auto;flex:none;width:32px;height:32px;border-radius:999px;border:none;background:rgba(var(--tint-rgb),.08);color:var(--text);display:flex;align-items:center;justify-content:center;cursor:pointer}
.us-x:hover{background:rgba(var(--tint-rgb),.13)}
.us-main{margin-top:16px;border-radius:18px;border:1px solid var(--border);background:var(--surface-subtle);padding:14px 16px}
.us-k{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.us-k b{font-size:12.5px;letter-spacing:0;text-transform:none;color:var(--text);font-variant-numeric:tabular-nums}
.us-big{font-size:32px;font-weight:700;letter-spacing:-.02em;margin-top:6px;font-variant-numeric:tabular-nums}
.us-big small{font-size:13.5px;font-weight:400;color:var(--muted);letter-spacing:0;margin-left:6px}
.us-gauge{height:8px;border-radius:99px;background:rgba(127,127,127,.18);overflow:hidden;margin-top:10px}
.us-gauge i{display:block;height:100%;border-radius:99px;transition:width .6s ease}
.us-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.us-tile{border-radius:16px;border:1px solid var(--border);background:var(--surface-subtle);padding:11px 14px}
.us-tile span{display:block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.us-tile b{display:block;font-size:18px;font-weight:700;margin-top:4px;font-variant-numeric:tabular-nums}
.us-block{margin-top:10px;border-radius:16px;border:1px solid var(--border);background:var(--surface-subtle);padding:12px 14px}
.us-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--border);font-size:13.5px}
.us-row:last-of-type{border-bottom:none}
.us-row span:first-child{color:var(--text-soft,var(--text))}
.us-row span:first-child em{font-style:normal;color:var(--muted)}
.us-row span:last-child{color:var(--muted);text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.us-prow .us-row{border-bottom:none;padding-bottom:2px}
.us-pbar{height:4px;border-radius:99px;background:rgba(127,127,127,.18);overflow:hidden;margin-bottom:6px}
.us-pbar i{display:block;height:100%;border-radius:99px;background:var(--text);opacity:.5}
.us-note{font-size:12.5px;color:var(--muted);line-height:1.5;margin-top:6px}
@keyframes us-fade{from{opacity:0}}
@keyframes us-pop{from{opacity:0;transform:scale(.97)}}
@keyframes us-up{from{transform:translateY(100%)}}
@media (max-width:640px){
  .us-scrim{align-items:flex-end;padding:0}
  .us-sheet{width:100%;max-height:90vh;border-radius:24px 24px 0 0;padding:10px 16px 24px;animation:us-up .3s ease}
  .us-handle{display:block}
}
`;

/**
 * La fiche complète de ton utilisation (« Voir plus »), façon Claude : ce qu'il
 * reste, ce qui est utilisé, la date de renouvellement, ce que ça représente
 * en messages, et la consommation moyenne de chaque mode. Se ferme en
 * touchant à côté ou avec Échap. Lecture seule : rien ne coûte.
 */
export function UsageSheet({ usage, en, onClose, planName }: { usage: Usage; en: boolean; onClose: () => void; planName?: string | null }) {
  const [mounted, setMounted] = useState(false);
  // Tokens par projet (25/12, dès Pro) : chargés à l'ouverture de la fiche.
  const [projects, setProjects] = useState<ProjectUsage[] | null>(null);
  useEffect(() => {
    if (usage.trial || (usage.level ?? 0) < 1) return;
    fetch("/api/usage?detail=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProjects(Array.isArray(d?.projects) ? d.projects : []))
      .catch(() => setProjects([]));
  }, [usage.trial, usage.level]);
  useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!mounted) return null;

  const lang = en ? "en" : "fr";
  const level = typeof usage.level === "number" ? usage.level : 0;
  const ratio = usage.limit > 0 ? usage.left / usage.limit : 0;
  const usedPct = Math.min(100, Math.max(0, Math.round((1 - ratio) * 100)));
  const renew = usage.resetsAt
    ? new Date(usage.resetsAt).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long" })
    : "";
  const modes = SPARK_CHAT_MODES.filter((m) => level >= m.minTier);
  const model = (id: SparkMode) => (SPARK_CHAT_MODES.find((m) => m.id === id)?.name ?? "").replace("Claude ", "");
  const subtitle = usage.trial
    ? en
      ? "Free trial"
      : "Essai gratuit"
    : `${planName ? `${planName} · ` : ""}${en ? `renews on ${renew}` : `se renouvelle le ${renew}`}`;

  return createPortal(
    <div className="us-scrim" onClick={onClose}>
      <style>{US_CSS}</style>
      <div className="us-sheet" role="dialog" aria-modal aria-label={en ? "Usage" : "Utilisation"} onClick={(e) => e.stopPropagation()}>
        <div className="us-handle" />
        <div className="us-head">
          <div>
            <h2>{en ? "Usage" : "Utilisation"}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="us-x" onClick={onClose} aria-label={en ? "Close" : "Fermer"}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div className="us-main">
          <div className="us-k">
            {usage.trial ? (en ? "Trial tokens" : "Tokens de l'essai") : en ? "Tokens this month" : "Tokens du mois"}
            <b>
              {usedPct}
              {en ? "% used" : " % utilisés"}
            </b>
          </div>
          <div className="us-big">
            {formatShort(usage.left, lang)}
            <small>
              {usage.trial ? (en ? "tokens left of" : "tokens restants sur") : en ? "left of" : "restants sur"} {formatShort(usage.limit, lang)}
            </small>
          </div>
          <div className="us-gauge">
            <i style={{ width: `${Math.max(2, ratio * 100)}%`, background: colorFor(ratio) }} />
          </div>
        </div>

        {usage.trial ? (
          <div className="us-block">
            <p className="us-note" style={{ marginTop: 0 }}>
              {en
                ? "During your free trial, Spark answers with 8 tokens in all, whichever model you choose. They are shared between Spark and the project map. The map, your actions, the analysis and your competition use none."
                : "Pendant ton essai, Spark répond avec 8 tokens en tout, quel que soit le modèle choisi. Ils sont partagés entre Spark et la carte du projet. La carte, tes actions, l'analyse et ta concurrence n'en utilisent aucun."}
            </p>
          </div>
        ) : (
          <>
            <div className="us-grid">
              <div className="us-tile">
                <span>{en ? "Left" : "Restants"}</span>
                <b>{formatShort(usage.left, lang)}</b>
              </div>
              <div className="us-tile">
                <span>{en ? "Used this month" : "Utilisés ce mois-ci"}</span>
                <b>{formatShort(usage.used, lang)}</b>
              </div>
              <div className="us-tile">
                <span>{(usage.extra ?? 0) > 0 ? (en ? "Total this month" : "Total du mois") : en ? "Plan total" : "Total du forfait"}</span>
                <b>{formatShort(usage.limit, lang)}</b>
              </div>
              <div className="us-tile">
                <span>{en ? "Renews on" : "Renouvellement"}</span>
                <b>{renew}</b>
              </div>
            </div>

            {level >= 1 && projects && (
              <div className="us-block">
                <div className="us-k">{en ? "By project, this month" : "Par projet, ce mois-ci"}</div>
                {projects.length === 0 ? (
                  <p className="us-note">
                    {en ? "Nothing yet: each project's tokens show up here as soon as you use them." : "Rien pour l'instant : les tokens de chaque projet s'affichent ici dès que tu les utilises."}
                  </p>
                ) : (
                  <>
                    {projects.map((p, i) => (
                      <div className="us-prow" key={i}>
                        <div className="us-row">
                          <span>{p.hidden ? (en ? "Protected project" : "Projet protégé") : p.title}</span>
                          <span>{formatShort(p.month, lang)}</span>
                        </div>
                        <div className="us-pbar">
                          <i style={{ width: `${Math.min(100, (p.month / Math.max(1, usage.used)) * 100)}%` }} />
                        </div>
                      </div>
                    ))}
                    <p className="us-note">
                      {en ? "Reset every month. Since the start: " : "Remis à zéro chaque mois. Depuis le début : "}
                      {projects.map((p) => `${p.hidden ? (en ? "Protected project" : "Projet protégé") : p.title} ${formatShort(p.total, lang)}`).join(" · ")}.
                    </p>
                  </>
                )}
              </div>
            )}

            <div className="us-block">
              <div className="us-k">{en ? "What you have left, in practice" : "Ce qu'il te reste, en pratique"}</div>
              {modes.map((m) => (
                <div className="us-row" key={m.id}>
                  <span>
                    {en ? `${MODE_COST[m.id].en} mode messages` : `Messages en mode ${MODE_COST[m.id].fr}`} <em>· {model(m.id)}</em>
                  </span>
                  <span>
                    {en ? "about" : "environ"} {approx(usage.left / MODE_COST[m.id].mid, en)}
                  </span>
                </div>
              ))}
              {level >= WEB_COST.minTier && (
                <div className="us-row">
                  <span>
                    {en ? "Web searches" : "Recherches sur le web"} <em>· Opus 5.5</em>
                  </span>
                  <span>
                    {en ? "about" : "environ"} {approx(usage.left / WEB_COST.mid, en)}
                  </span>
                </div>
              )}
              {level >= ACTION_COST.minTier && (
                <div className="us-row">
                  <span>{en ? "Actions done by Spark" : "Actions réalisées par Spark"}</span>
                  <span>
                    {en ? "about" : "environ"} {approx(usage.left / ACTION_COST.mid, en)}
                  </span>
                </div>
              )}
              <p className="us-note">
                {en
                  ? "Estimate based on average usage: a long message, or one with files, uses more."
                  : "Estimation à partir de la consommation moyenne : un long message, ou avec des fichiers, consomme plus."}
              </p>
            </div>

            <div className="us-block">
              <div className="us-k">{en ? "Average usage" : "Consommation moyenne"}</div>
              {modes.map((m) => (
                <div className="us-row" key={m.id}>
                  <span>
                    {en ? `Message, ${MODE_COST[m.id].en} mode` : `Message, mode ${MODE_COST[m.id].fr}`} <em>· {model(m.id)}</em>
                  </span>
                  <span>{en ? MODE_COST[m.id].avgEn : MODE_COST[m.id].avg}</span>
                </div>
              ))}
              {level >= WEB_COST.minTier && (
                <div className="us-row">
                  <span>{en ? "Web search" : "Recherche sur le web"}</span>
                  <span>{en ? WEB_COST.avgEn : WEB_COST.avg}</span>
                </div>
              )}
              {level >= ACTION_COST.minTier && (
                <div className="us-row">
                  <span>{en ? "Action done by Spark" : "Action réalisée par Spark"}</span>
                  <span>{en ? ACTION_COST.avgEn : ACTION_COST.avg}</span>
                </div>
              )}
              <p className="us-note">
                {en
                  ? "The map, analysis, business plan and news are included and use no tokens."
                  : "La carte, l'analyse, le business plan et les actualités sont inclus et ne consomment pas de tokens."}
              </p>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

/**
 * variant "pill" : petit compteur à côté du bouton du menu (toujours visible).
 * variant "card" : bloc complet dans le menu.
 * variant "inline" : texte court, par exemple sous un bouton qui consomme.
 */
export function TokenMeter({ variant = "card" }: { variant?: "pill" | "bare" | "card" | "inline" | "tile" }) {
  const en = useSiteLang() === "en";
  const lng = en ? "en" : "fr";
  const { usage, drop } = useUsage();
  const [open, setOpen] = useState(false);
  const shown = useAnimated(usage?.left ?? null);
  if (!usage) return null;
  const ratio = usage.limit > 0 ? usage.left / usage.limit : 0;
  const label = usage.trial ? (en ? "tokens left" : "tokens restants") : en ? "tokens left" : "tokens restants";

  if (variant === "inline") {
    return (
      <span style={{ fontSize: 12, color: ratio <= 0.2 ? colorFor(ratio) : "var(--muted)" }}>
        {formatShort(shown ?? usage.left, lng)} {label}
      </span>
    );
  }

  const dropChip =
    drop > 0 ? (
      <span
        style={{ position: "absolute", right: 6, top: -14, fontSize: 11, fontWeight: 700, color: "var(--muted)", animation: "tokdrop 2.2s ease forwards", pointerEvents: "none" }}
      >
        −{formatShort(drop, lng)}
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
          <b style={{ display: "block", fontSize: 26, letterSpacing: "-.02em", fontVariantNumeric: "tabular-nums" }}>{formatShort(shown ?? usage.left, lng)}</b>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {en ? "of" : "sur"} {formatShort(usage.limit, lng)}
          </span>
          <div style={{ height: 5, borderRadius: 99, background: "rgba(127,127,127,.18)", marginTop: 8, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${Math.max(2, ratio * 100)}%`, background: colorFor(ratio), borderRadius: 99, transition: "width .6s ease" }} />
          </div>
          {dropChip}
        </button>
      ) : variant === "pill" || variant === "bare" ? (
        <button
          onClick={() => setOpen(true)}
          aria-label={`${formatShort(usage.left, lng)} ${label}`}
          className={variant === "bare" ? "tm-bare" : undefined}
          style={
            variant === "bare"
              ? { position: "relative", height: 34, padding: "0 12px 0 8px", borderRadius: 999, background: "transparent", border: "none", color: "var(--text)", display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums", fontFamily: "inherit" }
              : { position: "relative", height: 38, padding: "0 12px 0 9px", borderRadius: 10, background: "var(--panel)", border: "1px solid var(--border)", color: "var(--text)", display: "flex", alignItems: "center", gap: 7, cursor: "pointer", backdropFilter: "blur(6px)", fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums" }
          }
        >
          <Ring ratio={ratio} />
          {formatShort(shown ?? usage.left, lng)}
          {dropChip}
        </button>
      ) : (
        <button
          onClick={() => setOpen(true)}
          style={{ position: "relative", width: "100%", textAlign: "left", marginTop: 14, padding: "11px 12px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--surface-subtle)", color: "var(--text)", cursor: "pointer" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 12, color: "var(--muted)" }}>
            <span>{usage.trial ? (en ? "Free trial" : "Essai gratuit") : "Tokens"}</span>
            <span>{usage.trial ? `${formatShort(usage.left, lng)} / ${formatShort(usage.limit, lng)}` : `${Math.round(ratio * 100)} %`}</span>
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>
            {formatShort(shown ?? usage.left, lng)} <span style={{ fontWeight: 400, fontSize: 12.5, color: "var(--muted)" }}>{label}</span>
          </div>
          <div style={{ height: 5, borderRadius: 99, background: "rgba(127,127,127,.18)", marginTop: 8, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${Math.max(2, ratio * 100)}%`, background: colorFor(ratio), borderRadius: 99, transition: "width .6s ease" }} />
          </div>
          <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 6 }}>{resetText(usage, en)}</div>
          {dropChip}
        </button>
      )}
      {open && <UsageSheet usage={usage} en={en} onClose={() => setOpen(false)} />}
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
