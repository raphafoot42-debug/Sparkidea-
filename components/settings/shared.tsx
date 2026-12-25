"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { Device } from "@/lib/devices";
import type { TierLevel } from "@/lib/plan-rights";
import type { PackPurchase } from "@/lib/token-packs";
import { avatarVars, nameLook } from "@/lib/profile-options";

// ---------------------------------------------------------------------------
// Paramètres (26/12, d'après la démo validée par Raphaël) : ce que les
// rubriques partagent — les données venues du serveur, la traduction FR/EN,
// les petits éléments (icônes, interrupteurs, choix) et le style de la page.
// ---------------------------------------------------------------------------

export type SectionId = "general" | "account" | "plan" | "usage" | "projects" | "devices" | "help";
export const SECTION_IDS: SectionId[] = ["general", "account", "plan", "usage", "projects", "devices", "help"];

export type Lang = "fr" | "en";
export type T = (fr: string, en: string) => string;
export const makeT = (lang: Lang): T => (fr, en) => (lang === "en" ? en : fr);

export type ProjectRow = {
  id: string;
  title: string;
  hidden: boolean; // protégé par un code PIN pas encore tapé sur cet appareil
  owner: string | null;
  month: number;
  total: number;
  createdAt: string;
};

export type CurrentProject = {
  id: string;
  title: string;
  owner: string | null;
  locked: boolean;
  opened: boolean;
  recoveryEmail: string | null;
  startSetup: boolean;
  createdAt: string;
  month: number;
  total: number;
};

export type SettingsData = {
  lang: Lang;
  prefLang: string; // langue enregistrée (fr, en ; ja et ru pour les anciens comptes)
  theme: "dark" | "light";
  email: string;
  firstName: string | null;
  memberSince: string;
  status: string;
  trial: boolean;
  trialEndsAt: string | null;
  blocked: boolean;
  upgrade: boolean;
  level: TierLevel;
  planName: string | null;
  custom: boolean;
  price: { amount: number; per: "month" | "year" } | null;
  monthlyTokens: number;
  maxProjects: number;
  yearlySavings: number | null;
  billing: { yearly: boolean; periodStartMs: number; periodEndMs: number; cancelScheduled: boolean } | null;
  hasSubscription: boolean;
  usage: { used: number; base: number; extra: number; resetsAt: string; monthEnd: string };
  packs: { list: PackPurchase[]; spentCents: number; ready: boolean };
  bought: { tokens: number } | null;
  cardResult: "ok" | "error" | null;
  profile: { avatarColor: string | null; nameColor: string | null; work: string | null; about: string | null };
  projects: ProjectRow[];
  currentProject: CurrentProject | null;
  devices: Device[] | null;
  initialSection: SectionId | null;
  backHref: string;
  ideaId: string | null;
};

// --- Échap : ferme d'abord ce qui est ouvert (fenêtre, modification) ---------
// Chaque rubrique déclare ce qu'elle a d'ouvert ; la page ne se quitte avec
// Échap que quand plus rien n'est ouvert.
const escStack: (() => void)[] = [];
export function useEscape(active: boolean, onEscape: () => void) {
  const ref = useRef(onEscape);
  ref.current = onEscape;
  useEffect(() => {
    if (!active) return;
    const fn = () => ref.current();
    escStack.push(fn);
    return () => {
      const i = escStack.lastIndexOf(fn);
      if (i >= 0) escStack.splice(i, 1);
    };
  }, [active]);
}
export function closeTopmost(): boolean {
  const fn = escStack[escStack.length - 1];
  if (!fn) return false;
  fn();
  return true;
}

// --- Formats ---------------------------------------------------------------
export const locOf = (lang: Lang) => (lang === "en" ? "en-GB" : "fr-FR");
export const num = (n: number, lang: Lang) => Math.round(n).toLocaleString(locOf(lang));
export function eur(x: number, lang: Lang): string {
  const digits = Number.isInteger(x) ? 0 : 2;
  const s = x.toLocaleString(locOf(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return lang === "en" ? `€${s}` : `${s}\u00a0€`;
}
export const pct = (n: number, lang: Lang) => (lang === "en" ? `${n}%` : `${n}\u00a0%`);
/** Date en toutes lettres. utc : pour les dates de fin et de début de mois du compteur. */
export function dateText(iso: string | number, lang: Lang, opts: { year?: boolean; utc?: boolean } = {}): string {
  const s = new Date(iso).toLocaleDateString(locOf(lang), {
    day: "numeric",
    month: "long",
    ...(opts.year ? { year: "numeric" } : {}),
    timeZone: opts.utc ? "UTC" : "Europe/Paris",
  });
  // En français : « le 1er janvier », pas « le 1 janvier ».
  return lang === "fr" ? s.replace(/^1 /, "1er ") : s;
}
export const maskEmailClient = (e: string) => {
  const [n, d] = e.split("@");
  return d ? `${n.slice(0, 1)}•••@${d}` : "•••";
};

// --- Le rond et le prénom (mêmes couleurs que le menu du compte) -------------
export function Avatar({ name, color, size }: { name: string; color: string | null; size: number }) {
  return (
    <span
      className="st-av pf-av"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42), ...(avatarVars(color) as CSSProperties) }}
    >
      {(name.trim().charAt(0) || "S").toUpperCase()}
    </span>
  );
}

