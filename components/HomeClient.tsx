"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ProjectsHistory, type HistoryProject } from "./ProjectsHistory";
import { TokenMeter } from "./TokenMeter";
import { useSiteLang } from "./LangProvider";
import { BrandLogo } from "./BrandLogo";
import { weatherLabel, type Weather } from "@/lib/weather-labels";

// ---------------------------------------------------------------------------
// ACCUEIL (23/12, validé par Raphaël sur la démo) : comme l'écran d'un
// iPhone (date, heure, météo), puis des widgets valables pour TOUS les
// projets, puis tous les projets (ProjectsHistory : code PIN compris).
// Tout est calculé à partir de la base : aucun appel IA, aucun token.
// ---------------------------------------------------------------------------

export type HomeNews = { title: string; date: string; project: string; ideaId: string; fresh: boolean };
// « Ton action du jour » : la prochaine action préparée (kind "action") ou, à
// défaut, la prochaine étape du plan (kind "step"), sur le projet le plus récent.
export type HomeToday = { ideaId: string; project: string; title: string; kind: "action" | "step" };
type Done = { ideaId: string; title: string; at: string };

const COLORS = ["#22d3ee", "#a855f7", "#22c55e", "#f59e0b", "#f472b6", "#60a5fa"];

// Fin de l'essai, à l'heure près, dans l'heure du téléphone du client :
// « demain à 18 h 40 », « aujourd'hui à 9 h 05 », « jeudi 26 décembre à 18 h 40 ».
function trialEndText(iso: string, lang: "fr" | "en"): string {
  const end = new Date(iso);
  const now = new Date();
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(end) - day(now)) / 86400000);
  if (lang === "en") {
    const time = end.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });
    if (diff <= 0) return `today at ${time}`;
    if (diff === 1) return `tomorrow at ${time}`;
    return `on ${end.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} at ${time}`;
  }
  const time = `${end.getHours()} h ${String(end.getMinutes()).padStart(2, "0")}`;
  if (diff <= 0) return `aujourd'hui à ${time}`;
  if (diff === 1) return `demain à ${time}`;
  return `le ${end.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${time}`;
}
function trialElapsed(iso: string): number {
  const total = 4 * 86400000;
  const left = new Date(iso).getTime() - Date.now();
  return Math.min(1, Math.max(0.03, 1 - left / total));
}

