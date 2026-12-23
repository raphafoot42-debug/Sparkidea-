"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { useSiteLang } from "@/components/LangProvider";
import { BrandLogo } from "@/components/BrandLogo";

// ---------------------------------------------------------------------------
// Page « Bienvenue » (24/12, Raphaël) : après l'inscription. Une seule vue,
// style Apple : le titre, l'analyse écrite (« Voir plus » pour tout lire),
// puis ce que le client va trouver. Aucun appel IA : tout vient de l'analyse
// déjà faite (sessionStorage). Les avis ne s'affichent QUE s'il y en a de vrais.
// ---------------------------------------------------------------------------

type Testimonial = { name: string; text: string; plan: string };
const TESTIMONIALS: Testimonial[] = [];

type Pending = {
  name?: string;
  verdict?: string;
  rawInput?: string;
  sealed?: string | null;
  schema?: {
    projectTitle?: string;
    overallScore?: number;
    criteria?: Record<string, { score: number; note: string }>;
    nodes?: { id: string; type?: string; label?: string }[];
    market?: { city?: string; groups?: { total: number; wide?: boolean }[] };
  };
};

const T = {
  fr: {
    title: "Analyse Spark Idea",
    hi: (n: string) => (n ? `Bonjour ${n}.` : "Bonjour."),
    note: (s: string) => `Note : ${s} sur 10`,
    more: "Voir plus",
    less: "Voir moins",
    findTitle: "Ce que tu vas trouver",
    find: [
      "Ta carte du projet, avec tes 3 premières fiches ouvertes",
      "3 actions tirées de ton plan",
      "Tes 3 concurrents les plus proches",
      "8 messages avec Spark",
    ],
    cta: "Commencer mon essai (4 jours)",
    noCard: "Sans carte bancaire.",
    subscribed: "Accéder à mon tableau de bord",
    noAccess: "Choisir mon forfait",
    dash: "Accéder à mon espace",
    starting: "Un instant...",
    full: "Ton forfait est déjà au maximum de projets : ce nouveau plan n'a pas été ajouté. Tu retrouves ton projet actuel.",
    reviews: "Ils ont testé Spark Idea",
    noPlan: "Ton espace est prêt.",
    planActive: (n: string) => `Forfait ${n} actif.`,
    planGives: "Ce que ton forfait te donne",
    planPoints: [
      ["Toutes les étapes de ton plan", "Des actions chaque jour", "Toute ta concurrence sur la carte"],
      ["Prévisionnel sur 12 mois", "Export PDF pour ta banque", "Annonces officielles de tes concurrents"],
      ["Spark s'en occupe", "Meilleur prix pour chaque achat", "Claude Opus 5.5"],
      ["Tout ton département", "Comment battre chaque concurrent", "Les actus dès leur publication"],
    ],
    planNames: ["Starter", "Pro", "Élite", "VIP"],
  },
  en: {
    title: "Spark Idea analysis",
    hi: (n: string) => (n ? `Hello ${n}.` : "Hello."),
    note: (s: string) => `Score: ${s} out of 10`,
    more: "Read more",
    less: "Show less",
    findTitle: "What you'll find",
    find: [
      "Your project map, with your first 3 cards open",
      "3 actions from your plan",
      "Your 3 closest competitors",
      "8 messages with Spark",
    ],
    cta: "Start my trial (4 days)",
    noCard: "No credit card.",
    subscribed: "Go to my dashboard",
    noAccess: "Choose my plan",
    dash: "Go to my space",
    starting: "One moment...",
    full: "Your plan is already at the maximum number of projects: this new plan was not added. You keep your current project.",
    reviews: "They tested Spark Idea",
    noPlan: "Your space is ready.",
    planActive: (n: string) => `${n} plan active.`,
    planGives: "What your plan gives you",
    planPoints: [
      ["Every step of your plan", "Actions every day", "All your competitors on the map"],
      ["12-month forecast", "PDF export for your bank", "Your competitors' official notices"],
      ["Spark handles it", "Best price for every purchase", "Claude Opus 5.5"],
      ["Your whole département", "How to beat each competitor", "News as soon as it's published"],
    ],
    planNames: ["Starter", "Pro", "Élite", "VIP"],
  },
};