export function NameText({ name, nameColor, avatarColor }: { name: string; nameColor: string | null; avatarColor: string | null }) {
  const look = nameLook(nameColor, avatarColor);
  return (
    <span className={look.className || undefined} style={look.vars as CSSProperties}>
      {name}
    </span>
  );
}

// --- Icônes (traits fins, noir et blanc) -------------------------------------
const P: Record<string, string> = {
  back: "M15 18l-6-6 6-6",
  chevR: "m9.5 6 6 6-6 6",
  x: "M6 6l12 12M18 6 6 18",
  check: "M5 12.5l4.5 4.5L19 7",
  sliders: "M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0",
  card: "M3.5 6.5h17v11h-17zM3.5 10h17M7 14.5h4",
  gauge: "M4.5 17a8 8 0 1 1 15 0M12 13l3.5-4M12 13h.01",
  folder: "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
  devices: "M3.5 5.5h12v8.5h-12zM2 17.5h15M18 9h3.5v9.5H18z",
  help: "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM9.7 9.6a2.4 2.4 0 1 1 3.3 2.2c-.6.3-1 .8-1 1.5v.4M12 16.8h.01",
  open: "M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10",
  pause: "M9 6.5v11M15 6.5v11",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13z",
  shield: "M12 3.5l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9v-5z",
  mail: "M3.5 6.5h17v11h-17zM3.5 7l8.5 6 8.5-6",
  key: "M14.5 9.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM13.5 12.5 20 19M17.5 16.5l2-2",
  plus: "M12 5v14M5 12h14",
};
export type IconName = keyof typeof P;

export function Icon({ name, size = 16, stroke = 1.8 }: { name: string; size?: number; stroke?: number }) {
  return (
    <svg className="st-ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={P[name] ?? ""} />
    </svg>
  );
}

// --- Petits éléments ---------------------------------------------------------
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" className={`st-tg${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Seg<V extends string>({ value, options, onChange, label }: { value: V; options: [V, string][]; onChange: (v: V) => void; label: string }) {
  return (
    <div className="st-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => value !== v && onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function GroupTitle({ children }: { children: ReactNode }) {
  return <div className="st-gt">{children}</div>;
}

/** Ligne cliquable d'une carte (lien ou action), avec la flèche à droite. */
export function RowButton({
  label,
  sub,
  value,
  onClick,
  href,
  external,
  danger,
  icon,
}: {
  label: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
  href?: string;
  external?: boolean;
  danger?: boolean;
  icon?: string;
}) {
  const inner = (
    <>
      {icon && (
        <span className="st-pic">
          <Icon name={icon} />
        </span>
      )}
      <span className="st-lb">
        {label}
        {sub && <small>{sub}</small>}
      </span>
      {value !== undefined && value !== null && <span className="st-vl">{value}</span>}
      {!danger && (
        <span className="st-chev">
          <Icon name={external ? "open" : "chevR"} size={external ? 15 : 16} />
        </span>
      )}
    </>
  );
  const cls = `st-li st-click${danger ? " danger" : ""}`;
  if (href) {
    return (
      <a className={cls} href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" className={cls} onClick={onClick}>
      {inner}
    </button>
  );
}

export function CodeField({ sentTo, value, onChange, t }: { sentTo: string; value: string; onChange: (v: string) => void; t: T }) {
  return (
    <>
      <p className="st-note">
        {t("Code envoyé à", "Code sent to")} <strong>{sentTo}</strong>.
      </p>
      <input
        className="field-input st-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="000000"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ""))}
      />
    </>
  );
}

/** Appel JSON simple : renvoie le statut et la réponse (jamais d'exception). */
export async function postJson(url: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  } catch {
    return { status: 0, data: {} };
  }
}
export const errorOf = (data: Record<string, unknown>, fallback: string) => (typeof data.error === "string" ? data.error : fallback);

