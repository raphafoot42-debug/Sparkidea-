import { redirect } from "next/navigation";
import { requireProjectOpen } from "@/lib/project-lock";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { DeepPlanSpace } from "@/components/DeepPlanSpace";
import { DEEP_RIGHTS, TIER_NAMES, nextDeepPlanAt, tierLevelFor } from "@/lib/plan-rights";
import { previewOfDeepPlan, type DeepPlan } from "@/lib/deep-plan-types";

// « Plan approfondi » : un onglet du tableau de bord, par projet.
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
  let deep: DeepPlan | null = null;
  let projectTitle = idea.title;
  try {
    const schema = JSON.parse(idea.schemaData) as { deep?: DeepPlan; projectTitle?: string };
    deep = schema.deep ?? null;
    if (schema.projectTitle) projectTitle = schema.projectTitle;
  } catch {
    deep = null;
  }

  const level = tierLevelFor(user);
  const rights = DEEP_RIGHTS[level];
  // Starter et essai : seulement l'aperçu verrouillé (aucun montant envoyé).
  const visibleDeep = rights.available ? deep : null;
  const preview = !rights.available && deep ? previewOfDeepPlan(deep) : null;
  const next = rights.available ? nextDeepPlanAt(deep, level) : null;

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
        <DeepPlanSpace
          key={idea.id}
          ideaId={idea.id}
          projectTitle={projectTitle}
          initialDeep={visibleDeep}
          initialPreview={preview}
          level={level}
          tierName={TIER_NAMES[level]}
          rights={rights}
          initialNextAt={next ? next.toISOString() : null}
        />
      </div>
    </div>
  );
}
