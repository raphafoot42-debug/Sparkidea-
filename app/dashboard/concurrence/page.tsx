import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { CompetitionSpace } from "@/components/CompetitionSpace";
import { marketRightsFor, nextRefreshAt } from "@/lib/market-watch";
import type { MarketScan } from "@/lib/market-types";

// Espace « Concurrence » : un onglet du tableau de bord, par projet.
export default async function CompetitionPage({ searchParams }: { searchParams: { idea?: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) redirect("/dashboard/settings?blocked=1");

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
          Aucun projet pour l&apos;instant.{" "}
          <Link href="/dashboard/new" style={{ color: "var(--line)" }}>
            Crée-en un →
          </Link>
        </div>
      </div>
    );
  }

  const idea = ideas.find((i) => i.id === searchParams.idea) ?? ideas[0];
  let market: MarketScan | null = null;
  let projectTitle = idea.title;
  try {
    const schema = JSON.parse(idea.schemaData) as { market?: MarketScan; projectTitle?: string };
    market = schema.market ?? null;
    if (schema.projectTitle) projectTitle = schema.projectTitle;
  } catch {
    market = null;
  }

  const rights = marketRightsFor(user);
  const next = nextRefreshAt(market, rights);

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav />
      <div style={{ position: "relative", zIndex: 2 }}>
        {ideas.length > 1 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", padding: "72px 20px 0" }}>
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
          initialMarket={market}
          rights={rights}
          initialNextRefreshAt={next ? next.toISOString() : null}
        />
      </div>
    </div>
  );
}
