import { redirect } from "next/navigation";
import { requireProjectOpen } from "@/lib/project-lock";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { BusinessPlanSpace } from "@/components/BusinessPlanSpace";
import { tierLevelFor, schemaForClient } from "@/lib/plan-rights";
import { analysisLevelFor } from "@/lib/analysis-store";
import { bpForClient, bpInputHash, bpNextAt } from "@/lib/business-plan";
import { canExportPdf } from "@/lib/plan-limits";
import { giftFor, sparkCanDo } from "@/lib/action-types";
import { giftUsed } from "@/lib/action-data";
import { previewFromNodes, previewOfDeepPlan, type DeepPlan, type DeepPlanPreview } from "@/lib/deep-plan-types";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// « Business plan » (ex-Plan approfondi) : un onglet du tableau de bord, par
// projet. Règles dans lib/business-plan.ts.
export default async function DeepPlanPage({ searchParams }: { searchParams: { idea?: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) redirect("/dashboard/settings?blocked=1");

  const ideas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, schemaData: true },
  });
  if (ideas.length === 0) redirect("/dashboard");

  const idea = ideas.find((i) => i.id === searchParams.idea) ?? ideas[0];

  // Projet protégé par un code d'accès : demandé avant d'entrer.
  await requireProjectOpen(idea.id, `/dashboard/plan?idea=${idea.id}`);
  let schema: (SchemaResult & { deep?: DeepPlan; deepPreview?: DeepPlanPreview }) | null = null;
  let projectTitle = idea.title;
  try {
    schema = JSON.parse(idea.schemaData);
    if (schema?.projectTitle) projectTitle = schema.projectTitle;
  } catch {
    schema = null;
  }
  const deep = schema?.deep ?? null;

  const trial = user.subscriptionStatus === "TRIAL";
  const bpLevel = trial ? 0 : analysisLevelFor(user);
  const checkins = await db.checkIn.findMany({
    where: { ideaId: idea.id },
    orderBy: { createdAt: "asc" },
    select: { clients: true, revenue: true, createdAt: true },
  });
  const raw = await db.idea.findUnique({ where: { id: idea.id }, select: { rawInput: true } });
  const hash = schema ? bpInputHash(schema, raw?.rawInput ?? "", checkins) : "";
  const { at, changed } = bpNextAt(deep, bpLevel, hash);
  // Essai : seulement l'aperçu (aucun montant envoyé au navigateur).
  // Essai : les postes tirés des fiches du plan, sans IA ni montant.
  const preview = trial ? (deep ? previewOfDeepPlan(deep) : previewFromNodes(schema?.nodes, user.language === "en")) : null;
  const visibleDeep = !trial && deep ? bpForClient(deep, bpLevel) : null;
  const needsUpdate = trial ? false : !deep || (changed && !at);

  // « Spark s'en occupe » : Élite et plus, ou le cadeau du mois (Pro, fêtes).
  let sparkMode: "do" | "gift" | "none" = "none";
  if (!trial) {
    if (sparkCanDo(bpLevel)) sparkMode = "do";
    else {
      const g = giftFor(bpLevel);
      if (g && !(await giftUsed(user.id, g.key))) sparkMode = "gift";
    }
  }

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
                href={`/dashboard/plan?idea=${i.id}`}
                className={i.id === idea.id ? "btn-primary" : "btn-secondary"}
                style={{ fontSize: 12, padding: "5px 12px", borderRadius: 999 }}
              >
                {i.title}
              </Link>
            ))}
          </div>
        )}
        <BusinessPlanSpace
          key={idea.id}
          ideaId={idea.id}
          projectTitle={projectTitle}
          initialDeep={visibleDeep}
          initialPreview={preview}
          bpLevel={bpLevel}
          trial={trial}
          canPdf={canExportPdf(user)}
          schema={schema && !trial ? schemaForClient({ ...schema, deep: visibleDeep ?? undefined }, tierLevelFor(user)) : null}
          checkins={checkins.map((c) => ({ at: c.createdAt.toISOString(), revenue: c.revenue, clients: c.clients }))}
          initialNextAt={at ? at.toISOString() : null}
          needsUpdate={needsUpdate}
          sparkMode={sparkMode}
        />
      </div>
    </div>
  );
}
