import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess, TRIAL_DURATION_MS } from "@/lib/trial";
import { requireProjectOpen } from "@/lib/project-lock";
import { TRIAL_MESSAGE_LIMIT, trialMessagesUsedCount } from "@/lib/trial-messages";
import { TRIAL_OPEN_STEPS } from "@/lib/trial-map";
import { rankCompetitors } from "@/lib/market-threat";
import { CRITERIA, type SchemaResult } from "@/lib/ai/schema-generator";
import type { MarketScan } from "@/lib/market-types";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { TrialUpsell } from "@/components/TrialUpsell";

// ---------------------------------------------------------------------------
// Bilan du projet pendant l'essai (23/12, Raphaël) : ouvert depuis la carte
// « Ton essai se termine… » de l'Accueil. Tout ce que Spark a préparé et ce
// que le client a déjà fait, puis les forfaits. Lecture seule, aucun appel IA.
// ---------------------------------------------------------------------------
export const dynamic = "force-dynamic";

const T = {
  fr: {
    kicker: "Bilan de ton essai",
    score: "Note de ton projet",
    prepared: "Ce que Spark a préparé pour toi",
    steps: "étapes dans ton plan",
    open: (n: number) => `dont ${n} ouvertes pendant l'essai`,
    comp: "concurrents trouvés",
    in: (c: string) => (c ? `à ${c}` : "autour de toi"),
    actions: "actions faites",
    msgs: "messages restants",
    msgsSub: "avec Spark",
    brief: "Ton projet en bref",
    plan: "Ton plan",
    done: "Faite",
    openTag: "Ouverte",
    lockTag: "Starter",
    rivals: "Tes concurrents les plus proches",
    rivalsMore: (n: number) => `et ${n} autres, déjà trouvés`,
    keep: "Ton projet reste sur ton compte",
    keepText: "Ton plan, ta carte, tes actions et tes conversations restent enregistrés. Choisis ton forfait pour tout ouvrir et continuer là où tu en es.",
    ends: (d: string) => `Ton essai se termine le ${d}.`,
    map: "Ouvrir ma carte",
  },
  en: {
    kicker: "Your trial summary",
    score: "Your project's score",
    prepared: "What Spark prepared for you",
    steps: "steps in your plan",
    open: (n: number) => `${n} of them open during the trial`,
    comp: "competitors found",
    in: (c: string) => (c ? `in ${c}` : "around you"),
    actions: "actions done",
    msgs: "messages left",
    msgsSub: "with Spark",
    brief: "Your project at a glance",
    plan: "Your plan",
    done: "Done",
    openTag: "Open",
    lockTag: "Starter",
    rivals: "Your closest competitors",
    rivalsMore: (n: number) => `and ${n} more, already found`,
    keep: "Your project stays on your account",
    keepText: "Your plan, your map, your actions and your conversations are saved. Choose a plan to unlock everything and pick up where you left off.",
    ends: (d: string) => `Your trial ends on ${d}.`,
    map: "Open my map",
  },
};

const CRITERIA_EN: Record<string, string> = {
  probleme_resolu: "Problem solved",
  cible: "Target customers",
  concurrence: "Competition",
  differenciation: "Possible differentiation",
  complexite: "How hard it is to build",
  modele_revenu: "Revenue model",
};

