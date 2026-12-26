"use client";

import { useState } from "react";
import { SPARK_CHAT_MODES, defaultSparkMode, type SparkMode } from "@/lib/plan-rights";
import { MODE_COST } from "@/components/TokenMeter";
import { PACKS_MONTHLY_CAP_CENTS, TOKEN_PACKS, packBonusPercent, type PackId, type TokenPack } from "@/lib/token-pack-catalog";
import { GroupTitle, Icon, dateText, errorOf, eur, locOf, num, pct, postJson, useEscape, type Lang, type SettingsData, type T } from "./shared";

// Paramètres → Utilisation : les tokens du mois, les tokens en plus (3 packs,
// payés chez Stripe), les tokens par projet et ce qu'il reste en pratique.
// Les tokens en plus s'ajoutent au total du mois en cours et s'arrêtent à la
// fin du mois (lib/token-packs.ts) ; 60 € au maximum par mois.

export function tokensShort(n: number, lang: Lang): string {
  const loc = locOf(lang);
  if (n >= 1_000_000) {
    const v = Math.round(n / 100_000) / 10;
    return `${v.toLocaleString(loc, { maximumFractionDigits: 1 })} M`;
  }
  if (n >= 1000) return `${Math.round(n / 1000).toLocaleString(loc)} k`;
  return Math.round(n).toLocaleString(loc);
}

const barClass = (r: number) => (r <= 0.05 ? "red" : r <= 0.2 ? "amber" : "");

