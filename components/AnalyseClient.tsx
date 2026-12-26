"use client";

import { TrialUpsell } from "./TrialUpsell";
import { useSiteLang } from "./LangProvider";
import { useCallback, useEffect, useId, useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buildAnalyticsSeries, type Period } from "@/lib/analytics";
import {
  LEVEL_NAMES,
  SECTION_DEFS,
  verdictFor,
  type AnalysisLevel,
  type AnalysisV2,
  type Point,
  type Section,
  type Source,
  type UsefulLink,
} from "@/lib/analysis-types";

// Page Analyse (format 2, 19/12, maquette validée par Raphaël) :
// en-tête avec la note, atouts et freins, priorité de la semaine, chiffres
// (courbes qu'on agrandit en touchant), tests à faire avant d'investir, et
// « Ton projet en profondeur ». Tout ce qui s'ouvre (panneau, analyse
// complète, courbe agrandie, check-in) se ferme en touchant à côté.

type QuestIn = { completedAt: string; track: "marketing" | "technique" };
type CheckInIn = { createdAt: string; clients: number; revenue: number; audience: number };
type Track = "marketing" | "technique";

const SECTION_TRACK: Record<string, Track> = {
  marche: "marketing",
  clients: "marketing",
  probleme: "technique",
  unique: "marketing",
  argent: "technique",
  budget: "technique",
  acquisition: "marketing",
  demarches: "technique",
  occasions: "marketing",
};

function sparkHref(ideaId: string, q: string): string {
  return `/dashboard/ai?idea=${encodeURIComponent(ideaId)}&q=${encodeURIComponent(q.slice(0, 400))}`;
}

function fmt(n: number, unit = "", en?: boolean): string {
  return `${Math.round(n).toLocaleString(en ? "en-GB" : "fr-FR")}${unit}`;
}

function niceMax(m: number): number {
  if (m <= 0) return 1;
  for (const v of [1, 2, 5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000]) if (m <= v) return v;
  const p = Math.pow(10, Math.floor(Math.log10(m)));
  return Math.ceil(m / p) * p;
}

// Courbe lissée sans dépasser les points (pas de creux sous zéro).
function smooth(p: [number, number][]): string {
  if (p.length === 0) return "";
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i];
    const b = p[i];
    const c = p[i + 1];
    const e = p[i + 2] ?? c;
    const lo = Math.min(b[1], c[1]);
    const hi = Math.max(b[1], c[1]);
    const cl = (v: number) => Math.max(lo, Math.min(hi, v));
    d += ` C${b[0] + (c[0] - a[0]) / 6},${cl(b[1] + (c[1] - a[1]) / 6)} ${c[0] - (e[0] - b[0]) / 6},${cl(c[1] - (e[1] - b[1]) / 6)} ${c[0]},${c[1]}`;
  }
  return d;
}

function diffs(cumul: number[]): number[] {
  return cumul.map((v, i) => (i === 0 ? 0 : Math.max(0, v - cumul[i - 1])));
}