// --- Le style de la page (classes « st- » : aucun conflit avec le site) -------
export const ST_CSS = `
[data-theme="dark"] .st{--st-side:#07090d;--st-shadow:0 24px 70px rgba(0,0,0,.55)}
[data-theme="light"] .st{--st-side:#eef0f3;--st-shadow:0 24px 70px rgba(15,23,42,.18)}
.st{position:fixed;inset:0;z-index:5;display:flex;background:var(--bg);color:var(--text);font-size:14px}
:where(.st) :where(.st-pi,.st-li,.st-bk,.st-ph-back,.st-acct,.st-acc-h,.st-x,.st-chk,.st-pk,.st-swc,.st-swn,.st-tg,.st-seg button,.st-sm,.st-linkbtn){appearance:none;-webkit-appearance:none;background:none;border:none;font:inherit;color:inherit;cursor:pointer;text-align:left;text-decoration:none}
.st-ic{flex:none;display:inline-flex}
.st-w{width:100%}
.st-nav{width:224px;flex:none;border-right:1px solid var(--border);padding:22px 10px 12px;display:flex;flex-direction:column;gap:2px;background:var(--st-side);overflow-y:auto}
.st-nav-h{display:flex;align-items:center;gap:4px;padding:0 4px 16px}
.st-nav-h h1{font-size:19px;font-weight:650}
.st-bk{width:32px;height:32px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;color:var(--muted);flex:none}
.st-bk:hover{background:rgba(var(--tint-rgb),.07);color:var(--text)}
.st-pi{display:flex;align-items:center;gap:11px;min-height:38px;padding:0 10px;border-radius:10px;font-size:14px;color:var(--text-soft);width:100%}
.st-pi:hover{background:rgba(var(--tint-rgb),.06);color:var(--text)}
.st-pi.on{background:rgba(var(--tint-rgb),.09);color:var(--text);font-weight:550}
.st-pi-ic{display:inline-flex;color:var(--muted)}
.st-pi.on .st-pi-ic,.st-pi:hover .st-pi-ic{color:var(--text)}
.st-pi-v,.st-pi-chev,.st-ph-only{display:none}
.st-grow{flex:1;min-height:16px}
.st-nav-list{display:grid;gap:2px}
.st-main{flex:1;overflow-y:auto;min-width:0}
.st-in{max-width:660px;margin:0 auto;padding:32px 30px 90px}
.st-in>h2{font-size:21px;font-weight:650;margin-bottom:18px}
.st-gt{font-size:12.5px;font-weight:600;color:var(--muted);margin:26px 0 8px 4px}
.st-in>h2+.st-gt,.st-ban+.st-gt,.st-first{margin-top:0}
.st-cd{border:1px solid var(--border);border-radius:14px;background:var(--panel);overflow:hidden}
.st-cd+.st-cd{margin-top:14px}
.st-pad{padding:16px}
.st-li{display:flex;align-items:center;gap:14px;padding:13px 16px;border-top:1px solid var(--border);min-height:54px;width:100%}
.st-cd>:first-child{border-top:none}
.st-lb{flex:1;min-width:0;font-size:14px;line-height:1.35}
.st-lb small{display:block;font-size:12.5px;color:var(--muted);margin-top:3px;line-height:1.45}
.st-lb small.me{color:var(--success-text)}
.st-vl{font-size:13.5px;color:var(--muted);text-align:right;overflow-wrap:anywhere;max-width:55%}
.st-ro .st-vl{max-width:40%}
.st-click:hover{background:rgba(var(--tint-rgb),.04)}
.st-chev{color:var(--muted);display:inline-flex}
.st-li.danger .st-lb{color:var(--danger-text)}
.st-li.top{align-items:flex-start}
.st-pic{width:30px;height:30px;border-radius:8px;background:rgba(var(--tint-rgb),.07);display:inline-flex;align-items:center;justify-content:center;flex:none}
.st-sm{font-size:12.5px;padding:6px 13px;border-radius:999px;border:1px solid rgba(var(--tint-rgb),.14)!important;background:rgba(var(--tint-rgb),.05)!important;color:var(--text);white-space:nowrap;flex:none;text-align:center}
.st-sm:hover{background:rgba(var(--tint-rgb),.1)!important}
.st-sm:disabled{opacity:.5;cursor:default}
.st-seg{display:inline-flex;padding:3px;border-radius:10px;background:rgba(var(--tint-rgb),.07);gap:2px;flex:none}
.st-seg button{padding:6px 13px;border-radius:8px;font-size:13px;color:var(--muted)}
.st-seg button.on{background:var(--panel);color:var(--text);box-shadow:0 1px 3px rgba(0,0,0,.2)}
.st-sel{appearance:none;-webkit-appearance:none;background:rgba(var(--tint-rgb),.05);border:1px solid var(--border);border-radius:10px;padding:9px 30px 9px 12px;font-size:13.5px;color:var(--text);max-width:100%;font-family:inherit;background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);background-position:calc(100% - 15px) 52%,calc(100% - 10px) 52%;background-size:5px 5px;background-repeat:no-repeat}
.st-sel option{color:#000}
.st-sel.st-w{width:100%}
.st-tg{width:44px;height:26px;border-radius:999px;background:rgba(var(--tint-rgb),.18)!important;position:relative;flex:none;transition:background .2s}
.st-tg::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}
.st-tg.on{background:var(--line)!important}
.st-tg.on::after{transform:translateX(18px)}
.st-ed{padding:4px 16px 16px;display:grid;gap:10px}
.st-lbl{font-size:12px;color:var(--muted);margin-bottom:-4px}
.st-r2{display:flex;gap:8px;justify-content:flex-end;margin-top:2px;flex-wrap:wrap}
.st-msg{font-size:12.5px;line-height:1.5}
.st-msg.ok{color:var(--success-text)}
.st-msg.err{color:var(--danger-text)}
.st-li-msg{padding:0 16px 13px;font-size:12.5px;color:var(--success-text);line-height:1.5}
.st-note{font-size:12.5px;color:var(--muted);line-height:1.55}
.st-note strong{color:var(--text);font-weight:600}
.st-after{margin:10px 4px 0}
.st-help{font-size:12.5px;color:var(--muted);line-height:1.55;margin-top:7px}
.st-lbl2{display:block;font-size:13.5px;font-weight:550;margin-bottom:8px}
.st-sub{border-top:1px solid var(--border);margin:16px -16px 0;padding:16px 16px 0}
.st-pt{font-size:12.5px;color:var(--text-soft)}
.st-pl2{list-style:none;margin:0;padding:0}
.st-pl2 li{display:flex;gap:9px;align-items:flex-start;font-size:12.5px;color:var(--muted);line-height:1.45;margin-bottom:5px}
.st-pl2 .st-ic{margin-top:2px}
.st-ban{border:1px solid var(--border);border-radius:14px;padding:16px 18px;background:var(--panel);margin-bottom:16px}
.st-ban.warn{border-color:rgba(var(--warning-rgb),.45)}
.st-ban.danger{border-color:rgba(var(--danger-rgb),.4);background:rgba(var(--danger-rgb),.08)}
.st-ban.brand{border-color:rgba(var(--line-rgb),.4);background:linear-gradient(135deg,rgba(var(--line-rgb),.1),rgba(var(--line2-rgb),.08)),var(--panel)}
.st-ban h3{font-size:15px;font-weight:650;margin-bottom:6px}
.st-ban p{font-size:13px;color:var(--text-soft);line-height:1.6;margin-bottom:12px}
.st-acct{display:flex;align-items:center;gap:14px;padding:16px;width:100%;margin-bottom:14px}
.st-av{border-radius:50%;display:inline-flex;align-items:center;justify-content:center;flex:none;font-weight:650;color:var(--text);background:linear-gradient(135deg,rgba(var(--line-rgb),.24),rgba(var(--line2-rgb),.24));border:1px solid rgba(var(--line-rgb),.38)}
.st-ac-b{flex:1;min-width:0}
.st-ac-n{font-size:15px;font-weight:600}
.st-ac-e{font-size:12.5px;color:var(--muted);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-pill{font-size:12px;color:var(--muted);border:1px solid var(--border);border-radius:999px;padding:3px 10px;white-space:nowrap}
.st-pf{display:flex;gap:16px;align-items:flex-start}
.st-pf-b{flex:1;min-width:0}
.st-sws{display:flex;gap:9px;flex-wrap:wrap}
.st-swc{width:30px;height:30px;border-radius:50%;flex:none}
.st-swc.on{box-shadow:0 0 0 2px var(--panel),0 0 0 4px var(--text)}
.st-swn{height:30px;padding:0 11px;border-radius:999px;border:1px solid var(--border)!important;font-weight:650;font-size:13px;flex:none;display:inline-flex;align-items:center}
.st-swn.on{border-color:var(--text)!important;box-shadow:0 0 0 1px var(--text)}
.st-prev{display:grid;gap:10px}
.st-prev-foot{display:flex;align-items:center;gap:10px;border:1px solid var(--border);border-radius:14px;padding:9px 11px;background:var(--st-side)}
.st-prev-foot b{display:block;font-size:14px;font-weight:600}
.st-prev-foot small{display:block;font-size:12px;color:var(--muted)}
.st-greet{font-size:17px;font-weight:600;padding:4px 2px}
.st-greet.big{font-size:20px}
.st-cnt{font-size:11.5px;color:var(--muted);text-align:right;margin-top:5px}
.st-rules{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;margin:-2px 0 2px}
.st-rules span{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)}
.st-rules span.ok{color:var(--success-text)}
.st-rules i{width:14px;height:14px;border-radius:50%;border:1.5px solid currentColor;flex:none;display:inline-flex;align-items:center;justify-content:center;font-style:normal}
.st-rules span.ok i{background:currentColor}
.st-rules span.ok i::after{content:"";width:6px;height:3px;border-left:1.6px solid var(--panel);border-bottom:1.6px solid var(--panel);transform:rotate(-45deg) translate(1px,-1px)}
.st-steps{display:flex;gap:6px;font-size:11.5px;color:var(--muted);flex-wrap:wrap}
.st-steps b{font-weight:600;color:var(--text)}
.st-code{text-align:center;font-size:18px!important;letter-spacing:6px}
.st textarea.field-input{resize:vertical;min-height:92px;line-height:1.5}
.st-ubar{height:8px;border-radius:999px;background:rgba(var(--tint-rgb),.1);overflow:hidden}
.st-ubar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,var(--line),var(--line2))}
.st-ubar.amber i{background:#f59e0b}
.st-ubar.red i{background:#ef4444}
.st-ub-h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:10px}
.st-ub-h b{font-size:22px;font-weight:700}
.st-ub-s{font-size:12.5px;color:var(--muted);margin-top:9px;line-height:1.5}
.st-stg{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid var(--border)}
.st-stg div{padding:12px 16px;border-right:1px solid var(--border);border-bottom:1px solid var(--border)}
.st-stg div:nth-child(2n){border-right:none}
.st-stg div:nth-last-child(-n+2){border-bottom:none}
.st-stg small{display:block;font-size:11.5px;color:var(--muted)}
.st-stg b{display:block;font-size:15px;font-weight:600;margin-top:3px}
.st-xbal{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:12px 14px;border-radius:12px;border:1px solid rgba(var(--line2-rgb),.45);background:rgba(var(--line2-rgb),.07)}
.st-xbal b{font-size:16px;color:var(--line2)}
.st-pks{display:grid;gap:8px}
.st-pk{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--border)!important;border-radius:12px;width:100%;background:rgba(var(--tint-rgb),.02)!important}
.st-pk:hover{border-color:rgba(var(--tint-rgb),.25)!important}
.st-pk.on{border-color:var(--line)!important;box-shadow:0 0 0 3px rgba(var(--line-rgb),.14)}
.st-pk:disabled{opacity:.42;cursor:default}
.st-pk-b{flex:1;min-width:0}
.st-pk-n{display:block;font-size:14px;font-weight:600}
.st-pk-d{display:block;font-size:12px;color:var(--muted);margin-top:2px;line-height:1.45}
.st-pk-p{font-size:15px;font-weight:650;white-space:nowrap}
.st-bonus{font-size:10.5px;font-weight:650;color:var(--success-text);border:1px solid currentColor;border-radius:999px;padding:0 6px;margin-left:6px;vertical-align:1px}
.st-rad{width:18px;height:18px;border-radius:50%;border:2px solid rgba(var(--tint-rgb),.3);flex:none}
.st-pk.on .st-rad{border:5px solid var(--line)}
.st-chk{display:flex;gap:10px;align-items:flex-start;font-size:12.5px;line-height:1.5;color:var(--text-soft)}
.st-box{width:18px;height:18px;border-radius:5px;border:2px solid rgba(var(--tint-rgb),.3);flex:none;margin-top:1px;display:inline-flex;align-items:center;justify-content:center;color:var(--on-accent)}
.st-box.on{background:var(--line);border-color:var(--line)}
.st-ln{color:var(--line);text-decoration:underline}
.st-ov{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:60;display:flex;align-items:center;justify-content:center;padding:16px}
.st-sh{width:min(520px,100%);max-height:100%;overflow-y:auto;background:var(--panel);border:1px solid var(--border);border-radius:18px;padding:20px;box-shadow:var(--st-shadow);display:grid;gap:14px}
.st-sh h3{font-size:17px;font-weight:650}
.st-sh-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
.st-x{width:30px;height:30px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:var(--muted);background:rgba(var(--tint-rgb),.06)!important;flex:none}
.st-okc{width:44px;height:44px;border-radius:50%;background:rgba(74,222,128,.14);color:var(--success-text);display:flex;align-items:center;justify-content:center}
.st-acc-h{display:flex;align-items:center;gap:12px;padding:13px 16px;width:100%;font-size:14px;border-top:1px solid var(--border)!important}
.st-cd>.st-acc:first-child .st-acc-h{border-top:none!important}
.st-acc-h span{flex:1}
.st-acc-h .st-ic{color:var(--muted);transition:transform .2s}
.st-acc.open .st-acc-h .st-ic{transform:rotate(90deg)}
.st-acc-b{padding:0 16px 14px;font-size:13px;color:var(--text-soft);line-height:1.6}
.st-kr{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 16px;border-top:1px solid var(--border);font-size:13.5px}
.st-cd>.st-kr:first-child{border-top:none}
.st-ks{display:inline-flex;gap:4px;flex:none}
.st-kb{display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 7px;border-radius:7px;border:1px solid var(--border);border-bottom-width:2px;background:rgba(var(--tint-rgb),.05);font-size:12px;font-weight:600;white-space:nowrap}
.st-trust{display:flex;gap:12px;padding:13px 16px;border-top:1px solid var(--border)}
.st-cd>.st-trust:first-child{border-top:none}
.st-trust b{display:block;font-size:13.5px;font-weight:600}
.st-trust p{font-size:12.5px;color:var(--muted);line-height:1.5;margin-top:2px}
.st-links{display:flex;flex-wrap:wrap;gap:8px;padding:13px 16px;border-top:1px solid var(--border)}
.st-prow{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--border);font-size:13px}
.st-prow span:last-child{color:var(--muted);font-size:12.5px;text-align:right}
.st-badge{font-size:11px;color:var(--muted);border:1px solid var(--border);border-radius:999px;padding:1px 8px;margin-left:6px;white-space:nowrap}
.st-ph-back{display:inline-flex;align-items:center;gap:2px;color:var(--line);font-size:15px;margin:0 0 6px -4px}
.st-ph-title{font-size:30px;font-weight:700;margin:2px 2px 16px}
@media (max-width:760px){
  .st{display:block}
  .st-nav{width:auto;height:100%;border-right:none;background:var(--bg);padding:16px 16px 40px;gap:0;display:block}
  .st.open .st-nav{display:none}
  .st-main{height:100%;display:none}
  .st.open .st-main{display:block}
  .st-pc-only{display:none!important}
  .st-ph-only{display:block}
  .st-in{padding:16px 16px 60px}
  .st-in>h2{font-size:26px;font-weight:700;margin:2px 2px 16px}
  .st-nav-list{gap:0;border:1px solid var(--border);border-radius:14px;background:var(--panel);overflow:hidden}
  .st-pi{min-height:52px;padding:0 16px;border-radius:0;border-top:1px solid var(--border)!important;font-size:15px;color:var(--text);gap:12px}
  .st-nav-list>.st-pi:first-child{border-top:none!important}
  .st-pi.on{background:none;font-weight:400}
  .st-pi:hover{background:rgba(var(--tint-rgb),.04)}
  .st-pi-ic{width:30px;height:30px;border-radius:8px;background:rgba(var(--tint-rgb),.07);align-items:center;justify-content:center;color:var(--text)}
  .st-pi-l{flex:1;text-align:left}
  .st-pi-v{display:inline;font-size:13.5px;color:var(--muted);max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .st-pi-chev{display:inline-flex;color:var(--muted)}
  .st-li.st-st{flex-direction:column;align-items:flex-start;gap:10px}
  .st-pf{flex-direction:column;align-items:stretch}
  .st-rules{grid-template-columns:1fr}
  .st-ov{align-items:flex-end;padding:0}
  .st-sh{border-radius:22px 22px 0 0;padding:20px 18px 30px;max-height:92%}
}
`;
