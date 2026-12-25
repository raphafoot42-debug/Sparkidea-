"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSettingsDict } from "@/lib/i18n";
import { NEWS_RIGHTS, SPARK_CHAT_MODES } from "@/lib/plan-rights";
import { CodeField, GroupTitle, Icon, RowButton, dateText, errorOf, eur, num, postJson, useEscape, type SettingsData, type T } from "./shared";
import { ANNUAL_REFUND_WINDOW_DAYS } from "@/lib/refund";

// Paramètres → Abonnement : le forfait, la carte, les factures et la
// résiliation (/api/stripe/cancel : code par e-mail, mensuel programmé,
// annuel remboursé seulement dans les ANNUAL_REFUND_WINDOW_DAYS premiers
// jours — voir lib/refund.ts — sinon même principe que le mensuel).

type Card = { brand: string; last4: string; expMonth: number; expYear: number };
type Invoice = { id: string; date: string; amountCents: number; label: string; pdf: string | null };

// Ce qui sera mis en pause (components/ReadOnlyPlan.tsx, PAUSED_FEATURES), en FR et EN.
const PAUSED: [string, string][] = [
  ["Spark, qui connaît ton projet et répond à tes questions", "Spark, who knows your project and answers your questions"],
  ["Tes actions du jour, pour avancer étape par étape", "Your daily actions, to move forward step by step"],
  ["Les actus et règles officielles qui concernent ton entreprise", "Official news and rules that concern your business"],
  ["La veille de ta concurrence et ton espace Concurrence", "Competitor watch and your Competition space"],
  ["La modification de ton plan et l'export PDF", "Editing your plan and the PDF export"],
];
const NEWS_EN = ["every month", "every week", "every day", "continuously, as soon as published"];

export function tokensLong(n: number, lang: "fr" | "en"): string {
  const m = n / 1_000_000;
  if (m >= 1) {
    const s = m.toLocaleString(lang === "en" ? "en-GB" : "fr-FR", { maximumFractionDigits: 2 });
    return lang === "en" ? `${s} million` : `${s} million${m >= 2 ? "s" : ""}`;
  }
  return num(n, lang);
}

function invoiceLabel(label: string, en: boolean): string {
  if (!en) return label;
  if (label === "Forfait sur mesure") return "Custom plan";
  if (label.startsWith("Forfait ")) return `${label.slice(8)} plan`;
  return "Subscription";
}