export default async function BilanPage({ searchParams }: { searchParams: { idea?: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) redirect("/dashboard/settings?blocked=1");
  if (user.subscriptionStatus !== "TRIAL") redirect("/dashboard/ideas");

  const idea =
    (searchParams.idea ? await db.idea.findFirst({ where: { id: searchParams.idea, userId: user.id } }) : null) ??
    (await db.idea.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }));
  if (!idea) redirect("/dashboard/new");
  await requireProjectOpen(idea.id, `/dashboard/bilan?idea=${idea.id}`);

  const lang = user.language === "en" ? "en" : "fr";
  const t = T[lang];
  let schema: (SchemaResult & { market?: MarketScan }) | null = null;
  try {
    schema = JSON.parse(idea.schemaData);
  } catch {
    schema = null;
  }
  const todos = (schema?.nodes ?? []).filter((n) => n.type === "todo");
  const market = schema?.market ?? null;
  const total = market?.groups.find((g) => !g.wide)?.total ?? 0;
  const top = rankCompetitors(market).slice(0, 3);
  const actions = await db.quest.count({ where: { ideaId: idea.id, status: "DONE" } });
  const msgsLeft = Math.max(0, TRIAL_MESSAGE_LIMIT - (await trialMessagesUsedCount(user.id)));
  const endDate = user.trialStartedAt
    ? new Date(user.trialStartedAt.getTime() + TRIAL_DURATION_MS).toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Paris",
      })
    : null;
  const score = typeof schema?.overallScore === "number" ? schema.overallScore : null;
  const crit = CRITERIA.map((c) => ({ key: c.key, label: lang === "en" ? CRITERIA_EN[c.key] ?? c.label : c.label, v: schema?.criteria?.[c.key] })).filter(
    (c) => c.v && typeof c.v.note === "string"
  );

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav />
      <main className="bl">
        <style>{CSS}</style>
        <div className="bl-k">{t.kicker}</div>
        <h1 className="bl-h1">{schema?.projectTitle ?? idea.title}</h1>
        {(market?.city || score !== null) && (
          <p className="bl-sub">
            {[market?.city, score !== null ? `${t.score} : ${score.toLocaleString(lang === "en" ? "en-GB" : "fr-FR", { maximumFractionDigits: 1 })}/10` : ""]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}

        <h2 className="bl-h2">{t.prepared}</h2>
        <div className="bl-tiles">
          <div className="bl-card bl-tile">
            <b>{todos.length}</b>
            <span>{t.steps}</span>
            <small>{t.open(Math.min(TRIAL_OPEN_STEPS, todos.length))}</small>
          </div>
          <div className="bl-card bl-tile">
            <b>{total}</b>
            <span>{t.comp}</span>
            <small>{t.in(market?.city ?? "")}</small>
          </div>
          <div className="bl-card bl-tile">
            <b>{actions}</b>
            <span>{t.actions}</span>
          </div>
          <div className="bl-card bl-tile">
            <b>{msgsLeft}</b>
            <span>{t.msgs}</span>
            <small>{t.msgsSub}</small>
          </div>
        </div>

        {crit.length > 0 && (
          <>
            <h2 className="bl-h2">{t.brief}</h2>
            <div className="bl-card">
              {crit.map((c) => (
                <div key={c.key} className="bl-row">
                  <div className="bl-rh">
                    <b>{c.label}</b>
                    <span className="bl-dots" aria-label={`${c.v!.score}/5`}>
                      {[1, 2, 3, 4, 5].map((i) => (
                        <i key={i} className={i <= (c.v!.score ?? 0) ? "on" : ""} />
                      ))}
                    </span>
                  </div>
                  <p>{c.v!.note}</p>
                </div>
              ))}
            </div>
          </>
        )}

        {todos.length > 0 && (
          <>
            <h2 className="bl-h2">{t.plan}</h2>
            <div className="bl-card">
              {todos.map((n, i) => (
                <Link key={n.id} href={`/dashboard?idea=${idea.id}`} className="bl-step">
                  <span className="bl-num">{i + 1}</span>
                  <span className="bl-st">{n.label}</span>
                  <em className={n.done ? "ok" : i < TRIAL_OPEN_STEPS ? "" : "lk"}>
                    {n.done ? t.done : i < TRIAL_OPEN_STEPS ? t.openTag : t.lockTag}
                  </em>
                </Link>
              ))}
            </div>
          </>
        )}

        {top.length > 0 && (
          <>
            <h2 className="bl-h2">{t.rivals}</h2>
            <div className="bl-card">
              {top.map((b) => (
                <Link key={b.siret} href={`/dashboard/concurrence?idea=${idea.id}`} className="bl-step">
                  <span className="bl-num">{b.name.slice(0, 2).toUpperCase()}</span>
                  <span className="bl-st">
                    {b.name}
                    <small>{b.address}</small>
                  </span>
                  {b.dist !== null && <em>{b.dist < 1 ? `${Math.round(b.dist * 1000)} m` : `${b.dist.toFixed(1).replace(".", lang === "en" ? "." : ",")} km`}</em>}
                </Link>
              ))}
              {total > top.length && <div className="bl-more">{t.rivalsMore(total - top.length)}</div>}
            </div>
          </>
        )}

        <div className="bl-card bl-keep">
          <b>{t.keep}</b>
          <p>{t.keepText}</p>
          {endDate && <p className="bl-end">{t.ends(endDate)}</p>}
          <Link href={`/dashboard?idea=${idea.id}`} className="btn-secondary" style={{ alignSelf: "flex-start", textDecoration: "none" }}>
            {t.map}
          </Link>
        </div>

        <TrialUpsell page="bilan" />
      </main>
    </div>
  );
}