const FR = {
  hello: "Bonjour",
  evening: "Bonsoir",
  trial: (d: number) => `Essai gratuit · ${d} jour${d > 1 ? "s" : ""} restant${d > 1 ? "s" : ""}`,
  trialText: "Choisis ton forfait pour garder ton projet et tout débloquer.",
  trialLast: "Ton essai se termine demain",
  trialDone: (s: number, c: number, city: string) =>
    `Déjà fait : ${[s > 0 ? `${s} étape${s > 1 ? "s" : ""} finie${s > 1 ? "s" : ""}` : "", c > 0 ? `${c} concurrent${c > 1 ? "s" : ""} repéré${c > 1 ? "s" : ""}${city ? ` à ${city}` : ""}` : ""].filter(Boolean).join(", ")}. Choisis ton forfait pour tout garder.`,
  keep: ["Ton plan, ta carte et tes étapes finies", "Tes actions de chaque jour, sans limite", "1 million de tokens par mois avec Spark"],
  trialEnds: (when: string) => `Ton essai se termine ${when}`,
  trialOver: "Ton essai est terminé",
  trialOverText: "Ton projet, ta carte et tout ce que tu as fait sont sauvegardés. Choisis ton forfait pour reprendre là où tu en étais.",
  trialKeep: "Choisis ton forfait pour garder ton projet et tout ce que tu as fait.",
  trialStatSteps: "étapes finies",
  trialStatComp: "concurrents",
  trialStatActions: "actions faites",
  trialStatMsg: "tokens restants",
  trialBilan: "Voir le bilan de mon projet",
  keepCta: "Garder mon projet",
  plans: "Voir les forfaits",
  week: "Cette semaine",
  steps: (n: number) => `${n} étape${n > 1 ? "s" : ""}`,
  weekDetail: "Le détail",
  weekNone: "Aucune étape finie sur cette période.",
  activity: "Activité",
  periods: ["Cette semaine", "4 semaines", "3 mois"],
  total: (n: number) => `${n} étape${n > 1 ? "s" : ""} finie${n > 1 ? "s" : ""}`,
  days: ["L", "M", "M", "J", "V", "S", "D"],
  curve: "Tes projets, 4 semaines",
  curveHint: "Étapes finies, tous projets",
  curveNone: "La courbe apparaît dès ta première étape finie.",
  news: "Actus et règles",
  newsNew: (n: number) => `${n} nouvelle${n > 1 ? "s" : ""}`,
  tokens: "Tokens",
  projects: "Tes projets",
  todayAction: "Ton action du jour",
  todayStep: "Ta prochaine étape",
  todayGo: "Je m'y mets",
  newProject: "+ Nouveau projet",
  used: (a: number, b: number) => `${a} / ${b} utilisés`,
  settings: "Réglages de l'accueil",
  showWeather: "Afficher la météo",
  showWidgets: "Afficher les widgets",
  account: "Compte et abonnement",
  tour: [
    ["Tes projets", "Touche un projet pour ouvrir sa Carte."],
    ["Tous tes projets en un coup d'œil", "Les étapes finies et les nouveautés, projet par projet."],
    ["Tes tokens", "Ton crédit du mois. Il se renouvelle le 1er."],
  ],
  next: "Suivant",
  done: "Terminé",
};
const EN: typeof FR = {
  hello: "Good morning",
  evening: "Good evening",
  trial: (d) => `Free trial · ${d} day${d > 1 ? "s" : ""} left`,
  trialText: "Choose a plan to keep your project and unlock everything.",
  trialLast: "Your trial ends tomorrow",
  trialDone: (s: number, c: number, city: string) =>
    `Done so far: ${[s > 0 ? `${s} step${s > 1 ? "s" : ""} finished` : "", c > 0 ? `${c} competitor${c > 1 ? "s" : ""} found${city ? ` in ${city}` : ""}` : ""].filter(Boolean).join(", ")}. Choose a plan to keep everything.`,
  keep: ["Your plan, your map and your finished steps", "Your daily actions, without limit", "1 million tokens a month with Spark"],
  trialEnds: (when: string) => `Your trial ends ${when}`,
  trialOver: "Your trial has ended",
  trialOverText: "Your project, your map and everything you did are saved. Choose a plan to pick up where you left off.",
  trialKeep: "Choose a plan to keep your project and everything you've done.",
  trialStatSteps: "steps done",
  trialStatComp: "competitors",
  trialStatActions: "actions done",
  trialStatMsg: "tokens left",
  trialBilan: "See my project summary",
  keepCta: "Keep my project",
  plans: "See plans",
  week: "This week",
  steps: (n) => `${n} step${n > 1 ? "s" : ""}`,
  weekDetail: "Details",
  weekNone: "No step finished in this period.",
  activity: "Activity",
  periods: ["This week", "4 weeks", "3 months"],
  total: (n: number) => `${n} step${n > 1 ? "s" : ""} finished`,
  days: ["M", "T", "W", "T", "F", "S", "S"],
  curve: "Your projects, 4 weeks",
  curveHint: "Steps finished, all projects",
  curveNone: "The chart appears after your first finished step.",
  news: "News and rules",
  newsNew: (n) => `${n} new`,
  tokens: "Tokens",
  projects: "Your projects",
  todayAction: "Today's action",
  todayStep: "Your next step",
  todayGo: "Let's go",
  newProject: "+ New project",
  used: (a, b) => `${a} / ${b} used`,
  settings: "Home settings",
  showWeather: "Show weather",
  showWidgets: "Show widgets",
  account: "Account and plan",
  tour: [
    ["Your projects", "Tap a project to open its map."],
    ["All your projects at a glance", "Finished steps and news, project by project."],
    ["Your tokens", "Your monthly credit. It renews on the 1st."],
  ],
  next: "Next",
  done: "Done",
};

const PREFS = "spark_home_prefs";
const TOUR = "spark_home_tour";