// --- icônes (un seul trait, une seule couleur) ---------------------------------
const ICONS: Record<string, ReactNode> = {
  market: <path d="M3 15V9M8 15V5M13 15V11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  people: (
    <>
      <circle cx="8" cy="6" r="2.6" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <path d="M3 15c.6-2.6 2.6-4 5-4s4.4 1.4 5 4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </>
  ),
  bolt: <path d="M9 2L4 9h4l-1 5 5-7H8l1-5z" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinejoin="round" />,
  star: <path d="M8 2.5l1.7 3.5 3.8.5-2.8 2.6.7 3.8L8 11.1l-3.4 1.8.7-3.8L2.5 6.5l3.8-.5z" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinejoin="round" />,
  euro: <path d="M12 4.5a4.5 4.5 0 100 7M3 7h6M3 9.5h6" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />,
  wallet: (
    <>
      <rect x="2.5" y="4" width="11" height="9" rx="2" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M10 8.5h3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  mega: <path d="M3 7v3h2l5 3V4L5 7H3zM12.5 6.5a2.5 2.5 0 010 4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinejoin="round" />,
  doc: (
    <>
      <path d="M4 2h6l3 3v9H4z" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinejoin="round" />
      <path d="M6.5 8h4M6.5 10.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  spark: <path d="M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M12 4l-2 2M6 10l-2 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />,
  flag: <path d="M4 14V2.5M4 3h8l-1.5 3L12 9H4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinejoin="round" />,
};

function Chev() {
  return (
    <svg className="an-chev" width="8" height="13" viewBox="0 0 8 13" aria-hidden>
      <path d="M1.5 1.5l5 5-5 5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LockLine({ text, plan }: { text: string; plan: string }) {
  return (
    <Link href="/pricing" className="an-lock">
      <svg width="11" height="13" viewBox="0 0 14 16" aria-hidden>
        <rect x="1" y="7" width="12" height="8" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M4 7V5a3 3 0 016 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      <span>
        {text} · {plan}
      </span>
    </Link>
  );
}

function SparkButton({ href }: { href: string }) {
  const en = useSiteLang() === "en";
  return (
    <Link href={href} className="an-sparkbtn">
      <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
        <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinejoin="round" />
      </svg>
      {en ? "Talk about it with Spark" : "En parler avec Spark"}
    </Link>
  );
}

// --- courbes -----------------------------------------------------------------

function Sparkline({ vals, color }: { vals: number[]; color: string }) {
  const id = useId().replace(/:/g, "");
  const W = 160;
  const H = 36;
  const mx = Math.max(...vals, 1);
  const pts: [number, number][] = vals.map((v, i) => [vals.length > 1 ? (i * W) / (vals.length - 1) : W / 2, H - 3 - (v / mx) * (H - 8)]);
  const line = smooth(pts);
  return (
    <svg className="an-spark" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".3" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

type Serie = { name: string; vals: number[]; color: string; unit: string; dashed?: boolean; area?: boolean };

function Chart({ labels, series, height = 210 }: { labels: string[]; series: Serie[]; height?: number }) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pl = 8;
  const pr = 52;
  const pt = 14;
  const pb = 26;
  const iw = W - pl - pr;
  const ih = H - pt - pb;
  const n = labels.length;
  const maxes = series.map((s) => niceMax(Math.max(...s.vals, 0)));
  const X = (i: number) => (n <= 1 ? pl + iw / 2 : pl + (i * iw) / (n - 1));
  const Y = (si: number, v: number) => pt + ih - (v / maxes[si]) * ih;
  const step = n > 8 ? Math.ceil(n / 6) : 1;
  const main = series[0];

  function move(e: ReactMouseEvent<SVGRectElement>) {
    if (n < 2) return;
    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const x = ((e.clientX - r.left) * W) / r.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((x - pl) * (n - 1)) / iw))));
  }

  return (
    <div className="an-chartwrap">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }}>
        <defs>
          {series.map((s, si) => (
            <linearGradient key={si} id={`${id}g${si}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity=".32" />
              <stop offset="1" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {[0, 1, 2, 3, 4].map((k) => {
          const y = pt + (ih * k) / 4;
          return (
            <g key={k}>
              <line x1={pl} x2={pl + iw} y1={y} y2={y} className={k === 4 ? "an-axis" : "an-grid"} />
              <text x={W - pr + 8} y={y + 4} className="an-tick">
                {fmt(maxes[0] * (1 - k / 4), main.unit)}
              </text>
            </g>
          );
        })}
        {series.map((s, si) => {
          const pts: [number, number][] = s.vals.map((v, i) => [X(i), Y(si, v)]);
          if (n === 1) return <circle key={si} cx={X(0)} cy={Y(si, s.vals[0] ?? 0)} r={5} fill={s.color} />;
          const line = smooth(pts);
          return (
            <g key={si}>
              {s.area && <path d={`${line} L${X(n - 1)},${pt + ih} L${X(0)},${pt + ih} Z`} fill={`url(#${id}g${si})`} />}
              <path d={line} fill="none" stroke={s.color} strokeWidth={s.dashed ? 2 : 2.5} strokeDasharray={s.dashed ? "4 4" : undefined} strokeLinecap="round" />
            </g>
          );
        })}
        {labels.map((t, i) =>
          i % step === 0 || i === n - 1 ? (
            <text key={i} x={X(i)} y={H - 7} className="an-tick" textAnchor={n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
              {t}
            </text>
          ) : null
        )}
        {hover !== null && (
          <g>
            <line x1={X(hover)} x2={X(hover)} y1={pt} y2={pt + ih} className="an-cursor" />
            {series.map((s, si) => (
              <circle key={si} cx={X(hover)} cy={Y(si, s.vals[hover] ?? 0)} r={4.5} fill={s.color} stroke="var(--panel)" strokeWidth={2} />
            ))}
          </g>
        )}
        <rect width={W} height={H} fill="transparent" onMouseMove={move} onMouseLeave={() => setHover(null)} />
      </svg>
      {hover !== null && (
        <div className="an-tip" style={{ left: `${(X(hover) / W) * 100}%`, top: `${(Math.min(...series.map((s, si) => Y(si, s.vals[hover] ?? 0))) / H) * 100}%` }}>
          <b>{labels[hover]}</b>
          {series.map((s) => (
            <div key={s.name} style={{ color: s.color }}>
              {s.name} : {fmt(s.vals[hover] ?? 0, s.unit)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// --- éléments qui s'ouvrent ------------------------------------------------------

function Drawer({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="an-dr-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="an-dr" role="dialog" aria-label={title}>
        <div className="an-dr-top">
          <h3>{title}</h3>
        </div>
        <div className="an-dr-body">{children}</div>
        {footer && <div className="an-dr-foot">{footer}</div>}
      </aside>
    </div>
  );
}

function Pop({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="an-pop-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="an-pop" role="dialog">
        {children}
      </div>
    </div>
  );
}

function SourceList({ sources }: { sources: Source[] }) {
  return (
    <div className="an-refs">
      {sources.map((s, i) => (
        <a key={s.url} className="an-ref" href={s.url} target="_blank" rel="noopener noreferrer">
          <span className="n">{i + 1}</span>
          <span className="b">
            <span className="ti">{s.title}</span>
            <span className="mt">{[s.domain, s.kind, s.date].filter(Boolean).join(" · ")}</span>
            {s.quote && <span className="qt it">« {s.quote} »</span>}
          </span>
        </a>
      ))}
    </div>
  );
}

function LinkList({ links }: { links: UsefulLink[] }) {
  return (
    <div className="an-refs">
      {links.map((l) => (
        <a key={l.url} className="an-ref" href={l.url} target="_blank" rel="noopener noreferrer">
          <span className="b">
            <span className="ti">{l.title}</span>
            <span className="mt">{[l.domain, l.kind].filter(Boolean).join(" · ")}</span>
            {l.desc && <span className="qt">{l.desc}</span>}
          </span>
        </a>
      ))}
    </div>
  );
}

function AddQuest({ ideaId, title, detail, track, added, onAdded }: { ideaId: string; title: string; detail: string; track: Track; added: boolean; onAdded: (t: string) => void }) {
  const en = useSiteLang() === "en";
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (added) {
    return (
      <span className="an-addq done">
        <span className="pl">
          <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden>
            <path d="M2 5.2l2 2 4-4.4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        {en ? "In your actions" : "Dans tes actions"}
      </span>
    );
  }
  async function add() {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/analyse/add-quest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ideaId, title: title.slice(0, 200), detail: detail.slice(0, 800), track }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) setErr(data?.error ?? (en ? "Not possible right now." : "Impossible pour l'instant."));
      else onAdded(title.slice(0, 200));
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="an-addq-wrap">
      <button type="button" className="an-addq" onClick={add} disabled={busy}>
        <span className="pl">
          <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden>
            <path d="M5 1.5v7M1.5 5h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
        {busy ? (en ? "Adding…" : "Ajout…") : en ? "Add to actions" : "Ajouter aux actions"}
      </button>
      {err && <span className="an-err">{err}</span>}
    </span>
  );
}

// --- la page ---------------------------------------------------------------------

type MetricKey = "clients" | "revenue" | "audience" | "perClient" | "rythme";
const METRICS: Record<MetricKey, { title: string; unit: string; color: string }> = {
  clients: { title: "Clients", unit: "", color: "#34d399" },
  revenue: { title: "Revenu", unit: " €", color: "#a855f7" },
  audience: { title: "Audience", unit: "", color: "#22d3ee" },
  perClient: { title: "Revenu par client", unit: " €", color: "#a855f7" },
  rythme: { title: "Actions faites", unit: "", color: "#22d3ee" },
};
const METRICS_EN: Record<MetricKey, { title: string; unit: string; color: string }> = {
  clients: { title: "Clients", unit: "", color: "#34d399" },
  revenue: { title: "Revenue", unit: " €", color: "#a855f7" },
  audience: { title: "Audience", unit: "", color: "#22d3ee" },
  perClient: { title: "Revenue per client", unit: " €", color: "#a855f7" },
  rythme: { title: "Actions done", unit: "", color: "#22d3ee" },
};
type Range = "semaine" | "mois" | "an";
const RANGE_PERIOD: Record<Range, Period> = { semaine: "day", mois: "week", an: "month" };
const RANGE_LABEL: Record<Range, string> = { semaine: "Semaine", mois: "Mois", an: "Année" };
const RANGE_LABEL_EN: Record<Range, string> = { semaine: "Week", mois: "Month", an: "Year" };

// Ce que Spark a fait pour le client (page Actions, « Laisser Spark faire »).
type SparkReport = {
  id: string;
  title: string;
  result: { at: string; summary: string; next: string; items: { title: string; sub: string; status: "yes" | "no" | null; url: string }[] };
};

export function AnalyseClient({
  ideaId,
  title,
  score,
  level,
  initialAnalysis,
  stale,
  pendingTitles,
  quests,
  checkIns,
  reports = [],
  trial = false,
}: {
  ideaId: string;
  title: string;
  score: number;
  level: AnalysisLevel;
  initialAnalysis: AnalysisV2 | null;
  stale: boolean;
  pendingTitles: string[];
  quests: QuestIn[];
  checkIns: CheckInIn[];
  reports?: SparkReport[];
  // Essai gratuit (23/12) : forces, freins et priorité tirés du plan, sans
  // IA ; les tests et l'analyse en profondeur s'ouvrent avec un forfait.
  trial?: boolean;
}) {
  const router = useRouter();
  const en = useSiteLang() === "en";
  const METRICS_T = en ? METRICS_EN : METRICS;
  const RANGE_LABEL_T = en ? RANGE_LABEL_EN : RANGE_LABEL;
  const [analysis, setAnalysis] = useState<AnalysisV2 | null>(initialAnalysis);
  const [gen, setGen] = useState<"idle" | "running" | "error">(stale ? "running" : "idle");
  const [genMsg, setGenMsg] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(() => new Set(pendingTitles));
  const [statuses, setStatuses] = useState<number[]>(() => (initialAnalysis?.tests ?? []).map((t) => t.status));
  const [open, setOpen] = useState<{ kind: "point"; p: Point; good: boolean } | { kind: "section"; s: Section } | null>(null);
  const [report, setReport] = useState(false);
  const [zoom, setZoom] = useState<MetricKey | null>(null);
  const [zoomRange, setZoomRange] = useState<Range>("mois");
  const [range, setRange] = useState<Range>("mois");
  const [checkin, setCheckin] = useState(false);
  const [openTest, setOpenTest] = useState<number | null>(null);

  const onAdded = useCallback((t: string) => setAdded((s) => new Set(s).add(t)), []);

  // Préparation automatique de l'analyse (plus de bouton « Régénérer »).
  useEffect(() => {
    if (!stale) return;
    let cancelled = false;
    let tries = 0;
    async function run() {
      tries++;
      try {
        const res = await fetch("/api/analyse/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ideaId }),
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.status === 409 && data?.busy && tries < 12) {
          setTimeout(run, 15_000);
          return;
        }
        if (!res.ok || !data?.analysis) {
          setGen("error");
          setGenMsg(data?.error ?? (en ? "Spark couldn't prepare your analysis. Try again in a moment." : "Spark n'a pas pu préparer ton analyse. Réessaie dans un instant."));
          return;
        }
        setAnalysis(data.analysis as AnalysisV2);
        setStatuses((data.analysis as AnalysisV2).tests.map((t) => t.status));
        setGen("idle");
      } catch {
        if (!cancelled) {
          setGen("error");
          setGenMsg(en ? "Connection lost. Reload the page to try again." : "Connexion perdue. Recharge la page pour réessayer.");
        }
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [stale, ideaId]);

  // Échap ferme ce qui est ouvert.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(null);
      setReport(false);
      setZoom(null);
      setCheckin(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // --- chiffres ---
  const qPoints = useMemo(() => quests.map((q) => ({ completedAt: new Date(q.completedAt), track: q.track })), [quests]);
  const cPoints = useMemo(
    () => checkIns.map((c) => ({ createdAt: new Date(c.createdAt), clients: c.clients, revenue: c.revenue, audience: c.audience })),
    [checkIns]
  );
  const seriesFor = useCallback(
    (r: Range) => {
      const s = buildAnalyticsSeries(RANGE_PERIOD[r], qPoints, cPoints);
      const cut = r === "semaine" ? s.labels.length - 7 : 0;
      const sl = <T,>(a: T[]) => a.slice(cut);
      const perClient = s.revenue.map((v, i) => (s.clients[i] > 0 ? v / s.clients[i] : 0));
      return {
        labels: sl(s.labels),
        clients: sl(s.clients),
        revenue: sl(s.revenue),
        audience: sl(s.audience),
        perClient: sl(perClient),
        rythme: sl(diffs(s.totalQuests)),
        totalQuests: sl(s.totalQuests),
      };
    },
    [qPoints, cPoints]
  );
  const weeks = useMemo(() => seriesFor("mois"), [seriesFor]);
  const months = useMemo(() => seriesFor("an"), [seriesFor]);
  const mainSeries = useMemo(() => seriesFor(range), [seriesFor, range]);
  const latest = checkIns[checkIns.length - 1];
  const doneMarketing = quests.filter((q) => q.track === "marketing").length;
  const doneTech = quests.length - doneMarketing;
  const lastMonthDelta = (k: "clients" | "revenue" | "audience") => {
    const a = months[k];
    return a.length > 1 ? a[a.length - 1] - a[a.length - 2] : 0;
  };

  const sectionByKey = new Map((analysis?.sections ?? []).map((s) => [s.key, s]));
  const marketFigures = (sectionByKey.get("marche")?.figures ?? []).filter((f) => f.src);
  const sources = analysis?.sources ?? [];

  function openSection(key: string) {
    const s = sectionByKey.get(key);
    if (s) setOpen({ kind: "section", s });
  }

  async function setTestStatus(i: number, st: 0 | 1 | 2) {
    if (!analysis) return;
    const before = statuses;
    setStatuses((a) => a.map((v, k) => (k === i ? st : v)));
    const res = await fetch("/api/analyse/test-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId, generatedAt: analysis.generatedAt, index: i, status: st }),
    }).catch(() => null);
    if (!res || !res.ok) setStatuses(before);
  }

  // --- rendu des panneaux ---
  function sourcesBlock() {
    return (
      <section>
        <h4>{en ? "Sources" : "Sources"}</h4>
        {sources.length > 0 ? <SourceList sources={sources} /> : <p className="an-mut">{en ? "This analysis is based on your project, with no web page read." : "Cette analyse s'appuie sur ton projet, sans page web lue."}</p>}
        {level < 2 && <LockLine text={en ? "Industry studies and figures" : "Études et chiffres du secteur"} plan={en ? "Élite" : "Élite"} />}
      </section>
    );
  }
  function methodBlock(method: string[]) {
    if (level >= 4 && method.length > 0) {
      return (
        <section>
          <div className="an-vip">
            <h4>{en ? "The exact method" : "La méthode exacte"}</h4>
            <ul>
              {method.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </div>
        </section>
      );
    }
    if (level < 4) {
      return (
        <section className="an-thin">
          <LockLine text={en ? "The exact method, step by step" : "La méthode exacte, pas à pas"} plan="VIP" />
        </section>
      );
    }
    return null;
  }

  function drawer() {
    if (!open) return null;
    if (open.kind === "point") {
      const p = open.p;
      return (
        <Drawer title={p.title} onClose={() => setOpen(null)} footer={<SparkButton href={sparkHref(ideaId, en ? `${open.good ? "How can I benefit from this strength" : "How can I manage this risk"}: "${p.title}". ${p.todo}` : `${open.good ? "Comment profiter de ce point fort" : "Comment gérer ce risque"} : « ${p.title} ». ${p.todo}`)} />}>
          <section>
            <h4>{en ? "Why" : "Pourquoi"}</h4>
            {p.why.map((x, i) => (
              <p key={i}>{x}</p>
            ))}
          </section>
          {p.todo && (
            <section>
              <div className="an-youcan">
                <h4>{en ? "What you can do" : "Ce que tu peux faire"}</h4>
                <p>{p.todo}</p>
                <div style={{ marginTop: 10 }}>
                  <AddQuest ideaId={ideaId} title={p.todo} detail={p.why.join(" ")} track="marketing" added={added.has(p.todo.slice(0, 200))} onAdded={onAdded} />
                </div>
              </div>
            </section>
          )}
          {methodBlock(p.method)}
          {sourcesBlock()}
        </Drawer>
      );
    }
    const s = open.s;
    return (
      <Drawer title={s.title} onClose={() => setOpen(null)} footer={<SparkButton href={sparkHref(ideaId, en ? `Let's talk about "${s.title}" for my project. ${s.meaning}` : `Parlons de « ${s.title} » pour mon projet. ${s.meaning}`)} />}>
        <section>
          <h4>{en ? "Summary" : "En résumé"}</h4>
          {s.summary.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </section>
        {s.figures.length > 0 && (
          <section>
            <h4>{en ? "Key figures" : "Chiffres clés"}</h4>
            <div className="an-figs">
              {s.figures.map((f, i) => (
                <div key={i} className="an-fig">
                  <b>
                    {f.value}
                    {f.src && f.src <= sources.length ? <sup>{f.src}</sup> : null}
                  </b>
                  <span>{f.label}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        {s.meaning && (
          <section>
            <div className="an-youcan">
              <h4>{en ? "What this means for you" : "Ce que ça veut dire pour toi"}</h4>
              <p>{s.meaning}</p>
              <div style={{ marginTop: 10 }}>
                <AddQuest ideaId={ideaId} title={s.meaning} detail={s.summary[0] ?? ""} track={SECTION_TRACK[s.key] ?? "marketing"} added={added.has(s.meaning.slice(0, 200))} onAdded={onAdded} />
              </div>
            </div>
          </section>
        )}
        {s.key === "clients" &&
          (s.template ? (
            <section>
              <h4>{en ? "Template to copy" : "Modèle à copier"}</h4>
              <div className="an-crit">{s.template}</div>
              <button type="button" className="an-tlink" style={{ marginTop: 8 }} onClick={() => navigator.clipboard?.writeText(s.template).catch(() => undefined)}>
                {en ? "Copy" : "Copier"}
              </button>
            </section>
          ) : level < 1 ? (
            <section className="an-thin">
              <LockLine text={en ? "A message ready to send" : "Un message prêt à envoyer"} plan="Pro" />
            </section>
          ) : null)}
        {methodBlock(s.method)}
        {sourcesBlock()}
      </Drawer>
    );
  }

  function zoomPop() {
    if (!zoom) return null;
    const m = METRICS_T[zoom];
    const s = seriesFor(zoomRange);
    const v = s[zoom];
    const last = v[v.length - 1] ?? 0;
    const first = v[0] ?? 0;
    const delta = zoom === "rythme" ? v.reduce((a, b) => a + b, 0) : last - first;
    const per = { semaine: "cette semaine", mois: "sur 10 semaines", an: "sur un an" }[zoomRange];
    const mx = Math.max(...v, 0);
    const avg = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    return (
      <Pop onClose={() => setZoom(null)}>
        <div className="an-pop-hd">
          <div>
            <div className="an-pop-l">{m.title}</div>
            <div className="an-pop-v">{zoom === "rythme" ? fmt(delta) : fmt(last, m.unit)}</div>
            <div className="an-pop-d" style={{ color: delta > 0 ? "var(--success-text)" : "var(--muted)" }}>
              {zoom === "rythme"
                ? en
                  ? `actions done ${per}`
                  : `actions faites ${per}`
                : delta !== 0
                  ? `${delta > 0 ? "+" : ""}${fmt(delta, m.unit, en)} ${per}`
                  : en
                    ? `Stable ${per}`
                    : `Stable ${per}`}
            </div>
          </div>
          <div className="an-seg">
            {(["semaine", "mois", "an"] as Range[]).map((r) => (
              <button key={r} type="button" className={r === zoomRange ? "on" : ""} onClick={() => setZoomRange(r)}>
                {RANGE_LABEL_T[r]}
              </button>
            ))}
          </div>
        </div>
        <Chart labels={s.labels} series={[{ name: m.title, vals: v, color: m.color, unit: m.unit, area: true }]} height={190} />
        <div className="an-stats">
          <div>
            {en ? "Highest" : "Plus haut"}<b>{fmt(mx, m.unit, en)}</b>
          </div>
          <div>
            {en ? "Average" : "Moyenne"}<b>{fmt(avg, m.unit, en)}</b>
          </div>
          <div>
            {en ? "Change" : "Évolution"}<b>{zoom === "rythme" ? fmt(delta, "", en) : first > 0 ? `${delta >= 0 ? "+" : ""}${Math.round((delta / first) * 100)} %` : last > 0 ? (en ? "New" : "Nouveau") : "—"}</b>
          </div>
        </div>
      </Pop>
    );
  }

  function tile(k: MetricKey, value: string, sub: ReactNode, vals: number[]) {
    return (
      <button type="button" className="an-card an-tile" onClick={() => setZoom(k)}>
        <div className="l">{METRICS_T[k].title}</div>
        <div className="v">{value}</div>
        <div className="d">{sub}</div>
        <Sparkline vals={vals} color={METRICS_T[k].color} />
      </button>
    );
  }
  function deltaText(d: number, unit = "") {
    return d > 0 ? (
      <span style={{ color: "var(--success-text)" }}>+{fmt(d, unit, en)} {en ? "this month" : "ce mois"}</span>
    ) : (
      <span>{en ? "Stable this month" : "Stable ce mois"}</span>
    );
  }

  const goal = analysis?.goal ?? null;
  const goalNow = goal ? (latest ? latest[goal.metric] : 0) : 0;
  const tests = analysis?.tests ?? [];
  const verdict = verdictFor(score);
  const ringOffset = 169.6 * (1 - Math.max(0, Math.min(10, score)) / 10);

  // Étapes de l'analyse complète (+ « Le marché en chiffres » dès l'Élite).
  const steps: { title: string; paragraphs: string[]; quote: string; figs?: boolean }[] = [];
  for (const st of analysis?.report ?? []) {
    steps.push(st);
    if (st.title === "Le marché et la demande" && level >= 2 && marketFigures.length > 0) steps.push({ title: "Le marché en chiffres", paragraphs: [], quote: "", figs: true });
  }

  return (
    <div className="an-page">
      <style>{CSS}</style>

      <div className="an-eyebrow">{en ? "Analysis" : "Analyse"}</div>
      <button type="button" className="an-card an-head" onClick={() => (trial ? router.push("/pricing") : analysis && setReport(true))} disabled={!analysis}>
        <span className="an-ring">
          <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden>
            <defs>
              <linearGradient id="an-ring-g" x1="0" x2="1">
                <stop offset="0" stopColor="#22d3ee" />
                <stop offset="1" stopColor="#a855f7" />
              </linearGradient>
            </defs>
            <circle cx="32" cy="32" r="27" className="an-ring-bg" strokeWidth="6" fill="none" />
            <circle cx="32" cy="32" r="27" stroke="url(#an-ring-g)" strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray="169.6" strokeDashoffset={ringOffset} transform="rotate(-90 32 32)" />
          </svg>
          <b>{score.toLocaleString(en ? "en-GB" : "fr-FR", { maximumFractionDigits: 1 })}</b>
        </span>
        <span className="tt">
          <span className="h1">{title}</span>
          <span className="an-chip">{verdict}</span>
        </span>
        {analysis && (
          <span className="go">
            {en ? (trial ? "Full analysis · Starter" : "Full analysis") : trial ? "Analyse complète · Starter" : "Analyse complète"}
            <Chev />
          </span>
        )}
      </button>

      {gen === "running" && (
        <div className="an-card an-gen">
          <span className="an-dot" />
          {en
            ? analysis
              ? "Spark is updating your analysis…"
              : "Spark is preparing your analysis. It takes about a minute."
            : analysis
              ? "Spark met ton analyse à jour…"
              : "Spark prépare ton analyse. Ça prend environ une minute."}
        </div>
      )}
      {gen === "error" && <div className="an-card an-gen an-gen-err">{genMsg}</div>}

      {reports.length > 0 && (
        <>
          <div className="an-h2">
            {en ? "What Spark did for you" : "Ce que Spark a fait pour toi"}
            <small>
              <a href={`/dashboard/quests?idea=${ideaId}`}>{en ? "Your actions" : "Tes actions"}</a>
            </small>
          </div>
          <div className="an-card an-rep">
            {reports.map((r) => (
              <div key={r.id} className="an-rep-i">
                <div className="an-rep-h">
                  <b>{r.title}</b>
                  <span>{new Date(r.result.at).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "short" })}</span>
                </div>
                {r.result.summary && <p>{r.result.summary}</p>}
                {r.result.items.slice(0, 3).map((it, i) => (
                  <div key={i} className="an-rep-l">
                    <span>
                      {it.url ? (
                        <a href={it.url} target="_blank" rel="noopener noreferrer">{it.title}</a>
                      ) : (
                        it.title
                      )}
                      {it.sub && <small>{it.sub.slice(0, 140)}</small>}
                    </span>
                    {it.status && <em className={it.status}>{en ? (it.status === "yes" ? "Yes" : "No") : it.status === "yes" ? "Oui" : "Non"}</em>}
                  </div>
                ))}
                {r.result.next && <p className="nx">{r.result.next}</p>}
              </div>
            ))}
          </div>
        </>
      )}

      {analysis && (
        <>
          <div className="an-two">
            <div className="an-card an-lst">
              <h3>{en ? "What's working for you" : "Ce qui joue pour toi"}</h3>
              {analysis.forces.map((p, i) => (
                <button type="button" key={i} className="an-item" onClick={() => setOpen({ kind: "point", p, good: true })}>
                  <span className="an-mark good">
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                      <path d="M2 5.2l2 2 4-4.4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="t">{p.title}</span>
                  <Chev />
                </button>
              ))}
            </div>
            <div className="an-card an-lst">
              <h3>{en ? "What could hold you back" : "Ce qui peut te freiner"}</h3>
              {analysis.freins.map((p, i) => (
                <button type="button" key={i} className="an-item" onClick={() => setOpen({ kind: "point", p, good: false })}>
                  <span className="an-mark warn">
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                      <path d="M5 2.2v3.4M5 7.6v.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="t">{p.title}</span>
                  <Chev />
                </button>
              ))}
            </div>
          </div>

          {analysis.priority.title && (
            <div className="an-card an-prio">
              <div style={{ flex: 1, minWidth: 220 }}>
                <div className="k">{en ? "Your priority this week" : "Ta priorité cette semaine"}</div>
                <div className="t">{analysis.priority.title}</div>
                {analysis.priority.detail && <div className="dt">{analysis.priority.detail}</div>}
              </div>
              <AddQuest
                ideaId={ideaId}
                title={analysis.priority.title}
                detail={analysis.priority.detail}
                track={analysis.priority.track}
                added={added.has(analysis.priority.title.slice(0, 200))}
                onAdded={onAdded}
              />
            </div>
          )}
        </>
      )}

      {/* --- Tes chiffres --- */}
      <div className="an-h2">
        {en ? "Your figures" : "Tes chiffres"}
        {checkIns.length > 0 && (
          <button type="button" className="an-tlink" onClick={() => setCheckin(true)}>
            {en ? "Update" : "Mettre à jour"}
          </button>
        )}
      </div>
      {checkIns.length === 0 ? (
        <div className="an-card an-empty">
          <div className="t">{en ? "Track your progress" : "Suis ta progression"}</div>
          <p>{en ? "Log your clients, revenue and audience. Spark will tell you if your work is paying off." : "Note tes clients, ton revenu et ton audience. Spark te dira si ton travail paie."}</p>
          <button type="button" className="an-pill" onClick={() => setCheckin(true)}>
            {en ? "Do my first check-in" : "Faire mon premier check-in"}
          </button>
        </div>
      ) : (
        <>
          <div className="an-tiles">
            {tile("clients", fmt(latest!.clients, "", en), deltaText(lastMonthDelta("clients")), weeks.clients)}
            {tile("revenue", fmt(latest!.revenue, " €", en), deltaText(lastMonthDelta("revenue"), " €"), weeks.revenue)}
            {tile("audience", fmt(latest!.audience, "", en), deltaText(lastMonthDelta("audience")), weeks.audience)}
          </div>

          {goal && (
            <div className="an-card an-goal">
              <div className="row">
                <span>{en ? "Goal for the month" : "Objectif du mois"}</span>
                <span>
                  {en
                    ? `${fmt(goalNow, goal.metric === "revenue" ? " €" : "", true)} out of ${fmt(goal.target, goal.metric === "revenue" ? " €" : "", true)}`
                    : `${fmt(goalNow, goal.metric === "revenue" ? " €" : "")} sur ${fmt(goal.target, goal.metric === "revenue" ? " €" : "")}`}
                </span>
              </div>
              <div className="t">{goal.label}</div>
              <div className="tr">
                <i style={{ width: `${Math.min(100, (goalNow / goal.target) * 100)}%` }} />
              </div>
            </div>
          )}

          <div className="an-card an-chart">
            <div className="top">
              <div className="kpi">
                {en ? "Reported revenue" : "Revenu déclaré"}<b>{fmt(latest!.revenue, " €", en)}</b>
              </div>
              <div className="an-seg">
                {(["semaine", "mois", "an"] as Range[]).map((r) => (
                  <button key={r} type="button" className={r === range ? "on" : ""} onClick={() => setRange(r)}>
                    {RANGE_LABEL_T[r]}
                  </button>
                ))}
              </div>
            </div>
            <Chart
              labels={mainSeries.labels}
              series={[
                { name: en ? "Revenue" : "Revenu", vals: mainSeries.revenue, color: "#a855f7", unit: " €", area: true },
                { name: en ? "Actions done" : "Actions faites", vals: mainSeries.totalQuests, color: "#22d3ee", unit: "", dashed: true },
              ]}
            />
            <div className="an-legend">
              <span>
                <i style={{ background: "#a855f7" }} />
                {en ? "Revenue" : "Revenu"}
              </span>
              <span>
                <i style={{ background: "#22d3ee" }} />
                {en ? "Actions done" : "Actions faites"}
              </span>
            </div>
          </div>

          <div className="an-tiles two">
            {tile("perClient", latest!.clients > 0 ? fmt(latest!.revenue / latest!.clients, " €", en) : "—", en ? "per client" : "par client", weeks.perClient)}
            {tile("rythme", fmt(weeks.rythme[weeks.rythme.length - 1] ?? 0, "", en), en ? "actions this week" : "actions cette semaine", weeks.rythme)}
          </div>
          {quests.length > 0 && (
            <div className="an-card an-split">
              <div className="l">{en ? "Where your work goes" : "Où va ton travail"}</div>
              <div className="bar">
                {en ? `Technical · ${doneTech} action${doneTech > 1 ? "s" : ""}` : `Technique · ${doneTech} action${doneTech > 1 ? "s" : ""}`}
                <div className="tr">
                  <i style={{ width: `${(doneTech / quests.length) * 100}%`, background: "#22d3ee" }} />
                </div>
              </div>
              <div className="bar">
                {en ? `Marketing · ${doneMarketing} action${doneMarketing > 1 ? "s" : ""}` : `Marketing · ${doneMarketing} action${doneMarketing > 1 ? "s" : ""}`}
                <div className="tr">
                  <i style={{ width: `${(doneMarketing / quests.length) * 100}%`, background: "#a855f7" }} />
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {analysis?.progress?.text && (
        <div className="an-card an-avis">
          <span className="av" />
          <div>
            <div className="who">{en ? "Spark's opinion" : "L'avis de Spark"}</div>
            {analysis.progress.text}
          </div>
        </div>
      )}

      {trial && (
        <>
          <div className="an-h2">
            {en ? "To check before you invest" : "À vérifier avant d'investir"} <small>{en ? "3 tests · Starter" : "3 tests · Starter"}</small>
          </div>
          <div className="an-card">
            {[0, 1, 2].map((i) => (
              <div key={i} className="an-hyp" aria-hidden>
                <div className="q an-blur">
                  <span className="n">{i + 1}</span>
                  <span style={{ flex: 1 }}>{en ? "A simple test to run in the field before investing" : "Un test simple à faire sur le terrain avant d'investir"}</span>
                </div>
              </div>
            ))}
            <div className="an-hint">
              <LockLine text={en ? "Your tests are ready, with how to run them" : "Tes tests sont prêts, avec comment les faire"} plan="Starter" />
            </div>
          </div>

          <div className="an-h2">{en ? "Your project in depth" : "Ton projet en profondeur"}</div>
          <div className="an-card">
            {SECTION_DEFS.map((d) => (
              <Link key={d.key} href="/pricing" className="an-row">
                <span className="ic">
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                    {ICONS[d.icon]}
                  </svg>
                </span>
                <span className="tx">
                  {d.title}
                  <span className="sub">{d.sub}</span>
                </span>
                <span className="an-lk">Starter</span>
              </Link>
            ))}
          </div>
          <TrialUpsell page="analyse" />
        </>
      )}

      {analysis && !trial && (
        <>
          {/* --- Tests --- */}
          <div className="an-h2">
            {en ? "To check before you invest" : "À vérifier avant d'investir"} <small>{en ? `${tests.length} tests` : `${tests.length} tests`}</small>
          </div>
          <div className="an-card">
            {tests.map((t, i) => {
              const st = statuses[i] ?? 0;
              const isOpen = openTest === i;
              return (
                <div key={i} className="an-hyp">
                  <button type="button" className="q" onClick={() => setOpenTest(isOpen ? null : i)}>
                    <span className="n">{i + 1}</span>
                    <span style={{ flex: 1 }}>{t.q}</span>
                    <span style={{ transform: isOpen ? "rotate(90deg)" : undefined, transition: "transform .2s" }}>
                      <Chev />
                    </span>
                  </button>
                  <div className="meta">
                    {t.time && <span>{en ? `Time: ${t.time}` : `Durée : ${t.time}`}</span>}
                    {t.cost && <span>{en ? `Cost: ${t.cost}` : `Coût : ${t.cost}`}</span>}
                  </div>
                  {isOpen && (
                    <div className="more">
                      {t.why && (
                        <>
                          <h5>{en ? "Why it matters" : "Pourquoi c'est important"}</h5>
                          {t.why}
                        </>
                      )}
                      {t.how.length > 0 && (
                        <>
                          <h5>{en ? "How to test it" : "Comment le tester"}</h5>
                          <ol>
                            {t.how.map((h, k) => (
                              <li key={k}>{h}</li>
                            ))}
                          </ol>
                        </>
                      )}
                      <h5>{en ? "It's validated if" : "C'est validé si"}</h5>
                      <div className="an-crit">{t.ok}</div>
                      {level >= 4 && t.tip && (
                        <div className="an-vip" style={{ marginTop: 12 }}>
                          <h5 style={{ marginTop: 0 }}>{en ? "The tip that makes the difference" : "L'astuce qui fait la différence"}</h5>
                          {t.tip}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="act">
                    <div className="an-seg s">
                      {(en ? ["To test", "Validated", "False"] : ["À tester", "Validé", "Faux"]).map((label, k) => (
                        <button key={k} type="button" className={`${k === 1 ? "ok" : k === 2 ? "no" : ""} ${st === k ? "on" : ""}`} onClick={() => setTestStatus(i, k as 0 | 1 | 2)}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {st === 0 && (
                      <AddQuest
                        ideaId={ideaId}
                        title={en ? `Test: ${t.q}` : `Tester : ${t.q}`}
                        detail={[t.how.join(" "), en ? `Validated if: ${t.ok}` : `Validé si : ${t.ok}`].join(" ")}
                        track={t.track}
                        added={added.has(`Tester : ${t.q}`.slice(0, 200))}
                        onAdded={onAdded}
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {level < 2 ? (
              <div className="an-hint">
                <LockLine text={en ? "More tests" : "Plus de tests"} plan="Élite" />
              </div>
            ) : level < 4 ? (
              <div className="an-hint">
                <LockLine text={en ? "A field tip for each test" : "Une astuce de terrain pour chaque test"} plan="VIP" />
              </div>
            ) : null}
          </div>

          {/* --- Ton projet en profondeur --- */}
          <div className="an-h2">{en ? "Your project in depth" : "Ton projet en profondeur"}</div>
          <div className="an-card">
            {SECTION_DEFS.filter((d) => (sectionByKey.get(d.key)?.summary.length ?? 0) > 0).map((d) => (
              <button type="button" key={d.key} className="an-row" onClick={() => openSection(d.key)}>
                <span className="ic">
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                    {ICONS[d.icon]}
                  </svg>
                </span>
                <span className="tx">
                  {d.title}
                  <span className="sub">{d.sub}</span>
                </span>
                <Chev />
              </button>
            ))}
            <Link href={`/dashboard/concurrence?idea=${encodeURIComponent(ideaId)}`} className="an-row">
              <span className="ic">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                  {ICONS.flag}
                </svg>
              </span>
              <span className="tx">
                {en ? "The competition" : "La concurrence"}
                <span className="sub">{en ? "Your competitors around you" : "Tes concurrents autour de toi"}</span>
              </span>
              <Chev />
            </Link>
          </div>
        </>
      )}

      {drawer()}
      {zoomPop()}

      {checkin && (
        <Pop onClose={() => setCheckin(false)}>
          <CheckInForm
            ideaId={ideaId}
            initial={latest}
            onDone={() => {
              setCheckin(false);
              router.refresh();
            }}
          />
        </Pop>
      )}

      {report && analysis && (
        <div className="an-rep" onClick={(e) => e.target === e.currentTarget && setReport(false)}>
          <div className="an-sheet" role="dialog" aria-label={en ? "Full analysis" : "Analyse complète"}>
            <div className="grab" />
            <div className="an-rep-scroll">
              <article className="an-doc">
                <div className="k">{en ? "Full analysis" : "Analyse complète"}</div>
                <h1>{title}</h1>
                <div className="meta">
                  {en
                    ? `Score ${score.toLocaleString("en-GB", { maximumFractionDigits: 1 })} out of 10 · ${verdict} · updated on ${new Date(analysis.generatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                    : `Note ${score.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} sur 10 · ${verdict} · mise à jour le ${new Date(analysis.generatedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`}
                </div>
                <nav className="toc">
                  {steps.map((s, i) => (
                    <a key={i} href={`#an-s${i}`} onClick={(e) => { e.preventDefault(); document.getElementById(`an-s${i}`)?.scrollIntoView({ behavior: "smooth" }); }}>
                      {en ? `Step ${i + 1} — ${s.title}` : `Étape ${i + 1} — ${s.title}`}
                    </a>
                  ))}
                  {(sources.length > 0 || analysis.links.length > 0) && (
                    <a href="#an-src" onClick={(e) => { e.preventDefault(); document.getElementById("an-src")?.scrollIntoView({ behavior: "smooth" }); }}>
                      {en ? "Sources and useful links" : "Sources et liens utiles"}
                    </a>
                  )}
                </nav>
                {steps.map((s, i) => (
                  <div key={i}>
                    <h2 id={`an-s${i}`}>
                      <span>{en ? `Step ${i + 1}` : `Étape ${i + 1}`}</span>
                      {s.title}
                    </h2>
                    {s.figs ? (
                      <div className="an-figs">
                        {marketFigures.map((f, k) => (
                          <div key={k} className="an-fig">
                            <b>
                              {f.value}
                              {f.src && f.src <= sources.length ? <sup>{f.src}</sup> : null}
                            </b>
                            <span>{f.label}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      s.paragraphs.map((p, k) => (
                        <div key={k}>
                          <p>{p}</p>
                          {k === 0 && s.quote && <blockquote>{s.quote}</blockquote>}
                        </div>
                      ))
                    )}
                  </div>
                ))}
                {(sources.length > 0 || analysis.links.length > 0) && (
                  <>
                    <h2 id="an-src">
                      <span>{en ? "To go further" : "Pour aller plus loin"}</span>
                      {en ? "Sources and useful links" : "Sources et liens utiles"}
                    </h2>
                    {sources.length > 0 && <SourceList sources={sources} />}
                    {analysis.links.length > 0 && (
                      <>
                        <h4 className="an-doc-h4">{en ? "Useful links" : "Liens utiles"}</h4>
                        <LinkList links={analysis.links} />
                      </>
                    )}
                  </>
                )}
                <div style={{ marginTop: 26 }}>
                  <SparkButton href={sparkHref(ideaId, en ? `I read my full analysis of "${title}". Help me take action.` : `J'ai lu mon analyse complète de « ${title} ». Aide-moi à passer à l'action.`)} />
                </div>
                <div className="credit">
                  {en ? `Analysis by Spark Idea · ${LEVEL_NAMES[level]} plan` : `Analyse par Spark Idea · forfait ${LEVEL_NAMES[level]}`}
                  {sources.length > 0 ? (en ? ` · ${sources.length} source${sources.length > 1 ? "s" : ""}` : ` · ${sources.length} source${sources.length > 1 ? "s" : ""}`) : ""}
                </div>
              </article>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CheckInForm({ ideaId, initial, onDone }: { ideaId: string; initial?: CheckInIn; onDone: () => void }) {
  const en = useSiteLang() === "en";
  const [clients, setClients] = useState(initial ? String(initial.clients) : "");
  const [revenue, setRevenue] = useState(initial ? String(initial.revenue) : "");
  const [audience, setAudience] = useState(initial ? String(initial.audience) : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/checkins/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ideaId,
          clients: Math.max(0, Math.round(Number(clients) || 0)),
          revenue: Math.max(0, Number(revenue) || 0),
          audience: Math.max(0, Math.round(Number(audience) || 0)),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setErr(data?.error ?? (en ? "Error while saving." : "Erreur lors de l'enregistrement."));
        return;
      }
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="an-pop-l">Check-in</div>
      <div className="an-pop-title">{en ? "Where are you today?" : "Où en es-tu aujourd'hui ?"}</div>
      <label className="an-field">
        {en ? "Clients" : "Clients"}
        <input type="number" inputMode="numeric" min={0} value={clients} onChange={(e) => setClients(e.target.value)} placeholder="0" />
      </label>
      <label className="an-field">
        {en ? "Revenue this month (€)" : "Revenu du mois (€)"}
        <input type="number" inputMode="decimal" min={0} value={revenue} onChange={(e) => setRevenue(e.target.value)} placeholder="0" />
      </label>
      <label className="an-field last">
        {en ? "Audience" : "Audience"}
        <input type="number" inputMode="numeric" min={0} value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="0" />
      </label>
      {err && <div className="an-err" style={{ marginTop: 8 }}>{err}</div>}
      <button type="button" className="an-pill wide" onClick={submit} disabled={busy}>
        {busy ? (en ? "Saving…" : "Enregistrement…") : en ? "Save" : "Enregistrer"}
      </button>
    </div>
  );
}

const CSS = `
.an-page{position:relative;z-index:2;max-width:720px;margin:0 auto;padding:18px 20px 90px;color:var(--text)}
.an-eyebrow{font-size:13px;color:var(--muted);font-weight:500}
.an-card{background:var(--panel);border:1px solid var(--border);border-radius:18px}
.an-blur{filter:blur(5px);user-select:none;pointer-events:none}
.an-lk{flex:none;font-size:10.5px;font-weight:700;color:var(--muted);border:1px solid var(--border);border-radius:7px;padding:3px 8px}
.an-rep{padding:4px 18px}
.an-rep-i{padding:14px 0;border-bottom:1px solid var(--border)}
.an-rep-i:last-child{border-bottom:none}
.an-rep-h{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.an-rep-h b{font-size:15px}.an-rep-h span{font-size:12px;color:var(--muted);flex:none}
.an-rep-i p{font-size:14px;line-height:1.55;color:var(--text-soft,var(--text));margin:5px 0 0}
.an-rep-i p.nx{color:var(--muted);font-size:13px}
.an-rep-l{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:7px 0 0;font-size:13.5px}
.an-rep-l a{text-decoration:underline;text-underline-offset:2px}
.an-rep-l small{display:block;color:var(--muted);font-size:12px;margin-top:1px}
.an-rep-l em{flex:none;font-style:normal;font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:rgba(var(--tint-rgb),.07);color:var(--muted)}
.an-rep-l em.yes{background:rgba(var(--success-rgb,52,211,153),.15);color:var(--success-text,#6ee7b7)}
.an-chev{flex:none;color:var(--muted);opacity:.7}
.an-head{display:flex;align-items:center;gap:16px;padding:16px 18px;margin-top:10px;width:100%;text-align:left;color:inherit;font:inherit;cursor:pointer;transition:border-color .15s}
.an-head:hover{border-color:rgba(var(--tint-rgb),.18)}
.an-head:disabled{cursor:default}
.an-ring{flex:none;width:64px;height:64px;position:relative}
.an-ring b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:19px;font-weight:700;letter-spacing:-.02em}
.an-ring-bg{stroke:rgba(var(--tint-rgb),.08)}
.an-head .tt{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start}
.an-head .h1{font-size:22px;font-weight:700;letter-spacing:-.02em}
.an-chip{display:inline-block;font-size:12px;font-weight:600;padding:2px 9px;border-radius:999px;background:rgba(var(--tint-rgb),.08);color:var(--text-soft);margin-top:5px}
.an-head .go{font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px;white-space:nowrap}
.an-gen{display:flex;align-items:center;gap:10px;padding:13px 16px;margin-top:12px;font-size:14px;color:var(--text-soft)}
.an-gen-err{color:var(--danger-text)}
.an-dot{width:8px;height:8px;border-radius:50%;background:var(--line);animation:an-pulse 1.2s ease-in-out infinite}
@keyframes an-pulse{50%{opacity:.25}}
.an-two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
@media(max-width:600px){.an-two{grid-template-columns:1fr}}
.an-lst h3{font-size:13px;font-weight:600;color:var(--muted);padding:14px 16px 4px;margin:0}
.an-item{display:flex;align-items:center;gap:10px;width:100%;background:none;border:none;color:inherit;font:inherit;text-align:left;padding:11px 16px;font-size:14.5px;line-height:1.4;cursor:pointer}
.an-item+.an-item{border-top:1px solid var(--border)}
.an-item:hover{background:var(--surface-subtle)}
.an-item .t{flex:1}
.an-mark{flex:none;width:18px;height:18px;border-radius:50%;display:flex;align-items:center;justify-content:center}
.an-mark.good{background:rgba(var(--success-rgb),.15);color:var(--success-text)}
.an-mark.warn{background:rgba(var(--warning-rgb),.15);color:var(--warning)}
.an-prio{margin-top:12px;padding:16px 18px;display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.an-prio .k{font-size:12px;font-weight:600;color:var(--muted)}
.an-prio .t{font-size:15.5px;font-weight:600;margin-top:3px;line-height:1.4}
.an-prio .dt{font-size:13.5px;color:var(--text-soft);margin-top:4px;line-height:1.5}
.an-addq-wrap{display:inline-flex;flex-direction:column;gap:4px}
.an-addq{display:inline-flex;align-items:center;gap:7px;border:1px solid rgba(var(--tint-rgb),.14);background:rgba(var(--tint-rgb),.06);color:var(--text);border-radius:999px;padding:7px 14px 7px 10px;font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;transition:background .15s,transform .1s;white-space:nowrap}
.an-addq:hover{background:rgba(var(--tint-rgb),.1)}
.an-addq:active{transform:scale(.97)}
.an-addq .pl{width:18px;height:18px;border-radius:50%;background:var(--text);color:var(--bg);display:flex;align-items:center;justify-content:center}
.an-addq.done{border-color:rgba(var(--success-rgb),.35);background:rgba(var(--success-rgb),.1);color:var(--success-text);cursor:default}
.an-addq.done .pl{background:var(--success-text);color:var(--bg)}
.an-err{font-size:12.5px;color:var(--danger-text)}
.an-h2{font-size:20px;font-weight:700;letter-spacing:-.01em;margin:36px 0 12px;display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.an-h2 small{font-size:13px;font-weight:500;color:var(--muted)}
.an-tlink{font:inherit;font-size:15px;font-weight:500;color:var(--line);background:none;border:none;cursor:pointer;padding:0}
.an-pill{border:none;border-radius:999px;padding:10px 18px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;background:var(--text);color:var(--bg)}
.an-pill.wide{width:100%;margin-top:14px;padding:12px}
.an-pill:disabled{opacity:.6}
.an-empty{padding:26px 22px;text-align:center}
.an-empty .t{font-size:17px;font-weight:600;margin-bottom:4px}
.an-empty p{font-size:14px;color:var(--muted);line-height:1.5;max-width:340px;margin:0 auto 16px}
.an-tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.an-tiles.two{grid-template-columns:1fr 1fr;margin-top:12px}
@media(max-width:600px){.an-tiles{grid-template-columns:1fr 1fr}.an-tiles>.an-tile:nth-child(3):last-child{grid-column:1/-1}}
.an-tile{padding:14px 16px 10px;overflow:hidden;text-align:left;color:inherit;font:inherit;cursor:pointer;transition:border-color .15s,transform .1s}
.an-tile:hover{border-color:rgba(var(--tint-rgb),.18)}
.an-tile:active{transform:scale(.985)}
.an-tile .l{font-size:13px;color:var(--muted)}
.an-tile .v{font-size:25px;font-weight:700;letter-spacing:-.02em;margin-top:4px}
.an-tile .d{font-size:12.5px;font-weight:600;margin-top:1px;color:var(--muted)}
.an-spark{display:block;margin-top:8px}
.an-goal{padding:14px 16px;margin-top:12px}
.an-goal .row{display:flex;justify-content:space-between;font-size:13px;color:var(--muted)}
.an-goal .t{font-size:15.5px;font-weight:600;margin-top:4px}
.an-goal .tr,.an-split .tr{height:8px;border-radius:4px;background:rgba(var(--tint-rgb),.07);margin-top:8px;overflow:hidden}
.an-goal .tr i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#22d3ee,#a855f7)}
.an-chart{padding:18px 18px 12px;margin-top:12px}
.an-chart .top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.an-chart .kpi{font-size:13px;color:var(--muted)}
.an-chart .kpi b{display:block;font-size:22px;color:var(--text);letter-spacing:-.02em;margin-top:2px}
.an-chartwrap{position:relative}
.an-grid{stroke:rgba(var(--tint-rgb),.05)}
.an-axis{stroke:rgba(var(--tint-rgb),.12)}
.an-cursor{stroke:rgba(var(--tint-rgb),.25)}
.an-tick{font-size:11px;fill:var(--muted)}
.an-tip{position:absolute;pointer-events:none;background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:8px 10px;font-size:12.5px;line-height:1.5;white-space:nowrap;transform:translate(-50%,calc(-100% - 10px));box-shadow:0 8px 24px rgba(0,0,0,.3);z-index:3}
.an-legend{display:flex;gap:16px;font-size:12.5px;color:var(--muted);margin-top:8px}
.an-legend i{display:inline-block;width:10px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
.an-split{padding:14px 16px;margin-top:12px}
.an-split .l{font-size:13px;color:var(--muted);margin-bottom:6px}
.an-split .bar{font-size:12.5px;color:var(--muted);margin-top:8px}
.an-split .tr{height:7px;margin-top:4px}
.an-split .tr i{display:block;height:100%;border-radius:4px}
.an-avis{display:flex;gap:12px;padding:14px 16px;margin-top:12px;font-size:14.5px;line-height:1.5}
.an-avis .av{flex:none;width:26px;height:26px;border-radius:50%;background:linear-gradient(135deg,#22d3ee,#a855f7)}
.an-avis .who{font-size:12.5px;font-weight:600;color:var(--muted);margin-bottom:2px}
.an-seg{display:inline-flex;background:rgba(var(--tint-rgb),.06);border-radius:9px;padding:2px}
.an-seg button{border:none;background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:500;padding:5px 13px;border-radius:7px;cursor:pointer}
.an-seg button.on{background:rgba(var(--tint-rgb),.14);box-shadow:0 1px 3px rgba(0,0,0,.2)}
.an-seg.s button.ok.on{background:rgba(var(--success-rgb),.2);color:var(--success-text)}
.an-seg.s button.no.on{background:rgba(var(--danger-rgb),.2);color:var(--danger-text)}
.an-hyp{padding:16px 18px}
.an-hyp+.an-hyp{border-top:1px solid var(--border)}
.an-hyp .q{display:flex;gap:10px;align-items:flex-start;width:100%;background:none;border:none;color:inherit;text-align:left;cursor:pointer;font:inherit;font-size:15.5px;font-weight:600;line-height:1.4}
.an-hyp .q .n{flex:none;width:22px;height:22px;border-radius:7px;background:rgba(var(--tint-rgb),.08);font-size:12px;display:flex;align-items:center;justify-content:center;margin-top:1px}
.an-hyp .meta{display:flex;gap:14px;font-size:12.5px;color:var(--muted);margin:6px 0 0 32px;flex-wrap:wrap}
.an-hyp .more{margin:0 0 0 32px;padding-top:6px;font-size:14px;line-height:1.55;color:var(--text-soft)}
.an-hyp .more h5{font-size:12px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;margin:12px 0 6px}
.an-hyp .more ol{padding-left:18px}
.an-hyp .act{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:12px 0 0 32px}
.an-crit{border:1px solid var(--border);border-radius:12px;padding:10px 12px;background:var(--surface-subtle);font-size:14px;line-height:1.55;color:var(--text-soft)}
.an-vip{border:1px solid rgba(var(--line2-rgb),.35);background:rgba(var(--line2-rgb),.06);border-radius:12px;padding:12px 14px;font-size:14px;line-height:1.55;color:var(--text-soft)}
.an-vip h4,.an-vip h5{color:var(--line2)!important}
.an-vip ul{padding-left:18px}
.an-hint{padding:10px 18px 14px;border-top:1px solid var(--border)}
.an-lock{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;color:var(--muted);text-decoration:none;opacity:.8}
.an-lock:hover{opacity:1}
.an-row{display:flex;align-items:center;gap:12px;width:100%;padding:13px 16px;background:none;border:none;color:inherit;text-align:left;font:inherit;font-size:15px;cursor:pointer;text-decoration:none}
.an-row+.an-row{border-top:1px solid var(--border)}
.an-row:hover{background:var(--surface-subtle)}
.an-row .ic{flex:none;width:30px;height:30px;border-radius:8px;background:rgba(var(--tint-rgb),.07);display:flex;align-items:center;justify-content:center;color:var(--text-soft)}
.an-row .tx{flex:1;min-width:0;display:flex;flex-direction:column}
.an-row .sub{font-size:12.5px;color:var(--muted);margin-top:1px}
.an-dr-bg{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.4);display:flex;justify-content:flex-end}
.an-dr{width:min(500px,90%);height:100%;background:var(--panel);border-left:1px solid var(--border);display:flex;flex-direction:column;animation:an-in .22s ease-out}
@keyframes an-in{from{transform:translateX(28px);opacity:.4}}
.an-dr-top{padding:18px 18px 14px;border-bottom:1px solid var(--border)}
.an-dr-top h3{font-size:18px;font-weight:700;margin:0}
.an-dr-body{flex:1;overflow-y:auto;padding:4px 18px 18px}
.an-dr-body section{padding:16px 0;border-bottom:1px solid var(--border)}
.an-dr-body section:last-child{border:none}
.an-dr-body section.an-thin{padding:10px 0}
.an-dr-body h4{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600;margin:0 0 8px}
.an-dr-body p{font-size:14.5px;line-height:1.6;color:var(--text-soft);margin:0}
.an-dr-body p+p{margin-top:9px}
.an-dr-body .an-lock{margin-top:10px}
.an-dr-foot{padding:12px 18px;border-top:1px solid var(--border)}
.an-mut{font-size:13.5px;color:var(--muted)}
.an-sparkbtn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:11px;border-radius:12px;border:1px solid var(--border);background:var(--surface-subtle);color:var(--text);font-size:14px;font-weight:500;text-decoration:none}
.an-sparkbtn:hover{border-color:rgba(var(--tint-rgb),.2)}
.an-youcan{border:1px solid rgba(var(--line-rgb),.3);background:rgba(var(--line-rgb),.05);border-radius:12px;padding:12px 14px}
.an-youcan h4{color:var(--line)!important}
.an-figs{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.an-fig{border:1px solid var(--border);border-radius:12px;padding:11px 12px}
.an-fig b{display:block;font-size:19px;letter-spacing:-.01em;color:var(--text)}
.an-fig span{font-size:12px;color:var(--muted);line-height:1.4;display:block;margin-top:2px}
.an-fig sup{font-size:10px;color:var(--line);margin-left:2px}
.an-refs{border:1px solid var(--border);border-radius:14px;overflow:hidden}
.an-ref{display:flex;gap:12px;padding:13px 14px;transition:background .15s;text-decoration:none;color:inherit}
.an-ref+.an-ref{border-top:1px solid var(--border)}
.an-ref:hover{background:var(--surface-subtle)}
.an-ref .n{flex:none;width:16px;font-size:12px;font-weight:600;color:var(--muted);padding-top:2px;font-variant-numeric:tabular-nums}
.an-ref .b{flex:1;min-width:0}
.an-ref .ti{display:block;font-size:14.5px;font-weight:600;line-height:1.35;color:var(--text)}
.an-ref:hover .ti{text-decoration:underline;text-underline-offset:3px;text-decoration-color:rgba(var(--tint-rgb),.35)}
.an-ref .mt{display:block;font-size:12px;color:var(--muted);margin-top:3px}
.an-ref .qt{display:block;font-size:13px;color:var(--text-soft);line-height:1.5;margin-top:6px}
.an-ref .qt.it{font-style:italic}
.an-pop-bg{position:fixed;inset:0;z-index:85;background:rgba(0,0,0,.5);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:20px}
.an-pop{width:min(560px,100%);background:var(--panel);border:1px solid var(--border);border-radius:22px;padding:20px 20px 16px;box-shadow:0 30px 80px rgba(0,0,0,.45);animation:an-popin .26s cubic-bezier(.2,.9,.25,1.05)}
@keyframes an-popin{from{transform:scale(.94);opacity:0}}
.an-pop-hd{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.an-pop-l{font-size:13.5px;color:var(--muted)}
.an-pop-v{font-size:34px;font-weight:700;letter-spacing:-.02em;margin-top:2px}
.an-pop-d{font-size:13px;font-weight:600}
.an-pop-title{font-size:20px;font-weight:700;margin:2px 0 8px}
.an-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:14px}
.an-stats div{border:1px solid var(--border);border-radius:12px;padding:9px 11px;font-size:12px;color:var(--muted)}
.an-stats b{display:block;font-size:16px;color:var(--text);margin-top:1px}
.an-field{display:flex;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid var(--border);font-size:15px}
.an-field.last{border:none}
.an-field input{width:130px;text-align:right;background:var(--surface-subtle);border:1px solid var(--border);border-radius:10px;padding:8px 10px;font:inherit;font-size:15px;color:var(--text);outline:none}
.an-field input:focus{border-color:rgba(var(--line-rgb),.5)}
.an-rep{position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;flex-direction:column;padding:26px 16px 0}
.an-sheet{flex:1;min-height:0;width:100%;max-width:740px;margin:0 auto;background:var(--bg);border:1px solid var(--border);border-bottom:none;border-radius:20px 20px 0 0;display:flex;flex-direction:column;overflow:hidden;animation:an-up .3s cubic-bezier(.2,.85,.25,1)}
@keyframes an-up{from{transform:translateY(50px);opacity:0}}
.an-sheet .grab{flex:none;width:38px;height:5px;border-radius:3px;background:rgba(var(--tint-rgb),.18);margin:9px auto 0}
.an-rep-scroll{flex:1;overflow-y:auto}
.an-doc{max-width:660px;margin:0 auto;padding:22px 24px 80px;font-size:16px;line-height:1.75;color:var(--text-soft)}
.an-doc .k{font-size:13px;color:var(--muted)}
.an-doc h1{font-size:30px;line-height:1.2;letter-spacing:-.02em;color:var(--text);margin:6px 0}
.an-doc .meta{font-size:13px;color:var(--muted);padding-bottom:22px;border-bottom:1px solid var(--border);margin-bottom:8px}
.an-doc .toc{margin:18px 0 6px;font-size:14px}
.an-doc .toc a{display:block;padding:3px 0;color:var(--text-soft);text-decoration:none}
.an-doc .toc a:hover{color:var(--text)}
.an-doc h2{font-size:21px;letter-spacing:-.01em;color:var(--text);margin:38px 0 10px;line-height:1.3}
.an-doc h2 span{display:block;font-size:12.5px;font-weight:600;color:var(--line);text-transform:uppercase;letter-spacing:.08em;margin-bottom:4px}
.an-doc p{margin:0 0 14px}
.an-doc blockquote{border-left:3px solid var(--line);padding:4px 0 4px 16px;margin:18px 0;color:var(--text);font-weight:500}
.an-doc-h4{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:26px 0 8px}
.an-doc .credit{margin-top:34px;font-size:12px;color:var(--muted);opacity:.7;text-align:center}
`;
