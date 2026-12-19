import { hasDashboardAccess } from "@/lib/trial";
import { requireProjectOpen } from "@/lib/project-lock";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { ProjectSwitcher } from "@/components/ProjectSwitcher";
import { AnalyseClient } from "@/components/AnalyseClient";
import { generateStrategicAnalysis, generateProgressSummary, type StrategicAnalysis } from "@/lib/ai/analysis-generator";
import type { SchemaResult } from "@/lib/ai/schema-generator";

export default async function AnalysePage({ 
  searchParams,
}: {
  searchParams: { idea?: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) {
    redirect("/dashboard/settings?blocked=1");
  }

  const allIdeas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true },
  });
  if (allIdeas.length === 0) redirect("/dashboard");

  const idea = searchParams.idea
    ? await db.idea.findFirst({ where: { id: searchParams.idea, userId: user.id } })
    : await db.idea.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
  const activeIdea = idea ?? (await db.idea.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }))!;

  // Projet protégé par un code d'accès : demandé avant d'entrer.
  await requireProjectOpen(activeIdea.id, `/dashboard/analyse?idea=${activeIdea.id}`);

  const [quests, checkIns] = await Promise.all([
    db.quest.findMany({
      where: { ideaId: activeIdea.id, status: "DONE", completedAt: { not: null } },
      select: { completedAt: true, track: true },
    }),
    db.checkIn.findMany({ where: { ideaId: activeIdea.id }, orderBy: { createdAt: "asc" } }),
  ]);

  const latest = checkIns[checkIns.length - 1];
  const schema = JSON.parse(activeIdea.schemaData) as SchemaResult;

  // Analyse stratégique — mise en cache sur l'idée elle-même (voir
  // prisma/schema.prisma, champ analysisData). Générée une seule fois,
  // jamais à chaque visite : c'est un document long et coûteux à produire
  // pour un contenu qui ne change pas tout seul entre deux visites.
  let strategicAnalysis: StrategicAnalysis;
  if (activeIdea.analysisData) {
    strategicAnalysis = JSON.parse(activeIdea.analysisData);
  } else {
    strategicAnalysis = await generateStrategicAnalysis(schema);
    await db.idea.update({
      where: { id: activeIdea.id },
      data: { analysisData: JSON.stringify(strategicAnalysis) },
    });
  }

  // Le paragraphe de progression, lui, reste léger et se régénère à
  // chaque visite — il dépend des chiffres qui évoluent en continu
  // (quêtes, check-ins), contrairement à l'analyse stratégique.
  const progressSummary = await generateProgressSummary(schema, {
    totalDone: quests.length,
    marketingDone: quests.filter((q) => q.track === "marketing").length,
    techniqueDone: quests.filter((q) => q.track === "technique").length,
    latestClients: latest?.clients ?? 0,
    latestRevenue: latest?.revenue ?? 0,
    latestAudience: latest?.audience ?? 0,
    checkInCount: checkIns.length,
  });

  return (
    <div style={{ position: "relative" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav />

      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "80px 20px 24px",
        }}
      >
        <ProjectSwitcher projects={allIdeas} activeIdeaId={activeIdea.id} />
      </div>

      <AnalyseClient
        ideaId={activeIdea.id}
        analysis={strategicAnalysis}
        progressSummary={progressSummary}
        quests={quests.map((q) => ({
          completedAt: (q.completedAt as Date).toISOString(),
          track: q.track as "marketing" | "technique",
        }))}
        checkIns={checkIns.map((c) => ({
          createdAt: c.createdAt.toISOString(),
          clients: c.clients,
          revenue: c.revenue,
          audience: c.audience,
        }))}
      />
    </div>
  );
}
