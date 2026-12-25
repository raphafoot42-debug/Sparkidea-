import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SITE_LANG_COOKIE, toSiteLang } from "@/lib/site-lang";
import { rankCompetitors } from "@/lib/market-threat";
import { requireProjectOpen } from "@/lib/project-lock";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { CompetitionSpace } from "@/components/CompetitionSpace";
import { marketRightsFor, nextRefreshAt } from "@/lib/market-watch";
import { hideLockedEvents, stripPrivateMarket, type Differentiator, type MarketScan } from "@/lib/market-types";
import { placesEnabled } from "@/lib/places";
import { ensureMarketExtras } from "@/lib/competitors";

// Lecture des chiffres et du BODACC à la première visite : on laisse le temps.
export const maxDuration = 30;

// Espace « Concurrence » : un onglet du tableau de bord, par projet.
export default async function CompetitionPage({ searchParams }: { searchParams: { idea?: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) redirect("/dashboard/settings?blocked=1");

  const en = toSiteLang(cookies().get(SITE_LANG_COOKIE)?.value) === "en";

  const ideas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, schemaData: true },
  });

  if (ideas.length === 0) {
    return (
      <div style={{ position: "relative", minHeight: "100vh" }}>
        <AnimatedGrid intensity="discrete" />
        <DrawerNav />
        <div style={{ position: "relative", zIndex: 2, padding: "80px 40px", color: "var(--muted)" }}>
          {en ? "No project yet." : "Aucun projet pour l'instant."}{" "}
          <Link href="/dashboard/new" style={{ color: "var(--line)" }}>
            {en ? "Create one →" : "Crée-en un →"}
          </Link>
        </div>
      </div>
    );
  }

  const idea = ideas.find((i) => i.id === searchParams.idea) ?? ideas[0];

  // Projet protégé par un code d'accès : demandé avant d'entrer.
  await requireProjectOpen(idea.id, `/dashboard/concurrence?idea=${idea.id}`);
  let market: MarketScan | null = null;
  let projectTitle = idea.title;
  let differentiators: Differentiator[] = [];
  try {
    const schema = JSON.parse(idea.schemaData) as { market?: MarketScan; projectTitle?: string; differentiators?: Differentiator[] };
    market = schema.market ?? null;
    if (schema.projectTitle) projectTitle = schema.projectTitle;
    if (Array.isArray(schema.differentiators)) differentiators = schema.differentiators;
  } catch {
    market = null;
  }

  // Chiffres du marché et annonces BODACC : ajoutés aux projets qui ne les
  // ont pas encore, et relus au plus une fois par semaine. Gratuit, sans IA.
  const extras = await ensureMarketExtras(market);
  if (extras) {
    market = extras;
    try {
      const fresh = await db.idea.findUnique({ where: { id: idea.id }, select: { schemaData: true } });
      const latest = fresh ? (JSON.parse(fresh.schemaData) as Record<string, unknown>) : null;
      const latestMarket = latest?.market as MarketScan | undefined;
      // On n'écrit que si la recherche n'a pas changé entre-temps.
      if (latest && latestMarket && latestMarket.fetchedAt === extras.fetchedAt) {
        await db.idea.update({
          where: { id: idea.id },
          data: {
            schemaData: JSON.stringify({
              ...latest,
              market: {
                ...latestMarket,
                figures: extras.figures,
                events: extras.events,
                eventsCheckedAt: extras.eventsCheckedAt,
                ...(extras.center ? { center: extras.center } : {}),
                ...(extras.geoAt ? { geoAt: extras.geoAt, groups: extras.groups } : {}),
              },
            }),
          },
        });
      }
    } catch (err) {
      console.error("[concurrence] Enregistrement des chiffres impossible (non bloquant) :", err);
    }
  }

  const rights = marketRightsFor(user);
  const next = nextRefreshAt(market, rights);
  // Essai (23/12) : les 3 concurrents les plus menaçants en clair, les autres
  // restent comptés mais ne sont pas envoyés au navigateur (dès Starter).
  const trial = user.subscriptionStatus === "TRIAL";
  const clientMarket = market ? stripPrivateMarket(hideLockedEvents(market, rights.level < 1)) : null;
  const trialNearCount = clientMarket ? rankCompetitors(clientMarket).filter((b) => b.dist !== null && b.dist < 1).length : 0;

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav />
      <div style={{ position: "relative", zIndex: 2 }}>
        {ideas.length > 1 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", padding: "72px 20px 0", marginBottom: -56 }}>
            {ideas.map((i) => (
              <Link
                key={i.id}
                href={`/dashboard/concurrence?idea=${i.id}`}
                className={i.id === idea.id ? "btn-primary" : "btn-secondary"}
                style={{ fontSize: 12, padding: "5px 12px", borderRadius: 999 }}
              >
                {i.title}
              </Link>
            ))}
          </div>
        )}
        <CompetitionSpace
          key={idea.id}
          ideaId={idea.id}
          projectTitle={projectTitle}
          initialMarket={market ? (trial ? trialMarket(clientMarket!) : clientMarket) : null}
          trialNear={trial ? trialNearCount : null}
          rights={rights}
          initialNextRefreshAt={next ? next.toISOString() : null}
          photosEnabled={placesEnabled()}
          initialDifferentiators={differentiators}
          isTrial={trial}
        />
      </div>
    </div>
  );
}

function trialMarket(m: MarketScan): MarketScan {
  const keep = new Set(rankCompetitors(m).slice(0, 3).map((b) => b.siret));
  return { ...m, groups: m.groups.map((g) => ({ ...g, items: g.items.filter((it) => keep.has(it.siret)) })) };
}