const CSS = `
.bl{position:relative;z-index:2;max-width:1100px;margin:0 auto;padding:84px 20px 70px;color:var(--text)}
.bl-k{font-size:11.5px;letter-spacing:.09em;text-transform:uppercase;font-weight:700;color:var(--muted)}
.bl-h1{font-size:30px;line-height:1.2;letter-spacing:-.02em;margin-top:6px}
.bl-sub{font-size:14.5px;color:var(--text-soft,var(--text));margin-top:6px}
.bl-h2{font-size:18px;font-weight:650;margin:30px 0 12px}
.bl-card{background:var(--panel);border:1px solid var(--border);border-radius:18px}
.bl-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.bl-tile{display:grid;gap:3px;padding:16px}
.bl-tile b{font-size:26px;letter-spacing:-.02em}.bl-tile span{font-size:13.5px}.bl-tile small{font-size:12px;color:var(--muted)}
.bl-row{padding:14px 16px}.bl-row+.bl-row{border-top:1px solid var(--border)}
.bl-rh{display:flex;justify-content:space-between;align-items:center;gap:10px}
.bl-rh b{font-size:14.5px}.bl-row p{font-size:13.5px;color:var(--text-soft,var(--text));line-height:1.55;margin-top:4px}
.bl-dots{display:flex;gap:4px}.bl-dots i{width:8px;height:8px;border-radius:50%;background:rgba(var(--tint-rgb),.14)}.bl-dots i.on{background:var(--line)}
.bl-step{display:flex;align-items:center;gap:12px;padding:13px 16px;color:var(--text);text-decoration:none}
.bl-step+.bl-step{border-top:1px solid var(--border)}
.bl-num{flex:none;min-width:26px;height:26px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;background:rgba(var(--tint-rgb),.07);border:1px solid var(--border)}
.bl-st{flex:1;min-width:0;font-size:14px;display:grid;gap:2px}.bl-st small{font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bl-step em{flex:none;font-style:normal;font-size:11px;font-weight:700;color:var(--text-soft,var(--text));border:1px solid var(--border);border-radius:7px;padding:2px 8px}
.bl-step em.ok{color:var(--line)}.bl-step em.lk{color:var(--muted)}
.bl-more{padding:12px 16px;border-top:1px solid var(--border);font-size:13px;color:var(--muted)}
.bl-keep{display:flex;flex-direction:column;gap:6px;padding:18px;margin-top:30px}
.bl-keep b{font-size:16px}.bl-keep p{font-size:13.5px;color:var(--text-soft,var(--text));line-height:1.55}
.bl-end{color:var(--muted)!important;margin-bottom:6px}
@media(max-width:700px){.bl-tiles{grid-template-columns:1fr 1fr}.bl-h1{font-size:25px}}
`;
