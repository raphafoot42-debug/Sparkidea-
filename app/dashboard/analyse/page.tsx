import crypto from "crypto";
import { hasDashboardAccess } from "@/lib/trial";
import { requireProjectOpen } from "@/lib/project-lock";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { ProjectSwitcher } from "@/components/ProjectSwitcher";
import { AnalyseClient } from "@/components/AnalyseClient";
import { generateProgressSummary, schemaHashOf } from "@/lib/ai/analysis-generator";
import { analysisLevelFor, analysisNeedsRefresh, patchAnalysis, readAnalysis } from "@/lib/analysis-store";
import { lastActivityAt, sparkReports } from "@/lib/action-data";
import { analysisForLevel, trialAnalysisFromSchema } from "@/lib/analysis-types";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Page Analyse (format 2, 19/12). Elle s'affiche tout de suite avec l'analyse
// enregistrée ; si elle manque ou n'est plus à jour, la page la fait préparer
// en arrière-plan (app/api/analyse/generate). Aucun appel IA lourd ici.
export default async function AnalysePage({ searchParams }: { searchParams: { idea?: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) redirect("/dashboard/settings?blocked=1");

  const allIdeas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true },
  });
  if (allIdeas.length === 0) redirect("/dashboard");

  const idea = searchParams.idea
    ? await db.idea.findFirst({ where: { id: searchParams.idea, userId: user.id } })
    : null;
  const activeIdea = idea ?? (await db.idea.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }))!;

  await requireProjectOpen(activeIdea.id, `/dashboard/analyse?idea=${activeIdea.id}`);

  const [done, pending, checkIns] = await Promise.all([
    db.quest.findMany({
      where: { ideaId: activeIdea.id, status: "DONE", completedAt: { not: null } },
      select: { completedAt: true, track: true },
    }),
    db.quest.findMany({ where: { ideaId: activeIdea.id, status: "PENDING" }, select: { title: true } }),
    db.checkIn.findMany({ where: { ideaId: activeIdea.id }, orderBy: { createdAt: "asc" } }),
  ]);

  const schema = JSON.parse(activeIdea.schemaData) as SchemaResult;
  const level = analysisLevelFor(user);
  const trial = user.subscriptionStatus === "TRIAL";
  const stored = readAnalysis(activeIdea.analysisData);
  const [activity, reports] = await Promise.all([lastActivityAt(activeIdea.id), sparkReports(activeIdea.id)]);
  // Essai (23/12) : pas d'analyse générée par l'IA. On montre la vraie page
  // avec ce que le plan contient déjà : forces, freins et priorité.
  const stale = trial ? false : analysisNeedsRefresh(stored, schemaHashOf(schema, activeIdea.rawInput), level, activity);

  // L'avis de Spark : réécrit seulement quand les actions ou les chiffres
  // changent (empreinte ci-dessous), sinon relu tel quel.
  let analysis = trial ? trialAnalysisFromSchema(schema) : stored;
  const latest = checkIns[checkIns.length - 1];
  if (!trial && stored && !stale && (done.length > 0 || checkIns.length > 0)) {
    const stats = {
      totalDone: done.length,
      marketingDone: done.filter((q) => q.track === "marketing").length,
      techniqueDone: done.filter((q) => q.track === "technique").length,
      clients: latest?.clients ?? 0,
      revenue: latest?.revenue ?? 0,
      audience: latest?.audience ?? 0,
      checkIns: checkIns.length,
    };
    const hash = crypto.createHash("sha256").update(JSON.stringify(stats)).digest("hex").slice(0, 24);
    if (stored.progress?.hash !== hash) {
      const text = await generateProgressSummary(schema.projectTitle, stats);
      if (text) {
        analysis = (await patchAnalysis(activeIdea.id, stored.generatedAt, (a) => ({ ...a, progress: { hash, text } }))) ?? stored;
      }
    }
  }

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
          padding: "80px 20px 0",
        }}
      >
        <ProjectSwitcher projects={allIdeas} activeIdeaId={activeIdea.id} />
      </div>

      <AnalyseClient
        ideaId={activeIdea.id}
        title={schema.projectTitle || activeIdea.title}
        score={schema.overallScore}
        level={level}
        initialAnalysis={analysis ? (trial ? analysis : analysisForLevel(analysis, level)) : null}
        trial={trial}
        stale={stale}
        reports={reports}
        pendingTitles={pending.map((q) => q.title)}
        quests={done.map((q) => ({
          completedAt: (q.completedAt as Date).toISOString(),
          track: q.track === "technique" ? "technique" : "marketing",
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
