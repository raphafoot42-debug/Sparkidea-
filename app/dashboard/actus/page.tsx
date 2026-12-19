import { redirect } from "next/navigation";
import { requireProjectOpen } from "@/lib/project-lock";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { NewsSpace } from "@/components/NewsSpace";
import { NEWS_RIGHTS, TIER_NAMES, tierLevelFor } from "@/lib/plan-rights";
import type { NewsFeed } from "@/lib/news-types";

// « Actus & règles » : un onglet du tableau de bord, par projet.
export default async function NewsPage({ searchParams }: { searchParams: { idea?: string } }) {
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

  // Projet protégé par un code d'accès : demandé avant d'entrer.
  await requireProjectOpen(idea.id, `/dashboard/actus?idea=${idea.id}`);
  let news: NewsFeed | null = null;
  let projectTitle = idea.title;
  try {
    const schema = JSON.parse(idea.schemaData) as { news?: NewsFeed; projectTitle?: string };
    news = schema.news ?? null;
    if (schema.projectTitle) projectTitle = schema.projectTitle;
  } catch {
    news = null;
  }

  const level = tierLevelFor(user);
  const rights = NEWS_RIGHTS[level];
  const nextAt = news ? new Date(new Date(news.fetchedAt).getTime() + rights.refreshEveryHours * 3600 * 1000) : null;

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
                href={`/dashboard/actus?idea=${i.id}`}
                className={i.id === idea.id ? "btn-primary" : "btn-secondary"}
                style={{ fontSize: 12, padding: "5px 12px", borderRadius: 999 }}
              >
                {i.title}
              </Link>
            ))}
          </div>
        )}
        <NewsSpace
          key={idea.id}
          ideaId={idea.id}
          projectTitle={projectTitle}
          initialNews={news}
          level={level}
          tierName={TIER_NAMES[level]}
          rights={rights}
          initialNextRefreshAt={nextAt && nextAt.getTime() > Date.now() ? nextAt.toISOString() : null}
        />
      </div>
    </div>
  );
}
