"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Aid, DeepPlan, DeepPlanPreview, MoneyLine } from "@/lib/deep-plan-types";
import type { ActionResult } from "@/lib/action-types";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { exportSchemaPdf } from "./ExportPdfButton";
import { TokenMeter } from "./TokenMeter";
import { TrialUpsell } from "./TrialUpsell";
import { useSiteLang } from "./LangProvider";

// ---------------------------------------------------------------------------
// BUSINESS PLAN (23/12, validé par Raphaël sur la démo) : 4 onglets (L'argent,
// Prévisionnel, Aides, Démarches), une courbe pro, et chaque achat ou aide
// s'ouvre comme une action : où aller, comment faire, les liens, et
// « Spark s'en occupe » quand Spark peut vraiment aider.
// Tout ce qui se passe sur la page (curseurs, scénarios, cases, courbe) est
// calculé ici, dans le navigateur : aucun token.
// ---------------------------------------------------------------------------

type CheckinPoint = { at: string; revenue: number; clients: number };
type SparkMode = "do" | "gift" | "none";

const FR = {
  kicker: "Business plan",
  ready: (p: number) => `Ton dossier est prêt à ${p} %`,
  readyHint: "Coche tes démarches et déclare tes vrais chiffres pour arriver à 100 %.",
  launch: "Pour te lancer",
  monthly: "Charges par mois",
  year: "Ventes sur 12 mois",
  left: "Il te reste sur 12 mois",
  breakEvenSales: "Ventes pour être rentable",
  perMonth: "par mois",
  tabs: ["L'argent", "Prévisionnel", "Aides", "Démarches"],
  launchHint: "Touche une ligne : où acheter et comment",
  total: "Total",
  chargesHint: "Ce qui revient chaque mois",
  breakEven: "Quand tu deviens rentable",
  simTitle: "Et si je change mes chiffres ?",
  simHint: "Bouge un curseur : les chiffres et la courbe changent tout de suite. C'est un simple calcul, rien n'est enregistré.",
  price: "Prix de vente",
  volume: "Nombre de ventes",
  fixed: "Charges par mois",
  salesMonth: "Ventes par mois",
  simResult: (m: string, y: string) => `Avec ces chiffres, il te reste ${m} par mois, soit ${y} sur un an.`,
  simLoss: (m: string) => `Avec ces chiffres, tu perds ${m} par mois : augmente tes ventes ou baisse tes charges.`,
  payback: (n: number) => `Ton budget de départ est remboursé en ${n} mois.`,
  noPayback: "Ton budget de départ n'est pas remboursé sur 12 mois.",
  reset: "Remettre les chiffres de Spark",
  forecast: "Tes 12 premiers mois",
  byMonth: "Par mois",
  cumul: "Cumulé",
  scen: ["Prudent", "Normal", "Ambitieux"],
  sales: "Ventes",
  costs: "Charges",
  cumulLeft: "Ce qu'il te reste, cumulé",
  profitable: "Rentable",
  paidBack: "Budget remboursé",
  monthN: (n: number) => `mois ${n}`,
  real: "Prévu et réel",
  realHint: "Avec les chiffres que tu déclares",
  realNone: "Déclare tes ventes du mois dans ton analyse : Spark les compare ici avec ton prévisionnel.",
  realLine: (r: string, p: string, d: string) => `Dernier mois déclaré : ${r} de ventes pour ${p} prévus (${d}).`,
  realGood: "Tu es au-dessus du prévu. Continue comme ça.",
  realBad: "Tu es en dessous du prévu : regarde tes actions, Spark en a pour t'aider à trouver des clients.",
  hyp: "Ce sur quoi reposent les chiffres",
  aidsTitle: "Les aides pour ton projet",
  aidsLocal: "Les nationales, celles de ta région et de ta ville",
  aidsMain: "Les principales, avec où aller",
  aidsNone: "Spark n'a pas trouvé d'aide adaptée pour l'instant. Il regarde à nouveau à chaque mise à jour.",
  sparkCan: "Spark peut aider",
  local: { national: "National", regional: "Région", local: "Ville" },
  status: "Ton statut",
  statusHint: "À valider avec un expert-comptable",
  advised: "Conseillé",
  pros: "Pour",
  cons: "Contre",
  steps: "Les démarches, dans l'ordre",
  stepsHint: "Coche quand c'est fait",
  budget: "budget prévu",
  bestFound: "meilleur prix trouvé",
  bestNote: "Le meilleur prix trouvé par Spark",
  how: "Comment faire",
  where: "Où acheter",
  whereGo: "Où aller",
  canGet: "ce que tu peux obtenir",
  giver: "qui la donne",
  forWho: "Pour qui",
  howWorks: "Comment ça marche",
  example: "Exemple",
  add: "Ajouter à mes actions",
  added: "Ajoutée à tes actions",
  sparkDo: "Spark s'en occupe",
  sparkGift: "Offert ce mois-ci",
  sparkCost: "Compté sur tes tokens, environ 25 000",
  sparkWorking: "Spark s'en occupe…",
  sparkDone: "Ce que Spark a fait",
  next: "La suite",
  seeActions: "Voir dans mes actions",
  pdf: "Dossier PDF",
  share: "Partager",
  copied: "Lien copié",
  talk: "En parler avec Spark",
  preparing: "Spark prépare ton business plan",
  preparingHint: "1 à 2 minutes. Tu peux rester sur la page.",
  updating: "Mise à jour en cours",
  updatedOn: (d: string) => `Mis à jour le ${d}`,
  nextOn: (d: string) => `Prochaine mise à jour possible le ${d}, si ta carte ou tes chiffres changent`,
  upToDate: "À jour avec ta carte et tes chiffres",
  failed: "La préparation a échoué.",
  retry: "Réessayer",
  trialTitle: "Ton business plan est prêt",
  trialBreakEven: "Ventes pour être rentable",
  trialLeft: "Il te reste chaque mois",
  trialFrom: "Tiré des fiches de ton plan.",
  trialText: "Voici les postes que Spark a préparés pour ton projet. Les montants, les aides et les démarches s'affichent avec un forfait.",
  trialBudget: "Budget de départ",
  trialCharges: "Charges par mois",
  trialCta: "Voir les forfaits",
  trialPrepare: "Préparer mon aperçu",
};
const EN: typeof FR = {
  kicker: "Business plan",
  ready: (p) => `Your file is ${p}% ready`,
  readyHint: "Tick your steps and enter your real figures to reach 100%.",
  launch: "To get started",
  monthly: "Monthly costs",
  year: "Sales over 12 months",
  left: "What's left over 12 months",
  breakEvenSales: "Sales to break even",
  perMonth: "per month",
  tabs: ["Money", "Forecast", "Funding", "Steps"],
  launchHint: "Tap a line: where to buy and how",
  total: "Total",
  chargesHint: "What comes back every month",
  breakEven: "When you break even",
  simTitle: "What if I change my numbers?",
  simHint: "Move a slider: the figures and the chart change at once. It's a simple calculation, nothing is saved.",
  price: "Selling price",
  volume: "Number of sales",
  fixed: "Monthly costs",
  salesMonth: "Sales per month",
  simResult: (m, y) => `With these numbers, you keep ${m} a month, or ${y} a year.`,
  simLoss: (m) => `With these numbers, you lose ${m} a month: raise sales or cut costs.`,
  payback: (n) => `Your start-up budget is paid back in ${n} months.`,
  noPayback: "Your start-up budget isn't paid back within 12 months.",
  reset: "Back to Spark's numbers",
  forecast: "Your first 12 months",
  byMonth: "Monthly",
  cumul: "Cumulative",
  scen: ["Cautious", "Normal", "Ambitious"],
  sales: "Sales",
  costs: "Costs",
  cumulLeft: "What's left, cumulative",
  profitable: "Profitable",
  paidBack: "Budget paid back",
  monthN: (n) => `month ${n}`,
  real: "Planned vs actual",
  realHint: "With the figures you enter",
  realNone: "Enter your monthly sales in your analysis: Spark compares them here with your forecast.",
  realLine: (r, p, d) => `Last month entered: ${r} in sales for ${p} planned (${d}).`,
  realGood: "You're above plan. Keep going.",
  realBad: "You're below plan: check your actions, Spark has some to help you find customers.",
  hyp: "What the numbers are based on",
  aidsTitle: "Funding for your project",
  aidsLocal: "National, regional and local",
  aidsMain: "The main ones, with where to go",
  aidsNone: "Spark hasn't found suitable funding yet. It looks again at every update.",
  sparkCan: "Spark can help",
  local: { national: "National", regional: "Region", local: "City" },
  status: "Your legal status",
  statusHint: "To confirm with an accountant",
  advised: "Advised",
  pros: "Pros",
  cons: "Cons",
  steps: "Steps, in order",
  stepsHint: "Tick when done",
  budget: "planned budget",
  bestFound: "best price found",
  bestNote: "Best price found by Spark",
  how: "How to do it",
  where: "Where to buy",
  whereGo: "Where to go",
  canGet: "what you can get",
  giver: "who gives it",
  forWho: "Who it's for",
  howWorks: "How it works",
  example: "Example",
  add: "Add to my actions",
  added: "Added to your actions",
  sparkDo: "Let Spark do it",
  sparkGift: "Free this month",
  sparkCost: "Uses your tokens, about 25,000",
  sparkWorking: "Spark is on it…",
  sparkDone: "What Spark did",
  next: "Next",
  seeActions: "See in my actions",
  pdf: "PDF file",
  share: "Share",
  copied: "Link copied",
  talk: "Talk to Spark",
  preparing: "Spark is preparing your business plan",
  preparingHint: "1 to 2 minutes. You can stay on the page.",
  updating: "Updating",
  updatedOn: (d) => `Updated on ${d}`,
  nextOn: (d) => `Next update possible on ${d}, if your map or figures change`,
  upToDate: "Up to date with your map and figures",
  failed: "Preparation failed.",
  retry: "Try again",
  trialTitle: "Your business plan is ready",
  trialBreakEven: "Sales to break even",
  trialLeft: "Left each month",
  trialFrom: "Taken from your plan's cards.",
  trialText: "Here are the items Spark prepared for your project. Amounts, funding and steps show with a plan.",
  trialBudget: "Start-up budget",
  trialCharges: "Monthly costs",
  trialCta: "See plans",
  trialPrepare: "Prepare my preview",
};

