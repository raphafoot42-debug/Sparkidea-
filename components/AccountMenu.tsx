"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useSiteLang } from "./LangProvider";
import { ACTION_COST, MODE_COST, Ring, UsageSheet, colorFor, formatShort, useTokenUsage } from "./TokenMeter";
import { SPARK_CHAT_MODES } from "@/lib/plan-rights";
import { formatEuro } from "@/lib/plan-limits";
import { PROFILE_CSS, avatarVars, nameLook } from "@/lib/profile-options";

// ---------------------------------------------------------------------------
// TON COMPTE, EN BAS DU MENU (25/12, demandé par Raphaël : « comme Claude »).
// Deux boutons séparés :
// - à gauche, le rond avec l'initiale, le prénom et le forfait : il ouvre
//   toutes les infos rapides du compte ;
// - à droite, l'anneau des tokens : il ouvre la ligne des tokens, puis
//   « Voir plus » ouvre la fiche complète (UsageSheet).
// Tout se ferme en touchant à côté ou avec Échap. Lectures en base
// uniquement (/api/account et /api/usage) : rien ne coûte.
// ---------------------------------------------------------------------------

type Account = {
  firstName: string | null;
  email: string;
  createdAt: string;
  status: string;
  trial: boolean;
  trialEndsAt: string | null;
  plan: string | null;
  level: number;
  price: { amount: number; per: "month" | "year" } | null;
  projects: { count: number; max: number };
  // Couleurs choisies dans Paramètres (26/12). null = comme avant.
  avatarColor?: string | null;
  nameColor?: string | null;
};

const CSS = `
.af{display:flex;align-items:center;gap:4px}
.af-acct{flex:1;min-width:0;display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:13px;border:none;background:none;color:var(--text);cursor:pointer;text-align:left;font-family:inherit;transition:background .2s}
.af-ring{flex:none;width:44px;height:44px;border-radius:13px;border:none;background:none;color:var(--text);display:flex;align-items:center;justify-content:center;cursor:pointer;transition:background .2s}
.af-acct:hover,.af-ring:hover,.af-acct.on,.af-ring.on{background:rgba(var(--tint-rgb),.07)}
.af-av{flex:none;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:650;font-size:14.5px;color:var(--text);background:linear-gradient(135deg,rgba(var(--line-rgb),.24),rgba(var(--line2-rgb),.24));border:1px solid rgba(var(--line-rgb),.38)}
.af-who{min-width:0;display:grid}
.af-who b{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.af-who small{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.af-veil{position:fixed;inset:0;z-index:94}
.af-pop{position:fixed;z-index:96;overflow-y:auto;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.45);padding:14px;animation:af-rise .18s ease;text-align:left;font-size:13.5px}
[data-theme="light"] .af-pop{box-shadow:0 24px 70px rgba(15,23,42,.18)}
@keyframes af-rise{from{opacity:0;transform:translateY(6px)}}
.af-ph{display:flex;align-items:center;gap:12px;padding:2px 2px 12px}
.af-ph .af-av{width:44px;height:44px;font-size:18px}
.af-ph b{display:block;font-size:16px;font-weight:650}
.af-ph small{display:block;font-size:12.5px;color:var(--muted);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.af-pill{margin-left:auto;flex:none;font-size:11.5px;font-weight:650;padding:3px 9px;border-radius:999px;border:1px solid rgba(var(--line-rgb),.38);background:rgba(var(--line-rgb),.08)}
.af-rows{border-top:1px solid var(--border)}
.af-r{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px 2px;border-bottom:1px solid var(--border)}
.af-r span:first-child{color:var(--muted)}
.af-r span:last-child{text-align:right;font-variant-numeric:tabular-nums}
.af-sub{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:14px 2px 4px}
.af-note{font-size:12.5px;color:var(--muted);line-height:1.5;margin:8px 2px 0}
.af-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--success);margin-right:6px;vertical-align:1px}
.af-acts{border-top:1px solid var(--border);margin-top:12px;padding-top:6px;display:grid}
.af-mi{display:flex;justify-content:space-between;align-items:center;width:100%;padding:10px 6px;border-radius:10px;font-size:14px;border:none;background:none;color:var(--text);cursor:pointer;font-family:inherit;text-align:left;text-decoration:none}
.af-mi:hover{background:rgba(var(--tint-rgb),.06)}
.af-mi span{color:var(--muted)}
.af-mi.quiet{color:var(--muted)}
.af-cta{display:block;text-align:center;margin-top:12px;width:100%}
.af-k{display:flex;justify-content:space-between;align-items:baseline;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.af-k b{font-size:13px;letter-spacing:0;color:var(--text);font-variant-numeric:tabular-nums}
.af-big{font-size:30px;font-weight:700;letter-spacing:-.02em;margin-top:6px;font-variant-numeric:tabular-nums}
.af-big small{font-size:13px;font-weight:400;color:var(--muted);letter-spacing:0;margin-left:6px}
.af-gauge{height:8px;border-radius:99px;background:rgba(127,127,127,.18);overflow:hidden;margin-top:12px}
.af-gauge i{display:block;height:100%;border-radius:99px;transition:width .6s ease}
.af-trow{display:flex;justify-content:space-between;gap:10px;font-size:12.5px;color:var(--muted);margin-top:8px;font-variant-numeric:tabular-nums}
.af-more{display:block;width:100%;text-align:center;margin-top:14px}
`;