export function UsageSection({ data, t, onBoughtSeen }: { data: SettingsData; t: T; onBoughtSeen?: () => void }) {
  const lang = data.lang;
  const u = data.usage;
  const level = data.level;
  const lim = u.base + u.extra;
  const left = Math.max(0, lim - u.used);
  const ratio = lim > 0 ? left / lim : 0;
  const eom = dateText(u.monthEnd, lang, { utc: true });
  const reset = dateText(u.resetsAt, lang, { utc: true });
  const expiry = t(`Valables jusqu'au ${eom}, la fin du mois`, `Valid until ${eom}, the end of the month`);
  const capText = t(`${eur(PACKS_MONTHLY_CAP_CENTS / 100, lang)} au maximum par mois.`, `${eur(PACKS_MONTHLY_CAP_CENTS / 100, lang)} at most per month.`);

  // --- Fenêtre des packs -------------------------------------------------------
  const buyState: "trial" | "blocked" | "open" = data.trial ? "trial" : data.blocked || data.status !== "ACTIVE" ? "blocked" : "open";
  const capHit = (p: TokenPack) => data.packs.spentCents + p.cents > PACKS_MONTHLY_CAP_CENTS;
  const [sheet, setSheet] = useState<{ pk: PackId; terms: boolean } | null>(null);
  const [done, setDone] = useState<{ tokens: number } | null>(data.bought);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  function closeDone() {
    setDone(null);
    onBoughtSeen?.();
  }
  useEscape(sheet !== null || done !== null, () => {
    setSheet(null);
    if (done) closeDone();
    setErr(null);
  });

  function openPacks(id: PackId) {
    if (buyState !== "open" || !data.packs.ready) return;
    const p = TOKEN_PACKS.find((x) => x.id === id && !capHit(x)) ?? TOKEN_PACKS.find((x) => !capHit(x));
    if (!p) return;
    setErr(null);
    setSheet({ pk: p.id, terms: false });
  }

  async function pay() {
    if (!sheet || busy) return;
    if (!sheet.terms) {
      setErr(t("Coche la case d'acceptation des conditions générales de vente avant de payer.", "Tick the box to accept the terms of sale before paying."));
      return;
    }
    setBusy(true);
    setErr(null);
    const { status, data: res } = await postJson("/api/stripe/tokens", { pack: sheet.pk, acceptTerms: true, ...(data.ideaId ? { idea: data.ideaId } : {}) });
    if (status === 200 && typeof res.url === "string") {
      window.location.href = res.url;
      return;
    }
    setBusy(false);
    setErr(errorOf(res, t("Une erreur est survenue.", "Something went wrong.")));
  }

  const modelName = (id: SparkMode) => (SPARK_CHAT_MODES.find((m) => m.id === id)?.name ?? "").replace("Claude ", "");
  function msgs(tokens: number) {
    const m = defaultSparkMode(level);
    const alt: SparkMode = level >= 2 ? "standard" : "rapide";
    const a = num(Math.floor(tokens / MODE_COST[m].mid), lang);
    const b = num(Math.floor(tokens / MODE_COST[alt].mid), lang);
    return t(`≈ ${a} messages ${modelName(m)}, ou ${b} ${modelName(alt)}`, `≈ ${a} ${modelName(m)} messages, or ${b} ${modelName(alt)}`);
  }

  const packRow = (p: TokenPack, inSheet: boolean) => {
    const cap = capHit(p);
    const on = inSheet && sheet?.pk === p.id;
    const b = packBonusPercent(p);
    const disabled = cap || !data.packs.ready;
    return (
      <button
        key={p.id}
        type="button"
        className={`st-pk${on ? " on" : ""}`}
        disabled={disabled}
        aria-pressed={inSheet ? on : undefined}
        onClick={() => {
          if (inSheet) {
            setErr(null);
            setSheet((s) => (s ? { ...s, pk: p.id } : s));
          } else openPacks(p.id);
        }}
      >
        {inSheet && <span className="st-rad" />}
        <span className="st-pk-b">
          <span className="st-pk-n">
            {lang === "en" ? p.nameEn : p.name}
            {b > 0 && <span className="st-bonus">+{pct(b, lang)}</span>}
          </span>
          <span className="st-pk-d">
            {num(p.tokens, lang)} tokens · {msgs(p.tokens)}
            {cap ? ` · ${t("limite du mois atteinte", "monthly limit reached")}` : ""}
          </span>
        </span>
        <span className="st-pk-p">{eur(p.cents / 100, lang)}</span>
      </button>
    );
  };

  // --- Rubrique -------------------------------------------------------------
  if (data.blocked) {
    return (
      <div className="st-cd st-pad">
        <p className="st-note" style={{ color: "var(--text-soft)" }}>
          {t("Ton accès est en pause : Spark ne consomme rien tant que ton abonnement n'est pas actif.", "Your access is paused: Spark uses nothing until your subscription is active.")}
        </p>
      </div>
    );
  }

  const extraTitle = <GroupTitle>{t("Tokens en plus", "Extra tokens")}</GroupTitle>;
  if (data.trial) {
    return (
      <>
        <div className="st-cd st-pad">
          <div className="st-ub-h">
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{t("Tokens de l'essai", "Trial tokens")}</span>
            <b>{num(left, lang)}</b>
          </div>
          <div className={`st-ubar ${barClass(ratio)}`}>
            <i style={{ width: `${Math.round(ratio * 100)}%` }} />
          </div>
          <p className="st-ub-s">{t(`${num(left, lang)} tokens restants sur ${num(u.base, lang)}.`, `${num(left, lang)} tokens left of ${num(u.base, lang)}.`)}</p>
        </div>
        {extraTitle}
        <div className="st-cd st-pad">
          <p className="st-note" style={{ color: "var(--text-soft)" }}>
            {t(
              `Réservés aux abonnés. Pendant l'essai, Spark a ${num(u.base, lang)} tokens ; pour continuer, choisis ton forfait.`,
              `For subscribers only. During the trial Spark has ${num(u.base, lang)} tokens; to continue, choose your plan.`
            )}
          </p>
        </div>
      </>
    );
  }

  const usedPct = Math.min(100, Math.max(0, Math.round((1 - ratio) * 100)));
  const extra = u.extra > 0;
  const projects = level >= 1 ? [...data.projects].sort((a, b) => b.month - a.month || b.total - a.total) : [];
  const models = SPARK_CHAT_MODES.filter((m) => level >= m.minTier);
  const sheetPack = sheet ? TOKEN_PACKS.find((p) => p.id === sheet.pk) ?? null : null;

  return (
    <>
      <div className="st-cd">
        <div className="st-pad">
          <div className="st-ub-h">
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{t("Tokens du mois", "Tokens this month")}</span>
            <b>
              {pct(usedPct, lang)}
              <span style={{ fontSize: 13, fontWeight: 500, color: "var(--muted)" }}> {t("utilisés", "used")}</span>
            </b>
          </div>
          <div className={`st-ubar ${barClass(ratio)}`}>
            <i style={{ width: `${Math.round(ratio * 100)}%` }} />
          </div>
          <p className="st-ub-s">
            {left > 0
              ? t(`${tokensShort(left, lang)} restants sur ${tokensShort(lim, lang)}.`, `${tokensShort(left, lang)} left of ${tokensShort(lim, lang)}.`)
              : t("Tu as utilisé tous tes tokens du mois.", "You've used all your tokens for this month.")}{" "}
            {extra
              ? t(
                  `Dont ${tokensShort(u.extra, lang)} en plus, jusqu'au ${eom}. Le ${reset}, tu repars sur ${tokensShort(u.base, lang)}.`,
                  `Including ${tokensShort(u.extra, lang)} extra, until ${eom}. On ${reset}, you start again from ${tokensShort(u.base, lang)}.`
                )
              : t(`Ils reviennent le ${reset}.`, `They come back on ${reset}.`)}
          </p>
        </div>
        <div className="st-stg">
          <div>
            <small>{t("Restants", "Left")}</small>
            <b>{tokensShort(left, lang)}</b>
          </div>
          <div>
            <small>{t("Utilisés ce mois-ci", "Used this month")}</small>
            <b>{tokensShort(u.used, lang)}</b>
          </div>
          <div>
            <small>{extra ? t("Total du mois", "Total this month") : t("Total du forfait", "Plan total")}</small>
            <b>{tokensShort(lim, lang)}</b>
          </div>
          <div>
            <small>{t("Renouvellement", "Renews on")}</small>
            <b>{reset}</b>
          </div>
        </div>
      </div>

      {extraTitle}
      {buyState !== "open" ? (
        <div className="st-cd st-pad">
          <p className="st-note" style={{ color: "var(--text-soft)" }}>
            {t("Disponibles quand ton abonnement est actif.", "Available when your subscription is active.")}
          </p>
        </div>
      ) : (
        <div className="st-cd st-pad" style={{ display: "grid", gap: 12 }}>
          {extra && (
            <>
              <div className="st-xbal">
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>{t("Ajoutés ce mois-ci", "Added this month")}</span>
                <b>+ {num(u.extra, lang)}</b>
              </div>
              <p className="st-note" style={{ marginTop: -4 }}>
                {t(
                  `Ton mois : ${num(u.base, lang)} tokens du forfait + ${num(u.extra, lang)} en plus = ${num(lim, lang)} tokens. ${expiry} : le ${reset}, tu repars sur les ${tokensShort(u.base, lang)} de ton forfait.`,
                  `Your month: ${num(u.base, lang)} plan tokens + ${num(u.extra, lang)} extra = ${num(lim, lang)} tokens. ${expiry}: on ${reset}, you start again from your plan's ${tokensShort(u.base, lang)}.`
                )}
              </p>
            </>
          )}
          <p className="st-note" style={{ color: "var(--text-soft)" }}>
            {!data.packs.ready
              ? t("Cette fonction arrive bientôt.", "This feature is coming soon.")
              : left === 0
                ? t("Tu n'as plus de tokens. Prends-en en plus pour continuer tout de suite avec Spark.", "You have no tokens left. Get extra tokens to keep going with Spark right away.")
                : t("Besoin de plus ce mois-ci ? Ajoute des tokens à ton mois, sans changer de forfait.", "Need more this month? Add tokens to your month, without changing plan.")}
          </p>
          <div className="st-pks">{TOKEN_PACKS.map((p) => packRow(p, false))}</div>
          <p className="st-note">
            {t("Ils s'ajoutent à ton total du mois.", "They're added to this month's total.")} {expiry}. {capText} {t("Paiement sécurisé par Stripe.", "Secure payment by Stripe.")}
          </p>
          {data.packs.list.length > 0 && (
            <div>
              <span className="st-lbl2" style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 600, marginBottom: 0 }}>
                {t("Achats", "Purchases")}
              </span>
              {data.packs.list.map((x) => {
                const p = TOKEN_PACKS.find((k) => k.id === x.pack);
                return (
                  <div className="st-li" key={x.id} style={{ padding: "10px 0", minHeight: 0 }}>
                    <div className="st-lb">
                      {dateText(x.createdAt, lang)} · {p ? (lang === "en" ? p.nameEn : p.name) : ""}
                      <small>
                        {x.tokens > 0 ? `${num(x.tokens, lang)} tokens` : t("Remboursé", "Refunded")} · {eur(x.amountCents / 100, lang)}
                      </small>
                    </div>
                    <a className="st-sm" href={`/api/stripe/receipt?id=${encodeURIComponent(x.id)}`} target="_blank" rel="noopener noreferrer">
                      {t("Reçu", "Receipt")}
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {level >= 1 && projects.length > 0 && (
        <>
          <GroupTitle>{t("Par projet, ce mois-ci", "By project, this month")}</GroupTitle>
          <div className="st-cd">
            {projects.map((p) => (
              <div className="st-li" key={p.id}>
                <div className="st-lb">
                  {p.hidden ? t("Projet protégé", "Protected project") : p.title}
                  <small>
                    {t("Depuis le début", "Since the start")} : {tokensShort(p.total, lang)}
                  </small>
                </div>
                <div className="st-vl">{tokensShort(p.month, lang)}</div>
              </div>
            ))}
          </div>
        </>
      )}

      <GroupTitle>{t("Ce qu'il te reste, en pratique", "What you have left, in practice")}</GroupTitle>
      <div className="st-cd">
        {models.map((m) => (
          <div className="st-li" key={m.id}>
            <div className="st-lb">
              {m.name}
              <small>{lang === "en" ? m.tagEn : m.tag}</small>
            </div>
            <div className="st-vl">
              {t("environ", "about")} {num(Math.floor(left / MODE_COST[m.id].mid), lang)} messages
            </div>
          </div>
        ))}
      </div>

      <GroupTitle>{t("Comment sont comptés les tokens", "How tokens are counted")}</GroupTitle>
      <div className="st-cd st-pad">
        <p className="st-note" style={{ color: "var(--text-soft)" }}>
          {t(
            "Un token, c'est un petit morceau de texte, environ 3/4 de mot. Spark compte tout ce qu'il lit (ta question, ton projet, la conversation) et tout ce qu'il écrit. Une recherche sur le web compte 1 000 tokens, plus les pages lues.",
            "A token is a small piece of text, about 3/4 of a word. Spark counts everything it reads (your question, your project, the conversation) and everything it writes. A web search counts 1,000 tokens, plus the pages read."
          )}
          {level >= 3 ? t(" Claude Fable 5.2 compte double.", " Claude Fable 5.2 counts double.") : ""}
        </p>
      </div>

      {sheet && sheetPack && (
        <div className="st-ov" onClick={() => setSheet(null)}>
          <div className="st-sh" role="dialog" aria-modal="true" aria-label={t("Tokens en plus", "Extra tokens")} onClick={(e) => e.stopPropagation()}>
            <div className="st-sh-top">
              <div>
                <h3>{t("Tokens en plus", "Extra tokens")}</h3>
                <p className="st-note" style={{ marginTop: 4 }}>
                  {t("Ils s'ajoutent à ton total du mois.", "They're added to this month's total.")} {expiry}.
                </p>
              </div>
              <button type="button" className="st-x" aria-label={t("Fermer", "Close")} onClick={() => setSheet(null)}>
                <Icon name="x" size={15} />
              </button>
            </div>
            <div className="st-pks">{TOKEN_PACKS.map((p) => packRow(p, true))}</div>
            <div className="st-xbal" style={{ borderColor: "var(--border)", background: "rgba(var(--tint-rgb),.03)" }}>
              <span style={{ fontSize: 13 }}>{t("Ton total du mois", "Your total this month")}</span>
              <span style={{ fontSize: 13.5, fontVariantNumeric: "tabular-nums" }}>
                {num(lim, lang)} <span className="st-ln" style={{ textDecoration: "none" }}>→</span>{" "}
                <b style={{ color: "var(--text)" }}>{num(lim + sheetPack.tokens, lang)}</b>
              </span>
            </div>
            <label className="st-chk">
              <input
                type="checkbox"
                checked={sheet.terms}
                onChange={(e) => {
                  const v = e.target.checked;
                  setErr(null);
                  setSheet((s) => (s ? { ...s, terms: v } : s));
                }}
                style={{ position: "absolute", opacity: 0, width: 1, height: 1 }}
              />
              <span className={`st-box${sheet.terms ? " on" : ""}`} aria-hidden>
                {sheet.terms && <Icon name="check" size={12} stroke={3} />}
              </span>
              <span>
                {t("J'accepte les ", "I accept the ")}
                <a className="st-ln" href="/cgv" target="_blank" rel="noopener noreferrer">
                  {t("conditions générales de vente", "terms of sale")}
                </a>
                {t(
                  " et je demande l'accès immédiat au service. Je reconnais perdre ainsi mon droit de rétractation de 14 jours.",
                  " and ask for immediate access to the service. I acknowledge that I thereby lose my 14-day right of withdrawal."
                )}
              </span>
            </label>
            {err && (
              <div className="st-msg err" role="alert">
                {err}
              </div>
            )}
            <button type="button" className="btn-primary st-w" onClick={() => void pay()} disabled={busy}>
              {busy ? "…" : `${t("Payer", "Pay")} ${eur(sheetPack.cents / 100, lang)}`}
            </button>
            <p className="st-note" style={{ textAlign: "center" }}>
              {t("Paiement sécurisé par Stripe.", "Secure payment by Stripe.")} {capText}
            </p>
          </div>
        </div>
      )}

      {done && (
        <div className="st-ov" onClick={closeDone}>
          <div className="st-sh" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="st-okc">
              <Icon name="check" size={22} stroke={2.4} />
            </div>
            <h3>{t(`C'est fait : ${num(done.tokens, lang)} tokens ajoutés à ton mois.`, `Done: ${num(done.tokens, lang)} tokens added to your month.`)}</h3>
            <p className="st-note" style={{ color: "var(--text-soft)" }}>
              {t(
                `Ton total du mois passe de ${num(Math.max(0, lim - done.tokens), lang)} à ${num(lim, lang)} tokens, jusqu'au ${eom}. Spark peut reprendre tout de suite. Ton reçu est dans Utilisation.`,
                `Your total this month goes from ${num(Math.max(0, lim - done.tokens), lang)} to ${num(lim, lang)} tokens, until ${eom}. Spark can pick up again right away. Your receipt is in Usage.`
              )}
            </p>
            <div className="st-r2">
              <button type="button" className="btn-primary" onClick={closeDone}>
                {t("Reprendre", "Continue")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