const mid = (l: MoneyLine) => (l.min + l.max) / 2;
const sumMid = (ls: MoneyLine[]) => ls.reduce((a, l) => a + mid(l), 0);
const sumRange = (ls: MoneyLine[]) => ls.reduce((a, l) => ({ min: a.min + l.min, max: a.max + l.max }), { min: 0, max: 0 });

function Icon({ k, size = 17 }: { k: string; size?: number }) {
  const P: Record<string, JSX.Element> = {
    box: <path d="M2.5 5L8 2l5.5 3v6L8 14l-5.5-3zM2.5 5L8 8l5.5-3M8 8v6" />,
    euro: <path d="M11.5 3.5A5 5 0 1 0 11.5 12.5M2.5 7h7M2.5 9.5h7" />,
    hand: <path d="M2 10.5h3l3 2h4.5l1.5-2-5-1.5H6M5 10.5V6.5l3-2h3" />,
    check: <path d="M3.5 8.3l3 3 6-6.5" />,
    down: <path d="M8 2v8M5 7l3 3 3-3M3 13.5h10" />,
    share: <path d="M8 10V1.5M5 4.5l3-3 3 3M3 8v5.5h10V8" />,
    chat: <path d="M2.5 3h11v7.5H7L4 13v-2.5H2.5z" />,
    spark: <path d="M8 1.5l1.6 4.9 4.9 1.6-4.9 1.6L8 14.5l-1.6-4.9L1.5 8l4.9-1.6z" />,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={k === "check" ? 2 : 1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {P[k]}
    </svg>
  );
}

function Ring({ p }: { p: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <svg className="bp-ring" viewBox="0 0 76 76" aria-hidden>
      <defs>
        <linearGradient id="bpRing">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <circle cx="38" cy="38" r={r} stroke="currentColor" strokeOpacity=".12" strokeWidth="7" fill="none" />
      <circle cx="38" cy="38" r={r} stroke="url(#bpRing)" strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} transform="rotate(-90 38 38)" style={{ transition: "stroke-dashoffset .6s ease" }} />
      <text x="38" y="43" textAnchor="middle" fontSize="16" fontWeight="800" fill="currentColor">
        {p}%
      </text>
    </svg>
  );
}