function Chevron() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m9.5 6 6 6-6 6" />
    </svg>
  );
}

export function AccountFooter({
  settingsHref,
  onOpenChange,
  onRingClick,
}: {
  settingsHref: string;
  onOpenChange?: (open: boolean) => void;
  onRingClick?: () => void; // Paramètres : le rond ouvre la rubrique Utilisation
}) {
  const en = useSiteLang() === "en";
  const lang = en ? "en" : "fr";
  const { usage } = useTokenUsage();
  const [info, setInfo] = useState<Account | null>(null);
  const [pop, setPop] = useState<null | "acct" | "tok">(null);
  const [sheet, setSheet] = useState(false);
  const [pos, setPos] = useState<{ left: number; bottom: number; width: number; maxHeight: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = () =>
      fetch("/api/account", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: Account | null) => {
          if (d && typeof d.email === "string") setInfo(d);
        })
        .catch(() => {});
    load();
    // Les Paramètres préviennent quand le prénom ou les couleurs changent.
    window.addEventListener("spark:account", load);
    return () => window.removeEventListener("spark:account", load);
  }, []);

  useEffect(() => {
    onOpenChange?.(pop !== null);
  }, [pop, onOpenChange]);

  const close = useCallback(() => setPop(null), []);
  useEffect(() => {
    if (!pop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pop, close]);

  function toggle(kind: "acct" | "tok") {
    if (pop === kind) return setPop(null);
    const r = rootRef.current?.getBoundingClientRect();
    if (r) {
      const width = Math.min(320, window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const bottom = window.innerHeight - r.top + 8;
      setPos({ left, bottom, width, maxHeight: Math.max(240, r.top - 16) });
    }
    setPop(kind);
  }

  const name = info?.firstName?.trim() || info?.email.split("@")[0] || (en ? "My account" : "Mon compte");
  const initial = (name.charAt(0) || "S").toUpperCase();
  // Couleurs du rond et du prénom choisies dans Paramètres (26/12).
  const avStyle = avatarVars(info?.avatarColor) as CSSProperties;
  const nm = nameLook(info?.nameColor, info?.avatarColor);
  const nmStyle = nm.vars as CSSProperties;
  const trial = info?.trial ?? usage?.trial ?? false;
  const planLine = trial ? (en ? "Free trial" : "Essai gratuit") : info?.plan ? (en ? `${info.plan} plan` : `Forfait ${info.plan}`) : "";
  const ratio = usage && usage.limit > 0 ? usage.left / usage.limit : 0;
  const pct = `${Math.round(ratio * 100)}${en ? "%" : "\u00a0%"}`;
  const level = info?.level ?? usage?.level ?? 0;
  const models = SPARK_CHAT_MODES.filter((m) => level >= m.minTier);
  const dateLong = (iso: string) => new Date(iso).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const dateShort = (iso: string) => new Date(iso).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long" });
  const renew = usage?.resetsAt ? dateShort(usage.resetsAt) : "";

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    window.location.href = "/login";
  }

  const style = pos ? { left: pos.left, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxHeight } : { left: 8, bottom: 80, width: 312 };

  const acctPop = (
    <div className="af-pop" style={style} role="dialog" aria-label={name}>
      <div className="af-ph">
        <span className="af-av pf-av" style={avStyle}>{initial}</span>
        <div style={{ minWidth: 0 }}>
          <b className={nm.className || undefined} style={nmStyle}>{name}</b>
          {info && <small>{info.email}</small>}
        </div>
        {(info?.plan || trial) && <span className="af-pill">{trial ? (en ? "Trial" : "Essai") : info?.plan}</span>}
      </div>
      <div className="af-rows">
        <div className="af-r">
          <span>{en ? "Plan" : "Forfait"}</span>
          <span>
            {trial
              ? en
                ? "Free trial"
                : "Essai gratuit"
              : `${info?.plan ?? "—"}${info?.price ? ` · ${formatEuro(info.price.amount)} ${info.price.per === "year" ? (en ? "/ year" : "/ an") : en ? "/ month" : "/ mois"}` : ""}`}
          </span>
        </div>
        {trial && info?.trialEndsAt ? (
          <div className="af-r">
            <span>{en ? "Status" : "Statut"}</span>
            <span>{en ? `Ends on ${dateShort(info.trialEndsAt)}` : `Se termine le ${dateShort(info.trialEndsAt)}`}</span>
          </div>
        ) : info?.status === "ACTIVE" ? (
          <div className="af-r">
            <span>{en ? "Status" : "Statut"}</span>
            <span>
              <span className="af-dot" />
              {en ? "Active" : "Actif"}
            </span>
          </div>
        ) : info?.status === "CANCELED" ? (
          <div className="af-r">
            <span>{en ? "Status" : "Statut"}</span>
            <span>{en ? "Canceled" : "Résilié"}</span>
          </div>
        ) : null}
        {usage && (
          <div className="af-r">
            <span>{trial ? (en ? "Tokens left" : "Tokens restants") : en ? "Tokens left" : "Tokens restants"}</span>
            <span>{trial ? `${formatShort(usage.left, lang)} / ${formatShort(usage.limit, lang)}` : `${formatShort(usage.left, lang)} · ${pct}`}</span>
          </div>
        )}
        {info && (
          <div className="af-r">
            <span>{en ? "Projects" : "Projets"}</span>
            <span>
              {info.projects.count} / {info.projects.max}
            </span>
          </div>
        )}
        <div className="af-r">
          <span>{en ? "Spark models" : "Modèles de Spark"}</span>
          <span>{models.map((m) => m.name.replace("Claude ", "")).join(" · ")}</span>
        </div>
        {info && (
          <div className="af-r">
            <span>{en ? "Member since" : "Membre depuis"}</span>
            <span>{dateLong(info.createdAt)}</span>
          </div>
        )}
      </div>
      {trial ? (
        <p className="af-note">
          {en
            ? "During your trial, Spark answers with 8 tokens in all, whatever the model. The map, your actions, the analysis and your competition use none."
            : "Pendant ton essai, Spark répond avec 8 tokens en tout, quel que soit le modèle. La carte, tes actions, l'analyse et ta concurrence n'en utilisent aucun."}
        </p>
      ) : (
        <>
          <div className="af-sub">{en ? "Average usage" : "Consommation moyenne"}</div>
          <div className="af-rows">
            {models.map((m) => (
              <div className="af-r" key={m.id}>
                <span>{en ? `Message, ${MODE_COST[m.id].en} mode` : `Message, mode ${MODE_COST[m.id].fr}`}</span>
                <span>{en ? MODE_COST[m.id].avgEn : MODE_COST[m.id].avg}</span>
              </div>
            ))}
            {level >= ACTION_COST.minTier && (
              <div className="af-r">
                <span>{en ? "Action done by Spark" : "Action réalisée par Spark"}</span>
                <span>{en ? ACTION_COST.avgEn : ACTION_COST.avg}</span>
              </div>
            )}
          </div>
          <p className="af-note">
            {en
              ? "The map, analysis, business plan and news are included and use no tokens."
              : "La carte, l'analyse, le business plan et les actualités sont inclus et ne consomment pas de tokens."}
          </p>
        </>
      )}
      {trial && (
        <Link href="/dashboard/bilan" className="btn-primary af-cta" onClick={close}>
          {en ? "Choose my plan" : "Choisir mon forfait"}
        </Link>
      )}
      <div className="af-acts">
        {usage && (
          <button
            className="af-mi"
            onClick={() => {
              setPop(null);
              setSheet(true);
            }}
          >
            {en ? "Detailed usage" : "Utilisation détaillée"}
            <span>
              <Chevron />
            </span>
          </button>
        )}
        <Link href={settingsHref} prefetch={false} className="af-mi" onClick={close}>
          {en ? "Settings" : "Paramètres"}
          <span>
            <Chevron />
          </span>
        </Link>
        <Link href="/contact" prefetch={false} className="af-mi" onClick={close}>
          {en ? "Help and contact" : "Aide et contact"}
          <span>
            <Chevron />
          </span>
        </Link>
        <button className="af-mi quiet" onClick={() => void logout()}>
          {en ? "Log out" : "Se déconnecter"}
        </button>
      </div>
    </div>
  );

  const tokPop = usage ? (
    <div className="af-pop" style={style} role="dialog" aria-label="Tokens">
      <div className="af-k">
        {trial ? (en ? "Trial tokens" : "Tokens de l'essai") : "Tokens"}
        <b>{pct}</b>
      </div>
      <div className="af-big">
        {formatShort(usage.left, lang)}
        <small>
          {trial ? (en ? "tokens left of" : "tokens restants sur") : en ? "left of" : "restants sur"} {formatShort(usage.limit, lang)}
        </small>
      </div>
      <div className="af-gauge">
        <i style={{ width: `${Math.max(2, ratio * 100)}%`, background: colorFor(ratio) }} />
      </div>
      <div className="af-trow">
        {trial ? (
          <span>{en ? "Shared between Spark and the project map" : "Partagés entre Spark et la carte du projet"}</span>
        ) : (
          <>
            <span>{en ? `Renews on ${renew}` : `Renouvellement le ${renew}`}</span>
            <span>
              {formatShort(usage.used, lang)} {en ? "used" : "utilisés"}
            </span>
          </>
        )}
      </div>
      <button
        className="btn-secondary af-more"
        onClick={() => {
          setPop(null);
          setSheet(true);
        }}
      >
        {en ? "See more" : "Voir plus"}
      </button>
    </div>
  ) : null;

  return (
    <>
      <style>{CSS + PROFILE_CSS}</style>
      <div className="af" ref={rootRef}>
        <button className={`af-acct${pop === "acct" ? " on" : ""}`} onClick={() => toggle("acct")} aria-label={`${name}${planLine ? `, ${planLine}` : ""}`}>
          <span className="af-av pf-av" style={avStyle}>{initial}</span>
          <span className="af-who">
            <b className={nm.className || undefined} style={nmStyle}>{name}</b>
            {planLine && <small>{planLine}</small>}
          </span>
        </button>
        <button
          className={`af-ring${pop === "tok" ? " on" : ""}`}
          onClick={() => (onRingClick ? onRingClick() : toggle("tok"))}
          aria-label={usage ? `${formatShort(usage.left, lang)} ${trial ? (en ? "tokens left" : "tokens restants") : en ? "tokens left" : "tokens restants"}` : "Tokens"}
        >
          <Ring ratio={ratio} size={26} stroke={3.5} />
        </button>
      </div>
      {pop &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div className="af-veil" onClick={close} />
            {pop === "acct" ? acctPop : tokPop}
          </>,
          document.body
        )}
      {sheet && usage && <UsageSheet usage={usage} en={en} onClose={() => setSheet(false)} planName={trial ? null : info?.plan ?? null} />}
    </>
  );
}