export default function WelcomePage() {
  const router = useRouter();
  const lang = useSiteLang() === "en" ? "en" : "fr";
  const t = T[lang];
  const [starting, setStarting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [noAccess, setNoAccess] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [open, setOpen] = useState(false);
  const [shownScore, setShownScore] = useState(0);
  const [level, setLevel] = useState(0);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d: { loggedIn?: boolean; subscribed?: boolean; hasAccess?: boolean; level?: number }) => {
        setSubscribed(!!d.subscribed);
        if (typeof d.level === "number") setLevel(d.level);
        setNoAccess(!!d.loggedIn && !d.hasAccess);
      })
      .catch(() => {});
    try {
      const raw = sessionStorage.getItem("spark_pending_schema");
      setPending(raw ? (JSON.parse(raw) as Pending) : null);
    } catch {
      setPending(null);
    }
  }, []);

  // La note monte de 0 à sa valeur (sans animation si le téléphone la refuse).
  useEffect(() => {
    const target = typeof pending?.schema?.overallScore === "number" ? pending.schema.overallScore : null;
    if (target === null) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShownScore(target);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 1000);
      setShownScore(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pending]);

  // Enregistre le plan, puis Accueil. Rien ne change côté base.
  async function handleStart() {
    setStarting(true);
    try {
      const raw = sessionStorage.getItem("spark_pending_schema");
      const saved = raw ? (JSON.parse(raw) as Pending & { sealed?: string | null }) : null;
      const res = await fetch("/api/ideas/start-trial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          saved
            ? { rawInput: saved.rawInput, schemaData: saved.schema, sealed: saved.sealed ?? null }
            : { rawInput: "", schemaData: null }
        ),
      });
      const data = (await res.json().catch(() => ({}))) as { ideaId?: string | null; full?: boolean };
      if (res.ok) sessionStorage.removeItem("spark_pending_schema");
      if (data.full) window.alert(t.full);
      if (noAccess) {
        router.push("/pricing");
        return;
      }
      if (data.ideaId) {
        router.push("/dashboard/ideas");
        return;
      }
    } catch {
      // Même si la sauvegarde échoue, on laisse entrer : le projet peut se refaire.
    }
    router.push("/dashboard");
  }

  const s = pending?.schema ?? null;
  const name = (pending?.name ?? "").trim();
  const score = typeof s?.overallScore === "number" ? s.overallScore : null;
  const verdict = (pending?.verdict ?? "").trim();
  const scoreText = shownScore.toLocaleString(lang === "en" ? "en-GB" : "fr-FR", { maximumFractionDigits: 1 });
  const ctaLabel = subscribed ? t.subscribed : noAccess ? t.noAccess : t.cta;
  const planName = t.planNames[Math.min(level, 3)];
  const planPoints = t.planPoints[Math.min(level, 3)];
  const longText = verdict.length > 220;

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <style>{CSS}</style>
      <main className="wl">
        {!s ? (
          <>
            <h1 className="wl-title wl-in">{t.noPlan}</h1>
            <button onClick={() => handleStart()} disabled={starting} className="wl-cta wl-in">
              {starting ? t.starting : `${t.dash} →`}
            </button>
          </>
        ) : (
          <>
            <div className="wl-in" style={{ marginBottom: 18 }}>
              <BrandLogo size={64} />
            </div>
            <p className="wl-hi wl-in">{t.hi(name)}</p>
            <h1 className="wl-title wl-in">{t.title}</h1>
            {score !== null && <p className="wl-note wl-in">{t.note(scoreText)}</p>}

            {verdict && (
              <section className="wl-text wl-in">
                <p className={!open && longText ? "wl-clamp" : ""}>{verdict}</p>
                {longText && (
                  <button type="button" className="wl-more" onClick={() => setOpen((v) => !v)}>
                    {open ? t.less : t.more}
                  </button>
                )}
              </section>
            )}

            {subscribed ? (
              <section className="wl-find wl-in">
                <h2 className="wl-findt">{t.planActive(planName)}</h2>
                <h3 className="wl-plan">{t.planGives}</h3>
                <ul>
                  {planPoints.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : (
              <section className="wl-find wl-in">
                <h2 className="wl-findt">{t.findTitle}</h2>
                <ul>
                  {t.find.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            )}

            <div className="wl-actions wl-in">
              <button onClick={() => handleStart()} disabled={starting} className="wl-cta">
                {starting ? t.starting : `${ctaLabel} →`}
              </button>
              {!subscribed && !noAccess && <p className="wl-sub">{t.noCard}</p>}
            </div>

            {TESTIMONIALS.length > 0 && (
              <section className="wl-find wl-in">
                <h2 className="wl-findt">{t.reviews}</h2>
                {TESTIMONIALS.map((r) => (
                  <blockquote key={r.name}>
                    &quot;{r.text}&quot;
                    <small>
                      {r.name} · {r.plan}
                    </small>
                  </blockquote>
                ))}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

const CSS = `
.wl{position:relative;z-index:2;max-width:640px;margin:0 auto;padding:88px 24px 72px;color:var(--text);text-align:center;display:flex;flex-direction:column;align-items:center}
.wl-in{animation:wlIn .6s cubic-bezier(.2,.7,.2,1) both}
@keyframes wlIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion: reduce){.wl-in{animation:none}}
.wl-hi{font-size:17px;color:var(--muted);margin:0}
.wl-title{font-size:clamp(40px,7vw,56px);line-height:1.05;letter-spacing:-.035em;font-weight:700;margin:8px 0 14px;background:linear-gradient(90deg,var(--text) 0%,var(--line) 60%,var(--line2) 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.wl-note{font-size:17px;color:var(--text-soft,var(--text));margin:0 0 40px}
.wl-text{max-width:560px;margin:0 0 56px}
.wl-text p{font-size:19px;line-height:1.6;color:var(--text);margin:0}
.wl-clamp{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.wl-more{margin-top:12px;background:none;border:none;font:inherit;font-size:16px;font-weight:600;color:var(--line);cursor:pointer;padding:4px 0}
.wl-plan{font-size:19px;font-weight:600;margin:0 0 6px;letter-spacing:-.01em}
.wl-find{width:100%;max-width:560px;border-top:1px solid var(--border);padding-top:28px;margin-bottom:44px;text-align:left}
.wl-findt{font-size:13px;letter-spacing:.06em;text-transform:uppercase;font-weight:700;color:var(--muted);margin:0 0 14px}
.wl-find ul{list-style:none;margin:0;padding:0;display:grid;gap:0}
.wl-find li{font-size:19px;line-height:1.4;padding:14px 0;border-bottom:1px solid var(--border)}
.wl-find li:last-child{border-bottom:none}
.wl-find blockquote{margin:0 0 18px;font-size:17px;line-height:1.55}
.wl-find blockquote small{display:block;font-size:13px;color:var(--muted);margin-top:6px}
.wl-actions{display:flex;flex-direction:column;align-items:center;gap:12px}
.wl-cta{border:none;border-radius:999px;padding:16px 34px;font:inherit;font-size:17px;font-weight:600;color:#05070a;background:linear-gradient(90deg,var(--line),var(--line2));cursor:pointer;min-width:280px}
.wl-cta:disabled{opacity:.6;cursor:default}
.wl-sub{font-size:13px;color:var(--muted);margin:0}
`;