// --- Courbe : dessinée à la vraie largeur, lissée, avec survol -------------
function Chart({
  ca,
  charges,
  start,
  mode,
  labels,
  t,
  eur,
}: {
  ca: number[];
  charges: number[];
  start: number;
  mode: 0 | 1;
  labels: string[];
  t: typeof FR;
  eur: (n: number) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(700);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 260, L = 52, R = 12, T = 18, B = 30;
  const cum: number[] = [];
  ca.reduce((acc, v, i) => {
    const n = acc + v - charges[i];
    cum.push(n);
    return n;
  }, start);
  const s1 = mode === 0 ? ca : cum;
  const s2 = mode === 0 ? charges : null;
  const vals = [...s1, ...(s2 ?? []), 0];
  const rawMax = Math.max(...vals), rawMin = Math.min(...vals);
  const step = niceStep((rawMax - rawMin) / 4 || 1);
  const max = Math.ceil(rawMax / step) * step || step;
  const min = Math.floor(rawMin / step) * step;
  const X = (i: number) => L + ((W - L - R) * i) / 11;
  const Y = (v: number) => T + (H - T - B) * (1 - (v - min) / (max - min || 1));
  const smooth = (a: number[]) =>
    a
      .map((v, i) => {
        if (!i) return `M${X(0)},${Y(v)}`;
        const x0 = X(i - 1), x1 = X(i), cx = (x0 + x1) / 2;
        return `C${cx},${Y(a[i - 1])} ${cx},${Y(v)} ${x1},${Y(v)}`;
      })
      .join(" ");
  const base = Y(Math.max(min, 0));
  const area = `${smooth(s1)} L${X(11)},${base} L${X(0)},${base} Z`;
  const be = mode === 0 ? ca.findIndex((v, i) => v > charges[i]) : cum.findIndex((v) => v >= 0);
  const grid: number[] = [];
  for (let v = min; v <= max + 0.5; v += step) grid.push(v);
  const short = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k€` : `${Math.round(v)} €`);

  function onMove(clientX: number) {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const i = Math.round(((clientX - r.left - L) / (W - L - R)) * 11);
    setHover(Math.max(0, Math.min(11, i)));
  }

  return (
    <div
      ref={box}
      className="bp-chartbox"
      onMouseMove={(e) => onMove(e.clientX)}
      onMouseLeave={() => setHover(null)}
      onTouchStart={(e) => onMove(e.touches[0].clientX)}
      onTouchMove={(e) => onMove(e.touches[0].clientX)}
      onTouchEnd={() => setTimeout(() => setHover(null), 1500)}
    >
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id="bpFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgb(var(--line-rgb))" stopOpacity=".32" />
            <stop offset="1" stopColor="rgb(var(--line2-rgb))" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="bpStroke" x1="0" x2="1">
            <stop offset="0" stopColor="rgb(var(--line-rgb))" />
            <stop offset="1" stopColor="rgb(var(--line2-rgb))" />
          </linearGradient>
        </defs>
        {grid.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="currentColor" strokeOpacity={v === 0 ? 0.25 : 0.07} strokeDasharray={v === 0 ? "4 4" : undefined} />
            <text x={L - 10} y={Y(v) + 4} fontSize="11" textAnchor="end" fill="currentColor" fillOpacity=".45">
              {short(v)}
            </text>
          </g>
        ))}
        {labels.map((m, i) =>
          W > 560 || i % 2 === 0 ? (
            <text key={i} x={X(i)} y={H - 8} fontSize="11" textAnchor="middle" fill="currentColor" fillOpacity=".45">
              {m}
            </text>
          ) : null
        )}
        <path d={area} fill="url(#bpFill)" />
        <path d={smooth(s1)} fill="none" stroke="url(#bpStroke)" strokeWidth="3" strokeLinecap="round" />
        {s2 && <path d={smooth(s2)} fill="none" stroke="#f59e0b" strokeWidth="2" strokeDasharray="6 5" strokeLinecap="round" />}
        {be >= 0 && (
          <g>
            <line x1={X(be)} x2={X(be)} y1={T} y2={H - B} stroke="#22c55e" strokeOpacity=".5" strokeDasharray="3 4" />
            <circle cx={X(be)} cy={Y(s1[be])} r="5" fill="#22c55e" stroke="var(--panel)" strokeWidth="2" />
            <text x={Math.min(X(be) + 8, W - 150)} y={T + 2} fontSize="11.5" fontWeight="600" fill="#22c55e">
              {mode === 0 ? t.profitable : t.paidBack} · {labels[be]}
            </text>
          </g>
        )}
        {hover !== null && (
          <g>
            <line x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} stroke="currentColor" strokeOpacity=".3" />
            <circle cx={X(hover)} cy={Y(s1[hover])} r="4.5" fill="rgb(var(--line-rgb))" stroke="var(--panel)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="bp-tip" style={{ left: Math.min(W - 180, Math.max(0, X(hover) - 85)) }}>
          <b>
            {labels[hover]} · {t.monthN(hover + 1)}
          </b>
          <span>
            {t.sales} {eur(ca[hover])}
          </span>
          <span>
            {t.costs} {eur(charges[hover])}
          </span>
          <span style={{ color: cum[hover] >= 0 ? "var(--success)" : "var(--warning)" }}>
            {t.cumul} {eur(cum[hover])}
          </span>
        </div>
      )}
    </div>
  );
}

function niceStep(r: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.abs(r) || 1)));
  return [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= r) ?? 10 * p;
}

export function BusinessPlanSpace({
  ideaId,
  projectTitle,
  initialDeep,
  initialPreview,
  bpLevel,
  trial,
  canPdf,
  schema,
  checkins,
  initialNextAt,
  needsUpdate,
  sparkMode,
}: {
  ideaId: string;
  projectTitle: string;
  initialDeep: DeepPlan | null;
  initialPreview: DeepPlanPreview | null;
  bpLevel: number;
  trial: boolean;
  canPdf: boolean;
  schema: SchemaResult | null;
  checkins: CheckinPoint[];
  initialNextAt: string | null;
  needsUpdate: boolean;
  sparkMode: SparkMode;
}) {
  const lang = useSiteLang();
  const en = lang === "en";
  const t = en ? EN : FR;
  const locale = en ? "en-GB" : "fr-FR";
  const eur = (n: number) => `${Math.round(n).toLocaleString(locale).replace(/\u202f|\u00a0/g, " ")} €`;
  const range = (a: number, b: number) => (a === b ? eur(a) : `${eur(a)} – ${eur(b)}`);

  const [deep, setDeep] = useState<DeepPlan | null>(initialDeep);
  const [preview, setPreview] = useState<DeepPlanPreview | null>(initialPreview);
  const [nextAt, setNextAt] = useState<string | null>(initialNextAt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [mode, setMode] = useState<0 | 1>(0);
  const [scen, setScen] = useState(1);
  const [sheet, setSheet] = useState<{ kind: "achat" | "aide"; index: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const started = useRef(false);

  const forecast = bpLevel >= 1 && !!deep?.advanced?.previsionnel?.length;
  const scenarios = bpLevel >= 2;
  const realVsPlan = bpLevel >= 3;

  // Cases des démarches : gardées dans ce navigateur (gratuit, pas de serveur).
  const doneKey = `bp_done_${ideaId}`;
  useEffect(() => {
    try {
      setDone(JSON.parse(localStorage.getItem(doneKey) || "[]"));
    } catch {
      setDone([]);
    }
  }, [doneKey]);
  function toggleDone(i: number) {
    const next = done.includes(i) ? done.filter((x) => x !== i) : [...done, i];
    setDone(next);
    try {
      localStorage.setItem(doneKey, JSON.stringify(next));
    } catch {
      // Navigation privée : la case reste cochée pour cette visite.
    }
  }

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  }

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/plan/deep", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ideaId }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!data.busy) setError(data.error ?? t.failed);
        return;
      }
      if (data.preview) setPreview(data.preview);
      if (data.deep) setDeep(data.deep);
      setNextAt(data.nextAt ?? null);
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  // Préparation automatique : au premier passage, ou si la carte ou les
  // chiffres ont changé et que le délai du forfait est passé.
  useEffect(() => {
    if (started.current || !needsUpdate) return;
    if (trial && preview) return;
    started.current = true;
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- « Et si… » ------------------------------------------------------------
  const chargesBase = deep ? Math.round(sumMid(deep.costing.chargesMensuelles)) : 0;
  const budgetMid = deep ? sumMid(deep.costing.budgetDepart) : 0;
  const [sim, setSim] = useState({ price: 0, volume: 0, fixed: chargesBase, sales: Math.round(chargesBase * 1.3) });
  useEffect(() => {
    setSim({ price: 0, volume: 0, fixed: chargesBase, sales: Math.round(chargesBase * 1.3) });
  }, [chargesBase]);
  const simTouched = sim.price !== 0 || sim.volume !== 0 || sim.fixed !== chargesBase;

  const series = useMemo(() => {
    const prev = deep?.advanced?.previsionnel ?? [];
    if (!prev.length) return null;
    const k = scenarios ? [0.75, 1, 1.3][scen] : 1;
    const pk = 1 + sim.price / 100;
    const vk = 1 + sim.volume / 100;
    const ca = prev.map((m) => m.ca * k * pk * vk);
    const charges = prev.map((m) => Math.max(0, m.charges + (sim.fixed - chargesBase)));
    return { ca, charges };
  }, [deep, scen, scenarios, sim, chargesBase]);

  const startCash = (deep?.advanced?.apport ?? 0) - budgetMid;
  const labels = useMemo(() => {
    const base = deep ? new Date(deep.generatedAt) : new Date();
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(base.getFullYear(), base.getMonth() + 1 + i, 1);
      return d.toLocaleDateString(locale, { month: "short" }).replace(".", "");
    });
  }, [deep, locale]);

  // Chiffres du haut et phrase du simulateur.
  let year = 0, profit = 0, monthlyLeft = 0, payback: number | null = null;
  if (series) {
    year = series.ca.reduce((a, b) => a + b, 0);
    profit = series.ca.reduce((a, v, i) => a + v - series.charges[i], 0);
    monthlyLeft = profit / 12;
    let c = -budgetMid;
    for (let i = 0; i < 12; i++) {
      c += series.ca[i] - series.charges[i];
      if (c >= 0 && payback === null) payback = i + 1;
    }
  } else if (deep) {
    monthlyLeft = sim.sales - sim.fixed;
    profit = monthlyLeft * 12;
    year = sim.sales * 12;
    payback = monthlyLeft > 0 ? Math.ceil(budgetMid / monthlyLeft) : null;
    if (payback !== null && payback > 36) payback = null;
  }

  // Prévu et réel : le dernier mois déclaré face au mois correspondant.
  const real = useMemo(() => {
    if (!realVsPlan || !deep?.advanced || !checkins.length) return null;
    const last = checkins[checkins.length - 1];
    const first = new Date(checkins[0].at);
    const at = new Date(last.at);
    const idx = Math.max(0, Math.min(11, (at.getFullYear() - first.getFullYear()) * 12 + at.getMonth() - first.getMonth()));
    const planned = deep.advanced.previsionnel[idx]?.ca ?? 0;
    if (planned <= 0) return null;
    const diff = Math.round(((last.revenue - planned) / planned) * 100);
    return { revenue: last.revenue, planned, diff };
  }, [realVsPlan, deep, checkins]);

  const steps = deep?.basics?.demarches ?? deep?.advanced?.demarches ?? [];
  const ready = deep
    ? Math.min(100, Math.round(40 + (steps.length ? (done.length / steps.length) * 40 : 0) + (checkins.length ? 20 : 0)))
    : 0;

  const tabs = forecast ? [0, 1, 2, 3] : [0, 2, 3];

  // --- Essai gratuit (23/12) : les postes tirés des fiches du plan, sans IA,
  // montants floutés ; puis ce que chaque forfait ajoute et les forfaits.
  if (trial) {
    const kpis = [t.trialBudget, t.trialCharges, t.trialBreakEven, t.trialLeft];
    return (
      <div className="bp-wrap">
        <Styles />
        <div className="bp-k">{t.kicker}</div>
        <h1 className="bp-h1">{projectTitle}</h1>
        <p className="bp-p" style={{ marginTop: 6 }}>{t.trialText}</p>
        <div className="bp-tk">
          {kpis.map((k) => (
            <div key={k} className="bp-card bp-tk-i">
              <span>{k}</span>
              <b className="bp-blur" aria-hidden>00 000 €</b>
            </div>
          ))}
        </div>
        {preview && (
          <section className="bp-card">
            <h2 className="bp-h2">{t.trialBudget}</h2>
            <p className="bp-p" style={{ marginTop: 4 }}>{t.trialFrom}</p>
            {preview.budgetPostes.map((p) => (
              <div key={p} className="bp-trial-row">
                <span>{p}</span>
                <b className="bp-blur" aria-hidden>0 000 €</b>
              </div>
            ))}
            <h2 className="bp-h2" style={{ marginTop: 22 }}>{t.trialCharges}</h2>
            {preview.chargesPostes.map((p) => (
              <div key={p} className="bp-trial-row">
                <span>{p}</span>
                <b className="bp-blur" aria-hidden>000 €</b>
              </div>
            ))}
          </section>
        )}
        <TrialUpsell page="plan" />
      </div>
    );
  }

  if (!deep) {
    return (
      <div className="bp-wrap">
        <Styles />
        <div className="bp-k">{t.kicker}</div>
        <h1 className="bp-h1">{projectTitle}</h1>
        <section className="bp-card">
          {error ? (
            <>
              <p className="bp-err">{error}</p>
              <button className="bp-b main" style={{ marginTop: 12 }} onClick={generate}>{t.retry}</button>
            </>
          ) : (
            <Loading t={t} />
          )}
        </section>
      </div>
    );
  }

  const budget = sumRange(deep.costing.budgetDepart);
  const charges = sumRange(deep.costing.chargesMensuelles);
  const aides = deep.basics?.aides ?? [];
  const statut = deep.basics?.statut ?? deep.advanced?.statut;
  const hyp = [...deep.costing.hypotheses, ...(deep.advanced?.hypothesesPrevisionnel ?? [])];
  const dateFmt = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long" });

  const simBlock = (
    <section className="bp-card">
      <div className="bp-ch">
        <h2 className="bp-h2">{t.simTitle}</h2>
        {simTouched && (
          <button className="bp-link" onClick={() => setSim({ price: 0, volume: 0, fixed: chargesBase, sales: Math.round(chargesBase * 1.3) })}>
            {t.reset}
          </button>
        )}
      </div>
      <p className="bp-p bp-small">{t.simHint}</p>
      <div className="bp-sim">
        {series ? (
          <>
            <Slider label={t.price} value={`${sim.price > 0 ? "+" : ""}${sim.price} %`} min={-30} max={50} step={5} v={sim.price} on={(v) => setSim({ ...sim, price: v })} />
            <Slider label={t.volume} value={`${sim.volume > 0 ? "+" : ""}${sim.volume} %`} min={-50} max={100} step={5} v={sim.volume} on={(v) => setSim({ ...sim, volume: v })} />
          </>
        ) : (
          <Slider label={t.salesMonth} value={eur(sim.sales)} min={0} max={Math.max(500, chargesBase * 4)} step={50} v={sim.sales} on={(v) => setSim({ ...sim, sales: v })} />
        )}
        <Slider label={t.fixed} value={eur(sim.fixed)} min={0} max={Math.max(300, chargesBase * 3)} step={10} v={sim.fixed} on={(v) => setSim({ ...sim, fixed: v })} />
      </div>
      <div className={`bp-result ${monthlyLeft >= 0 ? "good" : "bad"}`}>
        {monthlyLeft >= 0 ? t.simResult(eur(monthlyLeft), eur(monthlyLeft * 12)) : t.simLoss(eur(-monthlyLeft))}{" "}
        {payback !== null ? t.payback(payback) : t.noPayback}
      </div>
    </section>
  );

  return (
    <div className="bp-wrap">
      <Styles />
      <div className="bp-hero">
        <div>
          <div className="bp-k">{t.kicker}</div>
          <h1 className="bp-h1">{projectTitle}</h1>
          {deep.basics?.pitch && <p className="bp-sub">{deep.basics.pitch}</p>}
          <div className="bp-meta">
            {busy ? (
              <span className="bp-pill live">{t.updating}</span>
            ) : (
              <span className="bp-pill">{t.updatedOn(dateFmt(deep.generatedAt))}</span>
            )}
            <span className="bp-pill">{nextAt ? t.nextOn(dateFmt(nextAt)) : t.upToDate}</span>
          </div>
        </div>
        <div className="bp-ready">
          <Ring p={ready} />
          <div>
            <b>{t.ready(ready)}</b>
            <p>{t.readyHint}</p>
          </div>
        </div>
      </div>

      <div className="bp-kpis">
        <div className="bp-kpi"><span>{t.launch}</span><b>{range(budget.min, budget.max)}</b></div>
        <div className="bp-kpi"><span>{t.monthly}</span><b>{range(charges.min, charges.max)}</b></div>
        {series ? (
          <div className="bp-kpi"><span>{t.year}</span><b>{eur(year)}</b></div>
        ) : (
          <div className="bp-kpi"><span>{t.breakEvenSales}</span><b>{eur(sim.fixed)} <small>{t.perMonth}</small></b></div>
        )}
        <div className="bp-kpi"><span>{t.left}</span><b style={{ color: profit >= 0 ? "var(--success)" : "var(--warning)" }}>{eur(profit)}</b></div>
      </div>

      <div className="bp-tabs" role="tablist">
        {tabs.map((i) => (
          <button key={i} role="tab" className={tab === i ? "on" : ""} onClick={() => setTab(i)}>
            {t.tabs[i]}
            {i === 2 && aides.length > 0 && <i>{aides.length}</i>}
            {i === 3 && steps.length > 0 && <i>{done.length}/{steps.length}</i>}
          </button>
        ))}
      </div>

      {tab === 0 && (
        <>
          <section className="bp-card">
            <div className="bp-ch"><h2 className="bp-h2">{t.launch}</h2><small>{t.launchHint}</small></div>
            {deep.costing.budgetDepart.map((l, i) => (
              <button key={i} className="bp-item" onClick={() => setSheet({ kind: "achat", index: i })}>
                <span className="bp-ico"><Icon k="box" /></span>
                <span className="bp-t">
                  <b>{l.poste}{l.spark && <span className="bp-tag spark">{t.sparkCan}</span>}</b>
                  <small>{l.ou || l.note}</small>
                </span>
                <span className="bp-v">
                  <b>{range(l.min, l.max)}</b>
                  {l.best && <small>{l.best}</small>}
                </span>
              </button>
            ))}
            <div className="bp-total"><span>{t.total}</span><span>{range(budget.min, budget.max)}</span></div>
          </section>
          <section className="bp-card">
            <div className="bp-ch"><h2 className="bp-h2">{t.monthly}</h2><small>{t.chargesHint}</small></div>
            {deep.costing.chargesMensuelles.map((l, i) => (
              <div key={i} className="bp-row">
                <span>{l.poste}{l.note && <small>{l.note}</small>}</span>
                <b>{range(l.min, l.max)}</b>
              </div>
            ))}
            <div className="bp-total"><span>{t.total}</span><span>{range(charges.min, charges.max)}</span></div>
          </section>
          <section className="bp-card">
            <h2 className="bp-h2">{t.breakEven}</h2>
            <p className="bp-p" style={{ marginTop: 8 }}>{deep.costing.seuilRentabilite}</p>
          </section>
          {!series && simBlock}
        </>
      )}

      {tab === 1 && series && (
        <>
          <section className="bp-card">
            <div className="bp-ch">
              <h2 className="bp-h2">{t.forecast}</h2>
              <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className="bp-seg">
                  {[t.byMonth, t.cumul].map((n, i) => (
                    <button key={n} className={mode === i ? "on" : ""} onClick={() => setMode(i as 0 | 1)}>{n}</button>
                  ))}
                </span>
                {scenarios && (
                  <span className="bp-seg">
                    {t.scen.map((n, i) => (
                      <button key={n} className={scen === i ? "on" : ""} onClick={() => setScen(i)}>{n}</button>
                    ))}
                  </span>
                )}
              </span>
            </div>
            <Chart ca={series.ca} charges={series.charges} start={startCash} mode={mode} labels={labels} t={t} eur={eur} />
            <div className="bp-legend">
              <span><i style={{ background: "linear-gradient(90deg,#22d3ee,#a855f7)" }} />{mode === 0 ? t.sales : t.cumulLeft}</span>
              {mode === 0 && <span><i style={{ background: "#f59e0b" }} />{t.costs}</span>}
              <span><i style={{ background: "#22c55e" }} />{mode === 0 ? t.profitable : t.paidBack}</span>
            </div>
          </section>
          {simBlock}
          {realVsPlan && (
            <section className="bp-card">
              <div className="bp-ch"><h2 className="bp-h2">{t.real}</h2><small>{t.realHint}</small></div>
              {real ? (
                <p className="bp-p">
                  {t.realLine(eur(real.revenue), eur(real.planned), `${real.diff > 0 ? "+" : ""}${real.diff} %`)} {real.diff >= 0 ? t.realGood : t.realBad}
                </p>
              ) : (
                <p className="bp-p">{t.realNone}</p>
              )}
            </section>
          )}
          <section className="bp-card">
            <h2 className="bp-h2">{t.hyp}</h2>
            <ul className="bp-ul">{hyp.map((h, i) => <li key={i}>{h}</li>)}</ul>
          </section>
        </>
      )}

      {tab === 2 && (
        <section className="bp-card">
          <div className="bp-ch"><h2 className="bp-h2">{t.aidsTitle}</h2><small>{bpLevel >= 3 ? t.aidsLocal : t.aidsMain}</small></div>
          {aides.length === 0 && <p className="bp-p">{t.aidsNone}</p>}
          {aides.map((a, i) => (
            <button key={i} className="bp-item" onClick={() => setSheet({ kind: "aide", index: i })}>
              <span className="bp-ico"><Icon k={i % 2 ? "hand" : "euro"} /></span>
              <span className="bp-t">
                <b>
                  {a.nom}
                  {a.portee !== "national" && <span className="bp-tag">{t.local[a.portee]}</span>}
                  {a.spark && sparkMode !== "none" && <span className="bp-tag spark">{t.sparkCan}</span>}
                </b>
                <small>{a.resume}</small>
              </span>
              <span className="bp-v"><b>{a.montant}</b></span>
            </button>
          ))}
        </section>
      )}

      {tab === 3 && (
        <>
          {statut?.conseille && (
            <section className="bp-card">
              <div className="bp-ch"><h2 className="bp-h2">{t.status}</h2><small>{t.statusHint}</small></div>
              <div className="bp-best">
                <b>{statut.conseille}</b><span className="bp-tag best">{t.advised}</span>
                <p className="bp-p" style={{ marginTop: 6 }}>{statut.pourquoi}</p>
              </div>
              {statut.comparaison.length > 0 && (
                <div className="bp-status">
                  {statut.comparaison.map((c) => (
                    <div key={c.statut} className="bp-st">
                      <b>{c.statut}</b>
                      <p><span>{t.pros}</span> {c.pour}</p>
                      <p><span>{t.cons}</span> {c.contre}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
          <section className="bp-card">
            <div className="bp-ch"><h2 className="bp-h2">{t.steps}</h2><small>{t.stepsHint}</small></div>
            {steps.map((s, i) => (
              <button key={i} className={`bp-item${done.includes(i) ? " done" : ""}`} onClick={() => toggleDone(i)}>
                <span className="bp-chk">{done.includes(i) && <Icon k="check" size={12} />}</span>
                <span className="bp-t">
                  <b>{s.etape}</b>
                  <small>{[s.delai, s.cout, s.ou].filter(Boolean).join(" · ")}</small>
                </span>
              </button>
            ))}
          </section>
        </>
      )}

      {error && <p className="bp-err" style={{ textAlign: "center" }}>{error}</p>}

      <div className="bp-dock">
        {canPdf && schema && (
          <button className="main" onClick={() => exportSchemaPdf(schema, en)} title={t.pdf}>
            <Icon k="down" size={14} /><span>{t.pdf}</span>
          </button>
        )}
        <ShareDock ideaId={ideaId} label={t.share} copied={t.copied} onDone={flash} />
        <Link href={`/dashboard/ai?idea=${encodeURIComponent(ideaId)}`} prefetch={false} title={t.talk}>
          <Icon k="chat" size={14} /><span>{t.talk}</span>
        </Link>
      </div>

      {sheet && (
        <Sheet
          deep={deep}
          sheet={sheet}
          ideaId={ideaId}
          t={t}
          eur={eur}
          range={range}
          sparkMode={sparkMode}
          onClose={() => setSheet(null)}
          onToast={flash}
        />
      )}
      {toast && <div className="bp-toast">{toast}</div>}
    </div>
  );
}

function Loading({ t }: { t: typeof FR }) {
  return (
    <div className="bp-loading">
      <span className="bp-dot" />
      <div>
        <b>{t.preparing}</b>
        <p className="bp-p bp-small">{t.preparingHint}</p>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, v, on }: { label: string; value: string; min: number; max: number; step: number; v: number; on: (v: number) => void }) {
  return (
    <label className="bp-sl">
      <span>{label} <b>{value}</b></span>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} />
    </label>
  );
}

function ShareDock({ ideaId, label, copied, onDone }: { ideaId: string; label: string; copied: string; onDone: (m: string) => void }) {
  async function share() {
    try {
      const res = await fetch("/api/ideas/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ideaId }) });
      const data = await res.json();
      if (!res.ok || !data.shareToken) return;
      const url = `${window.location.origin}/share/${data.shareToken}`;
      if (navigator.share) {
        await navigator.share({ url }).catch(() => undefined);
        return;
      }
      await navigator.clipboard.writeText(url);
      onDone(copied);
    } catch {
      // Rien : le bouton peut être retouché.
    }
  }
  return (
    <button onClick={share} title={label}>
      <Icon k="share" size={14} /><span>{label}</span>
    </button>
  );
}

function LinkList({ links }: { links: { name: string; desc: string; url: string }[] }) {
  return (
    <>
      {links.map((l) => {
        let host = l.url;
        try {
          host = new URL(l.url).hostname.replace(/^www\./, "");
        } catch {
          // garde l'adresse telle quelle
        }
        return (
          <a key={l.url} className="bp-lk" href={l.url} target="_blank" rel="noopener noreferrer">
            <span><b>{l.name}</b>{l.desc && <span>{l.desc}</span>}</span>
            <i>{host} ↗</i>
          </a>
        );
      })}
    </>
  );
}

function Sheet({
  deep,
  sheet,
  ideaId,
  t,
  eur,
  range,
  sparkMode,
  onClose,
  onToast,
}: {
  deep: DeepPlan;
  sheet: { kind: "achat" | "aide"; index: number };
  ideaId: string;
  t: typeof FR;
  eur: (n: number) => string;
  range: (a: number, b: number) => string;
  sparkMode: SparkMode;
  onClose: () => void;
  onToast: (m: string) => void;
}) {
  const [state, setState] = useState<"idle" | "adding" | "working">("idle");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const line: MoneyLine | undefined = sheet.kind === "achat" ? deep.costing.budgetDepart[sheet.index] : undefined;
  const aid: Aid | undefined = sheet.kind === "aide" ? deep.basics?.aides[sheet.index] : undefined;
  const sparkText = line?.spark || aid?.spark || "";
  const canSpark = !!sparkText && sparkMode !== "none";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function addAction(): Promise<string | null> {
    const res = await fetch("/api/plan/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId, kind: sheet.kind, index: sheet.index }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.questId) {
      setMsg(data.error ?? t.failed);
      return null;
    }
    return data.questId as string;
  }

  async function onAdd() {
    setState("adding");
    setMsg(null);
    const id = await addAction();
    setState("idle");
    if (id) {
      onToast(t.added);
      onClose();
    }
  }

  async function onSpark() {
    setState("working");
    setMsg(null);
    const id = await addAction();
    if (!id) {
      setState("idle");
      return;
    }
    try {
      const res = await fetch("/api/actions/spark", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ questId: id }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.result) setResult(data.result);
      else if (data.busy) setMsg(t.sparkWorking);
      else setMsg(data.error ?? t.failed);
    } catch {
      setMsg(t.failed);
    } finally {
      setState("idle");
    }
  }

  return (
    <div className="bp-veil" onClick={onClose}>
      <div className="bp-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="bp-sh">
          {line && (
            <>
              <div className="bp-k">{t.launch}</div>
              <h3>{line.poste}</h3>
              {line.note && <p className="bp-p">{line.note}</p>}
              <div className="bp-big">
                <div><b>{range(line.min, line.max)}</b><span>{t.budget}</span></div>
                {line.best && <div><b>{line.best}</b><span>{t.bestFound}</span></div>}
              </div>
              {line.bestWhy && <div className="bp-note"><b>{t.bestNote}</b> · {line.bestWhy}</div>}
              {!!line.how?.length && (
                <div className="bp-blk"><div className="bp-h4">{t.how}</div><ol className="bp-ol">{line.how.map((h, i) => <li key={i}>{h}</li>)}</ol></div>
              )}
              {!!line.links?.length && (
                <div className="bp-blk"><div className="bp-h4">{t.where}</div><LinkList links={line.links} /></div>
              )}
            </>
          )}
          {aid && (
            <>
              <div className="bp-k">{t.local[aid.portee]}</div>
              <h3>{aid.nom}</h3>
              <p className="bp-p">{aid.resume}</p>
              <div className="bp-big">
                {aid.montant && <div><b>{aid.montant}</b><span>{t.canGet}</span></div>}
                {aid.qui && <div><b>{aid.qui}</b><span>{t.giver}</span></div>}
              </div>
              {aid.pourQui && <div className="bp-blk"><div className="bp-h4">{t.forWho}</div><p className="bp-p">{aid.pourQui}</p></div>}
              {!!aid.how.length && (
                <div className="bp-blk"><div className="bp-h4">{t.howWorks}</div><ol className="bp-ol">{aid.how.map((h, i) => <li key={i}>{h}</li>)}</ol></div>
              )}
              {aid.exemple && <div className="bp-blk"><div className="bp-h4">{t.example}</div><p className="bp-p">{aid.exemple}</p></div>}
              {!!aid.links.length && (
                <div className="bp-blk"><div className="bp-h4">{t.whereGo}</div><LinkList links={aid.links} /></div>
              )}
            </>
          )}
          {result && (
            <div className="bp-blk">
              <div className="bp-h4">{t.sparkDone}</div>
              <p className="bp-p">{result.summary}</p>
              {result.items.length > 0 && (
                <LinkList links={result.items.filter((x) => x.url).map((x) => ({ name: x.title, desc: x.sub, url: x.url }))} />
              )}
              {result.next && <p className="bp-p" style={{ marginTop: 8 }}><b>{t.next}</b> · {result.next}</p>}
            </div>
          )}
          {msg && <p className="bp-err">{msg}</p>}
        </div>
        <div className="bp-ft">
          {result ? (
            <Link href={`/dashboard/quests?idea=${encodeURIComponent(ideaId)}`} prefetch={false} className="bp-b main" style={{ textAlign: "center", textDecoration: "none" }}>
              {t.seeActions}
            </Link>
          ) : (
            <>
              <button className="bp-b main" disabled={state !== "idle"} onClick={onAdd}>{t.add}</button>
              {canSpark && (
                <button className="bp-b" disabled={state !== "idle"} onClick={onSpark}>
                  {state === "working" ? t.sparkWorking : t.sparkDo}
                </button>
              )}
              {canSpark && (
                <div className="bp-cost">
                  {sparkText} · {sparkMode === "gift" ? t.sparkGift : t.sparkCost} · <TokenMeter variant="inline" />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Styles() {
  return (
    <style>{`
.bp-wrap{max-width:880px;margin:0 auto;padding:76px 18px 110px;color:var(--text)}
.bp-k{font-size:11.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.bp-h1{font-size:30px;letter-spacing:-.02em;margin-top:6px;line-height:1.15}
.bp-h2{font-size:17px;letter-spacing:-.01em}
.bp-h4{font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);font-weight:600;margin-bottom:8px}
.bp-sub{color:var(--text-soft,var(--text));font-size:15px;line-height:1.55;margin-top:8px}
.bp-p{font-size:14.5px;line-height:1.6;color:var(--text-soft,var(--text))}
.bp-small{font-size:13px;color:var(--muted)}
.bp-meta{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
.bp-pill{font-size:12px;color:var(--muted);border:1px solid var(--border);border-radius:999px;padding:3px 10px}
.bp-pill.live{color:var(--line);border-color:rgba(var(--line-rgb),.45)}
.bp-pill.live::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--line);margin-right:6px;vertical-align:1px;animation:bppulse 1.2s infinite}
@keyframes bppulse{50%{opacity:.25}}
.bp-hero{display:grid;grid-template-columns:1.3fr 1fr;gap:16px;align-items:stretch}
.bp-ready{background:linear-gradient(135deg,rgba(var(--line-rgb),.14),rgba(var(--line2-rgb),.12)),var(--panel);border:1px solid var(--border);border-radius:22px;padding:16px 18px;display:flex;gap:16px;align-items:center}
.bp-ring{width:76px;height:76px;flex:none}
.bp-ready b{font-size:15px}.bp-ready p{font-size:13px;color:var(--muted);margin-top:4px;line-height:1.45}
.bp-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px}
.bp-kpi{background:var(--panel);border:1px solid var(--border);border-radius:18px;padding:13px 14px}
.bp-kpi span{font-size:12px;color:var(--muted)}
.bp-kpi b{display:block;font-size:19px;margin-top:4px;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.bp-kpi small{font-size:12px;font-weight:400;color:var(--muted)}
.bp-tabs{position:sticky;top:60px;z-index:20;display:flex;gap:4px;margin:22px 0 14px;padding:4px;background:rgba(var(--panel-rgb),.85);backdrop-filter:blur(16px);border:1px solid var(--border);border-radius:14px;overflow-x:auto}
.bp-tabs button{flex:1;white-space:nowrap;font-size:13.5px;font-weight:600;padding:9px 12px;border-radius:10px;color:var(--muted);background:none;border:none;cursor:pointer;font-family:inherit}
.bp-tabs button.on{background:var(--text);color:var(--bg)}
.bp-tabs i{font-style:normal;font-size:11px;margin-left:5px;opacity:.7}
.bp-card{background:var(--panel);border:1px solid var(--border);border-radius:22px;padding:18px;margin-bottom:12px}
.bp-ch{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:10px;flex-wrap:wrap}
.bp-ch small{font-size:12.5px;color:var(--muted)}
.bp-link{background:none;border:none;color:var(--line);font-size:12.5px;cursor:pointer;font-family:inherit}
.bp-item{display:flex;gap:12px;align-items:center;padding:12px;border-radius:14px;border:1px solid var(--border);background:var(--surface-subtle);margin-top:8px;cursor:pointer;text-align:left;width:100%;color:inherit;font-family:inherit;transition:border-color .2s,transform .2s}
.bp-item:hover{border-color:rgba(var(--line-rgb),.45);transform:translateY(-1px)}
.bp-ico{width:36px;height:36px;border-radius:11px;background:rgba(var(--tint-rgb),.05);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;flex:none;color:var(--text-soft,var(--text))}
.bp-t{flex:1;min-width:0}.bp-t b{font-size:14.5px;display:block}.bp-t small{font-size:12.5px;color:var(--muted);display:block;margin-top:2px}
.bp-v{text-align:right;white-space:nowrap}.bp-v b{font-size:14.5px;font-variant-numeric:tabular-nums}.bp-v small{display:block;font-size:11.5px;color:var(--success);margin-top:2px}
.bp-tag{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:999px;border:1px solid var(--border);color:var(--muted);margin-left:6px;vertical-align:1px;white-space:nowrap}
.bp-tag.best{background:rgba(var(--success-rgb),.12);border-color:rgba(var(--success-rgb),.4);color:var(--success)}
.bp-tag.spark{background:rgba(var(--line-rgb),.1);border-color:rgba(var(--line-rgb),.4);color:var(--line)}
.bp-row{display:flex;justify-content:space-between;gap:12px;padding:10px 4px;border-top:1px solid var(--border);font-size:14px}
.bp-row:first-of-type{border-top:none}.bp-row small{display:block;font-size:12px;color:var(--muted);margin-top:2px}.bp-row b{white-space:nowrap;font-variant-numeric:tabular-nums}
.bp-total{display:flex;justify-content:space-between;padding:12px 4px 0;font-weight:700;font-size:15px;font-variant-numeric:tabular-nums}
.bp-chartbox{position:relative;width:100%;touch-action:pan-y}
.bp-tip{position:absolute;top:0;pointer-events:none;background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:8px 10px;font-size:12.5px;box-shadow:0 10px 30px rgba(0,0,0,.3);display:flex;flex-direction:column;gap:2px;min-width:170px}
.bp-seg{display:inline-flex;padding:3px;border:1px solid var(--border);border-radius:10px;background:var(--surface-subtle)}
.bp-seg button{font-size:12.5px;font-weight:600;padding:5px 10px;border-radius:7px;color:var(--muted);background:none;border:none;cursor:pointer;font-family:inherit}
.bp-seg button.on{background:var(--text);color:var(--bg)}
.bp-legend{display:flex;gap:14px;font-size:12.5px;color:var(--muted);margin-top:6px;flex-wrap:wrap}
.bp-legend i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:6px;vertical-align:3px}
.bp-sim{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-top:12px}
.bp-sl span{font-size:12.5px;color:var(--muted);display:flex;justify-content:space-between}.bp-sl b{color:var(--text);font-size:13.5px}
.bp-sl input{width:100%;accent-color:var(--line);margin-top:8px}
.bp-result{margin-top:14px;padding:11px 13px;border-radius:12px;font-size:14px;line-height:1.5}
.bp-result.good{background:rgba(var(--success-rgb),.08);border:1px solid rgba(var(--success-rgb),.3)}
.bp-result.bad{background:rgba(var(--warning-rgb),.08);border:1px solid rgba(var(--warning-rgb),.3)}
.bp-ul{margin:8px 0 0 18px;font-size:14px;line-height:1.6;color:var(--text-soft,var(--text))}
.bp-best{border:1px solid rgba(var(--line-rgb),.5);background:rgba(var(--line-rgb),.06);border-radius:14px;padding:12px}
.bp-best b{font-size:15px}
.bp-status{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin-top:8px}
.bp-st{border:1px solid var(--border);border-radius:14px;padding:12px;background:var(--surface-subtle)}
.bp-st b{font-size:14.5px}.bp-st p{font-size:12.5px;color:var(--muted);margin-top:6px;line-height:1.5}.bp-st p span{color:var(--text);font-weight:600}
.bp-chk{width:22px;height:22px;border-radius:50%;border:1.6px solid var(--border);flex:none;display:flex;align-items:center;justify-content:center}
.bp-item.done .bp-chk{background:var(--success);border-color:var(--success);color:#05070a}
.bp-item.done .bp-t b{text-decoration:line-through;color:var(--muted)}
.bp-dock{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:30;display:flex;gap:6px;background:rgba(var(--panel-rgb),.88);backdrop-filter:blur(16px);border:1px solid var(--border);border-radius:16px;padding:6px}
.bp-dock button,.bp-dock a{height:36px;padding:0 13px;border-radius:11px;font-size:13.5px;font-weight:600;display:flex;align-items:center;gap:7px;color:var(--text-soft,var(--text));background:none;border:none;cursor:pointer;text-decoration:none;font-family:inherit;white-space:nowrap}
.bp-dock button:hover,.bp-dock a:hover{background:var(--surface-subtle)}
.bp-dock .main{background:var(--text);color:var(--bg)}
.bp-veil{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.42);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px}
.bp-sheet{width:min(580px,100%);max-height:88vh;display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--border);border-radius:26px;overflow:hidden;animation:bppop .25s cubic-bezier(.2,.9,.3,1.15)}
@keyframes bppop{from{transform:scale(.95);opacity:.4}}
.bp-sh{overflow-y:auto;padding:22px 22px 8px}
.bp-sh h3{font-size:22px;line-height:1.25;margin:6px 0;letter-spacing:-.01em}
.bp-big{display:flex;gap:8px;margin:14px 0 4px;flex-wrap:wrap}
.bp-big div{flex:1;min-width:130px;background:var(--surface-subtle);border:1px solid var(--border);border-radius:14px;padding:10px 12px}
.bp-big b{display:block;font-size:17px}.bp-big span{font-size:12px;color:var(--muted)}
.bp-note{font-size:13px;line-height:1.5;color:var(--text-soft,var(--text));background:rgba(var(--success-rgb),.08);border:1px solid rgba(var(--success-rgb),.3);border-radius:12px;padding:10px 12px;margin-top:10px}
.bp-blk{padding:14px 0;border-bottom:1px solid var(--border)}.bp-blk:last-child{border:none}
.bp-ol{list-style:none;counter-reset:s}
.bp-ol li{counter-increment:s;display:flex;gap:10px;font-size:14.5px;line-height:1.5;color:var(--text-soft,var(--text));padding:4px 0}
.bp-ol li::before{content:counter(s);flex:none;width:20px;height:20px;border-radius:50%;background:var(--surface-subtle);border:1px solid var(--border);font-size:11.5px;font-weight:700;display:flex;align-items:center;justify-content:center;color:var(--text);margin-top:1px}
.bp-lk{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--border);color:inherit;text-decoration:none}
.bp-lk:first-of-type{border-top:none}
.bp-lk b{font-size:14px}.bp-lk span span{display:block;font-size:12.5px;color:var(--muted);margin-top:1px}.bp-lk i{font-style:normal;font-size:12px;color:var(--muted);white-space:nowrap}
.bp-ft{padding:12px 22px 16px;border-top:1px solid var(--border);display:flex;gap:8px;flex-wrap:wrap}
.bp-b{flex:1;border:1px solid var(--border);background:var(--surface-subtle);border-radius:12px;padding:11px;font-size:14.5px;font-weight:600;white-space:nowrap;color:var(--text);cursor:pointer;font-family:inherit}
.bp-b.main{background:var(--text);color:var(--bg);border-color:var(--text)}
.bp-b:disabled{opacity:.6;cursor:default}
.bp-cost{width:100%;text-align:center;font-size:12px;color:var(--muted)}
.bp-err{color:var(--danger-text,#ef4444);font-size:13.5px;margin-top:10px}
.bp-toast{position:fixed;top:18px;left:50%;transform:translateX(-50%);background:var(--text);color:var(--bg);padding:9px 16px;border-radius:12px;font-size:13.5px;z-index:99}
.bp-loading{display:flex;gap:14px;align-items:center;padding:8px 0}
.bp-dot{width:14px;height:14px;border-radius:50%;background:linear-gradient(135deg,#22d3ee,#a855f7);animation:bppulse 1.2s infinite;flex:none}
.bp-trial{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:14px}
.bp-tk{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:18px 0}
.bp-tk-i{display:grid;gap:8px;padding:14px 16px}.bp-tk-i span{font-size:12.5px;color:var(--muted)}.bp-tk-i b{font-size:20px}
@media(max-width:700px){.bp-tk{grid-template-columns:1fr 1fr}}
.bp-blur{filter:blur(6px);user-select:none;opacity:.8}
.bp-trial-row{display:flex;justify-content:space-between;gap:12px;align-items:center;font-size:14px;padding:11px 0;border-top:1px solid var(--border)}
.bp-trial-i{font-size:14px;padding:8px 0;border-top:1px solid var(--border);color:var(--text-soft,var(--text))}
@media(max-width:700px){.bp-hero{grid-template-columns:1fr}.bp-kpis{grid-template-columns:1fr 1fr}.bp-h1{font-size:25px}.bp-veil{align-items:flex-end;padding:0}.bp-sheet{border-radius:22px 22px 0 0;width:100%;max-height:92vh}.bp-dock span{display:none}.bp-trial{grid-template-columns:1fr}}
`}</style>
  );
}