function startOfWeek(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export function HomeClient({
  firstName,
  weather,
  trialDaysLeft,
  trialStats = null,
  projects,
  maxIdeas,
  locksReady,
  unlockId,
  nextPath,
  done,
  news,
  today = null,
}: {
  firstName: string;
  weather: Weather | null;
  trialDaysLeft: number | null;
  trialStats?: { steps: number; competitors: number; city: string; actions: number; messagesLeft: number; endsAt: string } | null;
  projects: HistoryProject[];
  maxIdeas: number;
  locksReady: boolean;
  unlockId?: string;
  nextPath?: string;
  done: Done[];
  news: HomeNews[];
  today?: HomeToday | null;
}) {
  const en = useSiteLang() === "en";
  const t = en ? EN : FR;
  // Heure de fin calculée dans le navigateur (heure locale du client), après
  // l'affichage, pour éviter un écart avec la page préparée par le serveur.
  const [trialEnd, setTrialEnd] = useState<{ text: string; elapsed: number } | null>(null);
  useEffect(() => {
    if (!trialStats?.endsAt) return;
    const upd = () => setTrialEnd({ text: trialEndText(trialStats.endsAt, en ? "en" : "fr"), elapsed: trialElapsed(trialStats.endsAt) });
    upd();
    const id = setInterval(upd, 60_000);
    return () => clearInterval(id);
  }, [trialStats?.endsAt, en]);
  const locale = en ? "en-GB" : "fr-FR";
  const [now, setNow] = useState<Date | null>(null);
  const [sheet, setSheet] = useState<"activity" | "settings" | null>(null);
  const [period, setPeriod] = useState<7 | 28 | 90>(28);
  const [wx, setWx] = useState<Weather | null>(weather);
  const [prefs, setPrefs] = useState({ weather: true, widgets: true });
  const [tour, setTour] = useState<number | null>(null);
  const refs = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];

  // Heure : affichée côté navigateur seulement (heure locale du client).
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 15_000);
    try {
      const p = JSON.parse(localStorage.getItem(PREFS) || "null");
      if (p) setPrefs({ weather: p.weather !== false, widgets: p.widgets !== false });
      if (!localStorage.getItem(TOUR) && projects.length > 0) setTimeout(() => setTour(0), 700);
    } catch {
      // navigation privée
    }
    return () => clearInterval(id);
  }, [projects.length]);

  // Météo à la position de l'appareil (son village). Le navigateur demande
  // l'accord une seule fois ; sans accord, on garde la ville approximative
  // (adresse IP). Open-Meteo et geo.api.gouv.fr : gratuits, sans clé.
  useEffect(() => {
    if (!prefs.weather || typeof navigator === "undefined" || !navigator.geolocation) return;
    const KEY = "spark_wx";
    try {
      // Météo masquée dans les réglages : on ne demande jamais la position.
      if (JSON.parse(localStorage.getItem(PREFS) || "null")?.weather === false) return;
      const c = JSON.parse(localStorage.getItem(KEY) || "null");
      if (c && Date.now() - c.at < 30 * 60_000) {
        setWx(c.wx);
        return;
      }
    } catch {
      // rien
    }
    let stop = false;
    const locate = () =>
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const { latitude: lat, longitude: lon } = pos.coords;
          try {
            const [m, g] = await Promise.all([
              fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code`).then((r) => r.json()),
              fetch(`https://geo.api.gouv.fr/communes?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&fields=nom&format=json`).then((r) => r.json()).catch(() => []),
            ]);
            const temp = m?.current?.temperature_2m;
            const code = m?.current?.weather_code ?? -1;
            if (stop || typeof temp !== "number") return;
            const city = (Array.isArray(g) && g[0]?.nom) || weather?.city || "";
            const next: Weather = { city, temp: Math.round(temp), code, label: weatherLabel(code, en ? "en" : "fr") };
            setWx(next);
            localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), wx: next }));
          } catch {
            // on garde la météo approximative
          }
        },
        () => undefined,
        { maximumAge: 30 * 60_000, timeout: 8000 }
      );
    const perms = (navigator as Navigator & { permissions?: Permissions }).permissions;
    if (perms?.query) {
      perms
        .query({ name: "geolocation" as PermissionName })
        .then((st) => {
          if (st.state === "granted") locate();
          else if (st.state === "prompt" && !localStorage.getItem("spark_geo_asked")) {
            localStorage.setItem("spark_geo_asked", "1");
            locate();
          }
        })
        .catch(() => undefined);
    } else if (!localStorage.getItem("spark_geo_asked")) {
      localStorage.setItem("spark_geo_asked", "1");
      locate();
    }
    return () => {
      stop = true;
    };
  }, [prefs.weather, en, weather]);

  function savePrefs(next: typeof prefs) {
    setPrefs(next);
    try {
      localStorage.setItem(PREFS, JSON.stringify(next));
    } catch {
      // rien
    }
  }
  function endTour() {
    setTour(null);
    try {
      localStorage.setItem(TOUR, "1");
    } catch {
      // rien
    }
  }

  const weekStart = startOfWeek();
  const thisWeek = done.filter((d) => new Date(d.at) >= weekStart);
  const perDay = Array.from({ length: 7 }, (_, i) => thisWeek.filter((d) => (new Date(d.at).getDay() + 6) % 7 === i).length);
  const maxDay = Math.max(1, ...perDay);
  const titleOf = useMemo(() => new Map(projects.map((p) => [p.id, p.title])), [projects]);

  // Courbe : étapes finies cumulées sur 28 jours, une ligne par projet.
  const curve = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 27);
    // Seulement les projets actifs sur ces 4 semaines (pas de ligne plate).
    const ids = Array.from(new Set(done.filter((d) => new Date(d.at) >= start).map((d) => d.ideaId)));
    return ids.slice(0, COLORS.length).map((id, k) => {
      const days = Array.from({ length: 28 }, () => 0);
      for (const d of done) {
        if (d.ideaId !== id) continue;
        const i = Math.floor((new Date(d.at).getTime() - start.getTime()) / 86400000);
        if (i >= 0 && i < 28) days[i]++;
      }
      let c = 0;
      return { id, color: COLORS[k], title: titleOf.get(id) ?? "", points: days.map((v) => (c += v)) };
    });
  }, [done, titleOf]);
  const curveMax = Math.max(1, ...curve.map((c) => c.points[27]));
  const freshNews = news.filter((n) => n.fresh).length;

  const h = now?.getHours() ?? 12;
  const hello = `${h < 5 || h >= 18 ? t.evening : t.hello}${firstName ? ` ${firstName}` : ""}`;

  const tourTarget = tour !== null ? refs[tour].current : null;
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!tourTarget) return setRect(null);
    const r0 = tourTarget.getBoundingClientRect();
    if (r0.top < 70 || r0.bottom > window.innerHeight - 200) tourTarget.scrollIntoView({ block: "center" });
    const id = setTimeout(() => setRect(tourTarget.getBoundingClientRect()), 60);
    return () => clearTimeout(id);
  }, [tourTarget]);

  return (
    <div className="hm-wrap">
      <Styles />
      <section className="hm-lock">
        <BrandLogo size={44} style={{ margin: "0 auto 14px" }} />
        <div className="hm-date">{now ? now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }).replace(/^./, (c) => c.toUpperCase()) : "\u00a0"}</div>
        <div className="hm-time">{now ? now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : "\u00a0"}</div>
        <div className="hm-hello">{hello}</div>
        {prefs.weather && wx && (
          <div className="hm-weather">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
              {wx.code === 0 ? <><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></> : <path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.5 4.3 4.3 0 0 0 7 18z" />}
            </svg>
            {[wx.city ? (wx.approx ? `${en ? "Near" : "Vers"} ${wx.city}` : wx.city) : "", `${wx.temp}°`, wx.label].filter(Boolean).join(" · ")}
          </div>
        )}
      </section>

      {today && (
        <Link
          href={
            today.kind === "action"
              ? `/dashboard/quests?idea=${encodeURIComponent(today.ideaId)}`
              : `/dashboard?idea=${encodeURIComponent(today.ideaId)}`
          }
          prefetch={false}
          className="hm-today"
        >
          <span className="hm-today-k">{today.kind === "action" ? t.todayAction : t.todayStep}</span>
          <b>{today.title}</b>
          <span className="hm-today-f">
            <span>{today.project}</span>
            <span className="hm-today-go">
              {t.todayGo} <span aria-hidden>›</span>
            </span>
          </span>
        </Link>
      )}

      {/* Essai terminé (24/12) : plus d'heure passée ni de lien vers le
          bilan (bloqué après l'essai) ; on rassure et on mène aux forfaits. */}
      {trialDaysLeft === 0 && (
        <div className="hm-trial2">
          <Link href="/pricing" className="hm-t2-top">
            <b>{t.trialOver}</b>
            <p>{t.trialOverText}</p>
          </Link>
          <Link href="/pricing" className="hm-trial-b">{t.keepCta}</Link>
        </div>
      )}

      {trialDaysLeft !== null && trialDaysLeft > 0 && (
        <div className="hm-trial2">
          <Link href="/dashboard/bilan" className="hm-t2-top">
            <b>{trialEnd ? t.trialEnds(trialEnd.text) : t.trial(trialDaysLeft)}</b>
            <p>{t.trialKeep}</p>
            {trialStats && (
              <>
                <span className="hm-t2-bar">
                  <i style={{ width: `${Math.round((trialEnd?.elapsed ?? 0) * 100)}%` }} />
                </span>
                <span className="hm-t2-stats">
                  {[
                    [trialStats.steps, t.trialStatSteps],
                    [trialStats.competitors, t.trialStatComp],
                    [trialStats.actions, t.trialStatActions],
                    [trialStats.messagesLeft, t.trialStatMsg],
                  ].map(([v, l]) => (
                    <span key={String(l)}>
                      <b>{typeof v === "number" ? v.toLocaleString(locale) : v}</b>
                      <small>{l}</small>
                    </span>
                  ))}
                </span>
              </>
            )}
            <span className="hm-t2-link">
              {t.trialBilan}
              <span aria-hidden>›</span>
            </span>
          </Link>
          <Link href="/pricing" className="hm-trial-b">{t.keepCta}</Link>
        </div>
      )}

      {prefs.widgets && projects.length > 0 && (
        <div className="hm-widgets" ref={refs[1]}>
          <button className="hm-w wide" onClick={() => { setPeriod(28); setSheet("activity"); }}>
            <span className="hm-k"><span>{t.curve}</span><span>{t.curveHint}</span></span>
            {curve.length ? (
              <>
                <svg viewBox="0 0 280 80" preserveAspectRatio="none" className="hm-curve" aria-hidden>
                  {[0.25, 0.5, 0.75].map((y) => <line key={y} x1="0" x2="280" y1={80 * y} y2={80 * y} stroke="currentColor" strokeOpacity=".07" />)}
                  {curve.map((c) => (
                    <path
                      key={c.id}
                      d={c.points.map((v, i) => `${i ? "L" : "M"}${(i / 27) * 280},${78 - (v / curveMax) * 72}`).join(" ")}
                      fill="none"
                      stroke={c.color}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </svg>
                <div className="hm-legend">
                  {curve.map((c) => (
                    <span key={c.id}>
                      <i style={{ background: c.color }} />
                      {c.title} <b>{c.points[27]}</b>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className="hm-p">{t.curveNone}</p>
            )}
          </button>

          <button className="hm-w" onClick={() => { setPeriod(7); setSheet("activity"); }}>
            <span className="hm-k"><span>{t.week}</span></span>
            <div>
              <b className="hm-big">{t.steps(thisWeek.length)}</b>
              <div className="hm-bars">
                {perDay.map((v, i) => <i key={i} style={{ height: `${v ? 30 + (v / maxDay) * 70 : 12}%`, opacity: v ? 1 : 0.25 }} />)}
              </div>
              <div className="hm-days">{t.days.map((d, i) => <span key={i}>{d}</span>)}</div>
            </div>
          </button>

          <div className="hm-w" ref={refs[2]}>
            <span className="hm-k"><span>{t.tokens}</span></span>
            <TokenMeter variant="tile" />
          </div>

          {news.length > 0 && (
            <div className="hm-w full">
              <span className="hm-k"><span>{t.news}</span>{freshNews > 0 && <span style={{ color: "var(--line)" }}>{t.newsNew(freshNews)}</span>}</span>
              <div className="hm-news">
                {news.map((n, i) => (
                  <Link key={i} href={`/dashboard/actus?idea=${encodeURIComponent(n.ideaId)}`} prefetch={false}>
                    <i style={{ background: n.fresh ? "var(--line)" : "var(--border)" }} />
                    <span>
                      {n.title}
                      <small>{n.project}</small>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="hm-sec">
        <h2>{t.projects}</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button className="hm-gear" onClick={() => setSheet("settings")} aria-label={t.settings} title={t.settings}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
          </button>
          {projects.length < maxIdeas && (
            <Link href="/dashboard/new" className="hm-new">{t.newProject}</Link>
          )}
        </div>
      </div>
      <div className="hm-used">{t.used(projects.length, maxIdeas)}</div>
      <div ref={refs[0]}>
        <ProjectsHistory projects={projects} maxIdeas={maxIdeas} locksReady={locksReady} unlockId={unlockId} nextPath={nextPath} />
      </div>

      {sheet && (
        <div className="hm-veil" onClick={() => setSheet(null)}>
          <div className="hm-sheet" onClick={(e) => e.stopPropagation()}>
            {sheet === "activity" ? (
              <Activity done={done} period={period} setPeriod={setPeriod} titleOf={titleOf} t={t} locale={locale} />            ) : (
              <>
                <div className="hm-k2">{t.settings}</div>
                <label className="hm-row">
                  <span>{t.showWeather}</span>
                  <input type="checkbox" checked={prefs.weather} onChange={(e) => savePrefs({ ...prefs, weather: e.target.checked })} />
                </label>
                <label className="hm-row">
                  <span>{t.showWidgets}</span>
                  <input type="checkbox" checked={prefs.widgets} onChange={(e) => savePrefs({ ...prefs, widgets: e.target.checked })} />
                </label>
                <Link className="hm-row" href="/dashboard/settings" prefetch={false}>
                  <span>{t.account}</span>
                  <span>›</span>
                </Link>
              </>
            )}
          </div>
        </div>
      )}

      {tour !== null && (
        <div className="hm-tour" onClick={endTour}>
          {rect && <div className="hm-spot" style={{ left: rect.left - 6, top: rect.top - 6, width: rect.width + 12, height: Math.min(rect.height + 12, window.innerHeight - 40) }} />}
          <div
            className="hm-bubble"
            onClick={(e) => e.stopPropagation()}
            style={
              rect
                ? {
                    left: Math.max(16, Math.min(window.innerWidth - 316, rect.left)),
                    top: rect.bottom + 190 < window.innerHeight ? rect.bottom + 14 : Math.max(16, rect.top - 160),
                  }
                : { left: "50%", top: "50%", transform: "translate(-50%,-50%)" }
            }
          >
            <div className="hm-n">{tour + 1} / 3</div>
            <h4>{t.tour[tour][0]}</h4>
            <p>{t.tour[tour][1]}</p>
            <div style={{ textAlign: "right", marginTop: 12 }}>
              <button
                className="hm-tb"
                onClick={() => {
                  let n = tour + 1;
                  while (n < 3 && !refs[n].current) n++;
                  if (n >= 3) endTour();
                  else setTour(n);
                }}
              >
                {tour >= 2 || (tour === 1 && !refs[2].current) ? t.done : t.next}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Fiche « Activité » : la courbe de tous les projets sur 7 jours, 4 semaines
// ou 3 mois, et la liste des étapes finies. Tout vient de la base.
function Activity({
  done,
  period,
  setPeriod,
  titleOf,
  t,
  locale,
}: {
  done: Done[];
  period: 7 | 28 | 90;
  setPeriod: (p: 7 | 28 | 90) => void;
  titleOf: Map<string, string>;
  t: typeof FR;
  locale: string;
}) {
  // « Cette semaine » : du lundi au dimanche, comme le widget.
  const start = period === 7 ? startOfWeek() : new Date();
  if (period !== 7) {
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (period - 1));
  }
  const inPeriod = done.filter((d) => new Date(d.at) >= start);
  const ids = Array.from(new Set(inPeriod.map((d) => d.ideaId))).slice(0, COLORS.length);
  const lines = ids.map((id, k) => {
    const days = Array.from({ length: period }, () => 0);
    for (const d of inPeriod) {
      if (d.ideaId !== id) continue;
      const i = Math.floor((new Date(d.at).getTime() - start.getTime()) / 86400000);
      if (i >= 0 && i < period) days[i]++;
    }
    let c = 0;
    return { id, color: COLORS[k], points: days.map((v) => (c += v)) };
  });
  const max = Math.max(1, ...lines.map((l) => l.points[period - 1]));
  const W = 400, H = 150;
  const X = (i: number) => (i / Math.max(1, period - 1)) * W;
  const Y = (v: number) => H - 6 - (v / max) * (H - 16);
  const smooth = (a: number[]) =>
    a
      .map((v, i) => {
        if (!i) return `M${X(0)},${Y(v)}`;
        const cx = (X(i - 1) + X(i)) / 2;
        return `C${cx},${Y(a[i - 1])} ${cx},${Y(v)} ${X(i)},${Y(v)}`;
      })
      .join(" ");
  const fmt = (d: Date) => d.toLocaleDateString(locale, period === 7 ? { weekday: "short" } : { day: "numeric", month: "short" });

  return (
    <>
      <div className="hm-k2">{t.activity}</div>
      <div className="hm-sbig">{t.total(inPeriod.length)}</div>
      <div className="hm-seg">
        {([7, 28, 90] as const).map((p, i) => (
          <button key={p} className={period === p ? "on" : ""} onClick={() => setPeriod(p)}>
            {t.periods[i]}
          </button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="hm-big-curve" preserveAspectRatio="none" aria-hidden>
        {[0.25, 0.5, 0.75].map((y) => <line key={y} x1="0" x2={W} y1={H * y} y2={H * y} stroke="currentColor" strokeOpacity=".07" />)}
        {lines.map((l) => (
          <path key={l.id} d={smooth(l.points)} fill="none" stroke={l.color} strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div className="hm-axis">
        <span>{fmt(start)}</span>
        <span>{fmt(period === 7 ? new Date(start.getTime() + 6 * 86400000) : new Date())}</span>
      </div>
      <div className="hm-legend" style={{ marginTop: 10 }}>
        {lines.map((l) => (
          <span key={l.id}>
            <i style={{ background: l.color }} />
            {titleOf.get(l.id)} <b>{l.points[period - 1]}</b>
          </span>
        ))}
      </div>
      <div className="hm-h4">{t.weekDetail}</div>
      {inPeriod.length === 0 && <p className="hm-p">{t.weekNone}</p>}
      {inPeriod.slice(0, 60).map((d, i) => (
        <Link key={i} className="hm-row" href={`/dashboard/quests?idea=${encodeURIComponent(d.ideaId)}`} prefetch={false}>
          <span>
            {d.title}
            <small>{titleOf.get(d.ideaId)}</small>
          </span>
          <span>{fmt(new Date(d.at))}</span>
        </Link>
      ))}
    </>
  );
}

function Styles() {
  return (
    <style>{`
.hm-wrap{position:relative;z-index:2;max-width:900px;margin:0 auto;padding:40px 18px 80px;color:var(--text)}
.hm-lock{text-align:center;padding:56px 0 28px}
.hm-date{font-size:17px;font-weight:600;color:var(--text-soft,var(--text))}
.hm-time{font-size:clamp(84px,17vw,150px);font-weight:200;letter-spacing:-.04em;line-height:1;margin-top:4px;background:linear-gradient(180deg,var(--text),rgba(var(--line-rgb),.75));-webkit-background-clip:text;background-clip:text;color:transparent;font-variant-numeric:tabular-nums}
.hm-hello{font-size:19px;margin-top:14px;font-weight:600}
.hm-weather{display:inline-flex;align-items:center;gap:8px;margin-top:14px;padding:7px 14px;border-radius:999px;background:rgba(var(--panel-rgb),.72);backdrop-filter:blur(14px);border:1px solid var(--border);font-size:14px;color:var(--text-soft,var(--text))}
.hm-today{display:flex;flex-direction:column;gap:6px;margin-bottom:12px;padding:16px 18px;border-radius:22px;border:1px solid rgba(var(--line-rgb),.4);background:linear-gradient(135deg,rgba(var(--line-rgb),.14),rgba(var(--line2-rgb),.1)),var(--panel);color:var(--text);text-decoration:none;transition:border-color .15s,transform .15s}
.hm-today:hover{border-color:rgba(var(--line-rgb),.7);transform:translateY(-1px)}
.hm-today-k{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--line)}
.hm-today>b{font-size:18px;line-height:1.3;letter-spacing:-.01em}
.hm-today-f{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:4px;font-size:13px;color:var(--muted)}
.hm-today-f>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.hm-today-go{flex:none;font-weight:700;color:var(--text)}
.hm-trial2{display:flex;flex-direction:column;gap:10px;background:linear-gradient(135deg,rgba(var(--line-rgb),.12),rgba(var(--line2-rgb),.1)),var(--panel);border:1px solid var(--border);border-radius:22px;padding:16px}
.hm-t2-top{display:block;color:var(--text);text-decoration:none}
.hm-t2-top>b{font-size:17px;letter-spacing:-.01em}.hm-t2-top>p{font-size:13.5px;color:var(--text-soft,var(--text));margin-top:3px}
.hm-t2-bar{display:block;height:5px;border-radius:99px;background:rgba(var(--tint-rgb),.12);margin:14px 0 12px;overflow:hidden}
.hm-t2-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--line),var(--line2))}
.hm-t2-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.hm-t2-stats>span{display:grid;gap:2px;text-align:center;padding:10px 4px;border-radius:12px;background:rgba(var(--tint-rgb),.05);border:1px solid var(--border)}
.hm-t2-stats b{font-size:18px}.hm-t2-stats small{font-size:11px;color:var(--muted)}
.hm-t2-link{display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:13.5px;font-weight:600}
.hm-trial{display:flex;align-items:center;justify-content:space-between;gap:12px;background:linear-gradient(135deg,rgba(var(--line-rgb),.16),rgba(var(--line2-rgb),.14)),var(--panel);border:1px solid rgba(var(--line-rgb),.35);border-radius:22px;padding:14px 16px;margin-bottom:12px}
.hm-keep{list-style:none;display:grid;gap:5px;margin-top:9px}
.hm-keep li{font-size:13px;color:var(--text-soft);padding-left:15px;position:relative}
.hm-keep li::before{content:"";position:absolute;left:0;top:7px;width:6px;height:6px;border-radius:50%;background:var(--line)}
.hm-trial b{font-size:15px}.hm-trial p{font-size:13px;color:var(--text-soft,var(--text));margin-top:2px}
.hm-trial-b{background:var(--text);color:var(--bg);border-radius:12px;padding:10px 14px;font-weight:600;font-size:14px;white-space:nowrap;text-decoration:none;text-align:center}
.hm-widgets{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.hm-w{background:rgba(var(--panel-rgb),.72);backdrop-filter:blur(18px);border:1px solid var(--border);border-radius:24px;padding:15px;min-height:150px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;text-align:left;color:inherit;font-family:inherit;cursor:default;transition:border-color .25s}
button.hm-w{cursor:pointer}button.hm-w:hover{border-color:rgba(var(--line-rgb),.4)}
.hm-w.wide{grid-column:span 2}.hm-w.full{grid-column:1/-1;min-height:0}
.hm-k{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);display:flex;justify-content:space-between;gap:8px;width:100%}
.hm-k span:last-child:not(:first-child){font-weight:500;letter-spacing:0;text-transform:none}
.hm-big{font-size:26px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.hm-p{font-size:13.5px;color:var(--muted);line-height:1.5}
.hm-curve{width:100%;height:80px;display:block;color:var(--text)}
.hm-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12.5px}
.hm-legend span{color:var(--text-soft,var(--text));display:flex;align-items:center;gap:6px}
.hm-legend i{width:8px;height:8px;border-radius:50%}
.hm-legend b{color:var(--muted);font-weight:600}
.hm-bars{display:flex;gap:5px;align-items:flex-end;height:34px;margin-top:10px}
.hm-bars i{flex:1;border-radius:5px;background:linear-gradient(180deg,#22d3ee,#a855f7)}
.hm-days{display:flex;gap:5px;margin-top:4px}.hm-days span{flex:1;text-align:center;font-size:10.5px;color:var(--muted)}
.hm-news{display:flex;flex-direction:column;gap:9px}
.hm-news a{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.35;color:inherit;text-decoration:none}
.hm-news i{flex:none;width:7px;height:7px;border-radius:50%;margin-top:6px}
.hm-news small{display:block;font-size:11.5px;color:var(--muted);margin-top:2px}
.hm-sec{display:flex;justify-content:space-between;align-items:center;margin:34px 2px 2px}
.hm-sec h2{font-size:22px;letter-spacing:-.02em}
.hm-used{font-size:12px;color:var(--muted);margin:0 2px 12px}
.hm-new{font-size:13.5px;font-weight:600;border:1px solid var(--border);background:rgba(var(--panel-rgb),.72);border-radius:10px;padding:8px 12px;color:var(--text);text-decoration:none}
.hm-gear{width:36px;height:36px;border-radius:10px;border:1px solid var(--border);background:rgba(var(--panel-rgb),.72);color:var(--muted);display:flex;align-items:center;justify-content:center;cursor:pointer}
.hm-veil{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.42);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px}
.hm-sheet{width:min(440px,100%);max-height:86vh;overflow:auto;background:var(--panel);border:1px solid var(--border);border-radius:24px;padding:22px;animation:hmpop .25s cubic-bezier(.2,.9,.3,1.15)}
@keyframes hmpop{from{transform:scale(.95);opacity:.4}}
.hm-k2{font-size:11.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:6px}
.hm-sbig{font-size:30px;font-weight:700;letter-spacing:-.02em}
.hm-h4{font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);font-weight:600;margin:18px 0 4px}
.hm-seg{display:flex;padding:3px;border:1px solid var(--border);border-radius:11px;background:var(--surface-subtle);margin:14px 0 12px}
.hm-seg button{flex:1;font-size:13px;font-weight:600;padding:7px 8px;border-radius:8px;color:var(--muted);background:none;border:none;cursor:pointer;font-family:inherit}
.hm-seg button.on{background:var(--text);color:var(--bg)}
.hm-big-curve{width:100%;height:150px;display:block;color:var(--text)}
.hm-axis{display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);margin-top:4px}
.hm-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:11px 0;border-top:1px solid var(--border);font-size:14px;color:inherit;text-decoration:none;cursor:pointer}
.hm-row small{display:block;font-size:12px;color:var(--muted);margin-top:2px}
.hm-row > span:last-child{color:var(--muted);white-space:nowrap}
.hm-row input{width:18px;height:18px;accent-color:var(--line)}
.hm-tour{position:fixed;inset:0;z-index:95}
.hm-spot{position:fixed;border-radius:20px;box-shadow:0 0 0 9999px rgba(0,0,0,.55),0 0 0 2px rgba(var(--line-rgb),.8);pointer-events:none;transition:all .35s}
.hm-bubble{position:fixed;width:min(300px,calc(100% - 32px));background:var(--panel);border:1px solid var(--border);border-radius:18px;padding:15px;box-shadow:0 20px 60px rgba(0,0,0,.4);animation:hmpop .3s cubic-bezier(.2,.9,.3,1.2)}
.hm-n{font-size:11.5px;color:var(--muted);font-weight:700}
.hm-bubble h4{font-size:16px;margin:4px 0}
.hm-bubble p{font-size:14px;color:var(--text-soft,var(--text));line-height:1.45}
.hm-tb{background:var(--text);color:var(--bg);border-radius:10px;padding:8px 14px;font-weight:600;font-size:13.5px;border:none;cursor:pointer;font-family:inherit}
@media(max-width:700px){.hm-widgets{grid-template-columns:1fr 1fr}.hm-lock{padding-top:64px}.hm-trial{flex-direction:column;align-items:stretch}}
`}</style>
  );
}