export function PlanSection({ data, t }: { data: SettingsData; t: T }) {
  const router = useRouter();
  const lang = data.lang;
  const en = lang === "en";
  const dict = getSettingsDict(lang);
  const active = data.status === "ACTIVE";

  // --- Résiliation (logique reprise telle quelle de l'ancienne page) ---------
  const [cancelScheduled, setCancelScheduled] = useState(!!data.billing?.cancelScheduled);
  const [scheduledEndMs, setScheduledEndMs] = useState<number | null>(data.billing?.periodEndMs ?? null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelCodeSentTo, setCancelCodeSentTo] = useState<string | null>(null);
  const [cancelCode, setCancelCode] = useState("");
  const [resumeLoading, setResumeLoading] = useState(false);
  const canCancel = active && !cancelScheduled;
  useEscape(confirmCancel, () => {
    setConfirmCancel(false);
    setCancelError(null);
  });

  async function handleCancel() {
    if (cancelCodeSentTo && cancelCode.length !== 6) {
      setCancelError(t("Saisis le code à 6 chiffres reçu par e-mail.", "Enter the 6-digit code you received by email."));
      return;
    }
    setCancelLoading(true);
    setCancelError(null);
    const { status, data: res } = await postJson("/api/stripe/cancel", cancelCodeSentTo ? { emailCode: cancelCode } : {});
    setCancelLoading(false);
    if (status === 428) {
      setCancelCodeSentTo(typeof res.sentTo === "string" ? res.sentTo : t("ton e-mail", "your email"));
      setCancelCode("");
      return;
    }
    if (status !== 200) {
      setCancelError(
        errorOf(res, t("La résiliation n'a pas pu être faite. Réessaie dans un instant ou contacte-nous.", "The cancellation couldn't be done. Try again in a moment or contact us."))
      );
      return;
    }
    // Mensuel : résiliation programmée à la fin du mois payé, l'accès reste d'ici là.
    if (res.scheduled) {
      if (typeof res.endsAt === "number" && res.endsAt > 0) setScheduledEndMs(res.endsAt);
      setCancelScheduled(true);
      setConfirmCancel(false);
      setCancelCodeSentTo(null);
      router.refresh();
      return;
    }
    if (res.refundFailed) router.push("/pricing?refund=error");
    else if (typeof res.refundedCents === "number" && res.refundedCents > 0) router.push(`/pricing?refund=${res.refundedCents}`);
    else router.push("/pricing?canceled=1");
  }

  async function handleResume() {
    setResumeLoading(true);
    setCancelError(null);
    const { status, data: res } = await postJson("/api/stripe/cancel", { resume: true });
    setResumeLoading(false);
    if (status !== 200) {
      setCancelError(errorOf(res, dict.genericError));
      return;
    }
    setCancelScheduled(false);
    router.refresh();
  }

  // --- Carte et factures (lues chez Stripe à l'ouverture) ---------------------
  const [billing, setBilling] = useState<{ card: Card | null; invoices: Invoice[] } | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  useEffect(() => {
    if (data.trial) return;
    let alive = true;
    fetch("/api/account/billing", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { card: Card | null; invoices: Invoice[] } | null) => {
        if (alive) setBilling(d ? { card: d.card ?? null, invoices: Array.isArray(d.invoices) ? d.invoices : [] } : { card: null, invoices: [] });
      })
      .catch(() => alive && setBilling({ card: null, invoices: [] }));
    return () => {
      alive = false;
    };
  }, [data.trial]);

  async function changeCard() {
    if (cardBusy) return;
    setCardBusy(true);
    setCardError(null);
    const { status, data: res } = await postJson("/api/stripe/card", data.ideaId ? { idea: data.ideaId } : {});
    if (status === 200 && typeof res.url === "string") {
      window.location.href = res.url;
      return;
    }
    setCardBusy(false);
    setCardError(errorOf(res, dict.genericError));
  }

  // --- Affichage -----------------------------------------------------------
  const endDate = scheduledEndMs ? dateText(scheduledEndMs, lang, { year: true }) : "";
  const trialOver = data.blocked && data.trial;
  const name = data.trial ? (trialOver ? t("Essai terminé", "Trial ended") : t("Essai gratuit", "Free trial")) : data.planName ?? t("Aucun forfait", "No plan");
  const pill = data.trial
    ? trialOver
      ? t("Terminé", "Ended")
      : t("Essai gratuit", "Free trial")
    : data.status === "CANCELED"
      ? t("Résilié", "Canceled")
      : active && cancelScheduled
        ? t(`S'arrête le ${endDate}`, `Ends on ${endDate}`)
        : active
          ? t("Actif", "Active")
          : t("Inactif", "Inactive");
  const price = data.price;
  const priceLine =
    price && !data.trial
      ? `${eur(price.amount, lang)} ${price.per === "year" ? t("par an", "a year") : t("par mois", "a month")}${data.custom ? t(" · sur mesure", " · custom") : ""} · ${
          price.per === "year" ? t("facturé chaque année", "billed yearly") : t("facturé chaque mois", "billed monthly")
        }`
      : "";

  const models = SPARK_CHAT_MODES.filter((m) => data.level >= m.minTier).map((m) => m.name.replace("Claude ", ""));
  const modelsText = models.length > 1 ? `${models.slice(0, -1).join(", ")} ${t("et", "and")} ${models[models.length - 1]}` : models[0] ?? "";
  const features = [
    data.maxProjects > 1 ? t(`Jusqu'à ${data.maxProjects} projets`, `Up to ${data.maxProjects} projects`) : t("1 projet", "1 project"),
    t(`${tokensLong(data.monthlyTokens, lang)} de tokens par mois avec Spark`, `${tokensLong(data.monthlyTokens, lang)} tokens a month with Spark`),
    t(`Spark avec Claude ${modelsText}`, `Spark with Claude ${modelsText}`),
    t(`Actus ${NEWS_RIGHTS[data.level].label}`, `News ${NEWS_EN[data.level]}`),
  ];

  return (
    <>
      {active && cancelScheduled && (
        <div className="st-ban warn">
          <h3>{dict.scheduledTitle}</h3>
          <p>{dict.scheduledText.replace("{date}", endDate)}</p>
          {cancelError && !confirmCancel && (
            <p className="st-msg err" style={{ marginTop: -4 }}>
              {cancelError}
            </p>
          )}
          <button type="button" className="btn-primary" onClick={() => void handleResume()} disabled={resumeLoading}>
            {resumeLoading ? "…" : dict.keepPlan}
          </button>
        </div>
      )}

      <div className="st-cd">
        <div className="st-li top">
          <div className="st-lb">
            <span style={{ fontSize: 17, fontWeight: 650 }}>{name}</span>
            {priceLine && <small>{priceLine}</small>}
          </div>
          <span className="st-pill">{pill}</span>
        </div>
        {active && !cancelScheduled && data.billing && price && (
          <div className="st-li">
            <div className="st-lb">{t("Prochain prélèvement", "Next payment")}</div>
            <div className="st-vl">
              {dateText(data.billing.periodEndMs, lang, { year: true })} · {eur(price.amount, lang)}
            </div>
          </div>
        )}
        {data.trial && !trialOver && data.trialEndsAt && (
          <div className="st-li">
            <div className="st-lb">{t("Fin de l'essai", "Trial ends")}</div>
            <div className="st-vl">{dateText(data.trialEndsAt, lang, { year: true })}</div>
          </div>
        )}
        {!data.trial && !data.blocked && (
          <>
            <div className="st-li top">
              <div className="st-lb">
                {t("Ce que comprend ton forfait", "What your plan includes")}
                <ul className="st-pl2" style={{ marginTop: 8 }}>
                  {features.map((f) => (
                    <li key={f}>
                      <Icon name="check" size={13} stroke={2.2} />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <RowButton href="/pricing" label={t("Voir le détail des forfaits", "See full plan details")} />
          </>
        )}
      </div>

      {data.trial && !trialOver && (
        <div className="st-cd">
          <div className="st-li">
            <div className="st-lb">
              {t(
                "Pendant l'essai, tu as le niveau Starter. Choisis ton forfait quand tu veux : tout ce que tu as fait est gardé.",
                "During the trial you get Starter level. Choose your plan whenever you like: everything you did is kept."
              )}
            </div>
          </div>
          <div className="st-li">
            <button type="button" className="btn-primary" onClick={() => router.push("/pricing")}>
              {dict.trialOverCta}
            </button>
          </div>
        </div>
      )}

      {active && (
        <div className="st-cd">
          {!cancelScheduled && data.yearlySavings !== null && data.yearlySavings > 0 && (
            <RowButton
              href="/pricing?billing=yearly"
              label={t("Passer à l'annuel", "Switch to yearly")}
              sub={t(`Économise ${eur(data.yearlySavings, lang)} par an, payés en une fois.`, `Save ${eur(data.yearlySavings, lang)} a year, paid in one go.`)}
            />
          )}
          {!cancelScheduled && <RowButton href="/pricing" label={t("Changer de forfait", "Change plan")} sub={dict.changePlanSub} />}
          {data.hasSubscription && (
            <div className="st-li">
              <div className="st-lb">
                {t("Moyen de paiement", "Payment method")}
                <small>
                  {billing === null
                    ? "…"
                    : billing.card
                      ? `${billing.card.brand} •••• ${billing.card.last4} · ${t("expire", "expires")} ${String(billing.card.expMonth).padStart(2, "0")}/${billing.card.expYear}`
                      : t("Carte enregistrée chez Stripe", "Card saved with Stripe")}
                </small>
              </div>
              <button type="button" className="st-sm" onClick={() => void changeCard()} disabled={cardBusy}>
                {cardBusy ? "…" : t("Changer", "Change")}
              </button>
            </div>
          )}
          {cardError && (
            <div className="st-li-msg" style={{ color: "var(--danger-text)" }}>
              {cardError}
            </div>
          )}
          {data.cardResult === "ok" && (
            <div className="st-li-msg">{t("Ta nouvelle carte est enregistrée. Elle servira pour les prochains prélèvements.", "Your new card is saved. It will be used for upcoming payments.")}</div>
          )}
          {data.cardResult === "error" && (
            <div className="st-li-msg" style={{ color: "var(--danger-text)" }}>
              {t("La carte n'a pas pu être enregistrée. Réessaie, ou contacte-nous.", "The card couldn't be saved. Try again, or contact us.")}
            </div>
          )}
        </div>
      )}

      {!data.trial && (
        <>
          <GroupTitle>{t("Factures", "Invoices")}</GroupTitle>
          <div className="st-cd">
            {billing === null ? (
              <div className="st-li">
                <div className="st-lb st-note">…</div>
              </div>
            ) : billing.invoices.length === 0 ? (
              <div className="st-li">
                <div className="st-lb st-note">{t("Aucune facture pour l'instant.", "No invoices yet.")}</div>
              </div>
            ) : (
              billing.invoices.map((inv) => (
                <div className="st-li" key={inv.id}>
                  <div className="st-lb">
                    {dateText(inv.date, lang, { year: true })}
                    <small>
                      {invoiceLabel(inv.label, en)} · {eur(inv.amountCents / 100, lang)}
                    </small>
                  </div>
                  {inv.pdf && (
                    <a className="st-sm" href={inv.pdf} target="_blank" rel="noopener noreferrer">
                      {t("Télécharger", "Download")}
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}

      {canCancel && (
        <div className="st-cd" style={{ marginTop: 14 }}>
          {!confirmCancel ? (
            <button
              type="button"
              className="st-li st-click danger"
              onClick={() => {
                setConfirmCancel(true);
                setCancelError(null);
              }}
            >
              <span className="st-lb">
                {dict.cancelPlan}
                <small>{dict.cancelPlanSub}</small>
              </span>
            </button>
          ) : (
            <div className="st-pad" style={{ display: "grid", gap: 10 }}>
              <p className="st-note">
                {data.billing?.yearly
                  ? Date.now() - data.billing.periodStartMs <= ANNUAL_REFUND_WINDOW_DAYS * 24 * 3600 * 1000
                    ? dict.cancelConfirmText
                    : dict.cancelConfirmYearlyLate.replace("{date}", dateText(data.billing.periodEndMs, lang, { year: true }))
                  : data.billing
                    ? dict.cancelConfirmMonthly.replace("{date}", dateText(data.billing.periodEndMs, lang, { year: true }))
                    : dict.cancelConfirmGeneric}
              </p>
              <div className="st-pt">{dict.pausedTitle}</div>
              <ul className="st-pl2">
                {PAUSED.map(([fr, enText]) => (
                  <li key={fr}>
                    <Icon name="pause" size={13} stroke={2} />
                    <span>{en ? enText : fr}</span>
                  </li>
                ))}
              </ul>
              <p className="st-note">{dict.pausedNote}</p>
              {cancelCodeSentTo && <CodeField sentTo={cancelCodeSentTo} value={cancelCode} onChange={setCancelCode} t={t} />}
              {cancelError && (
                <div className="st-msg err" role="alert">
                  {cancelError}
                </div>
              )}
              <div className="st-r2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setConfirmCancel(false);
                    setCancelError(null);
                  }}
                >
                  {dict.cancel}
                </button>
                <button type="button" className="btn-danger" onClick={() => void handleCancel()} disabled={cancelLoading}>
                  {cancelLoading ? dict.confirming : dict.confirm}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
