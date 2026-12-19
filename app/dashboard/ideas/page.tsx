import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { maxIdeasFor } from "@/lib/entitlements";
import { computeGlobalProgress, getProjectLevel } from "@/lib/progress";
import { getLockedIds, getOpenedIds, locksReady } from "@/lib/project-lock";
import { ProjectsHistory, type HistoryProject } from "@/components/ProjectsHistory";
import { getOwnerNames } from "@/lib/project-owner";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// « Historique » : tous les projets du client. C'est aussi la page d'arrivée
// après la connexion quand il en a plusieurs, et la porte d'entrée des
// projets protégés par un code d'accès (voir lib/project-lock.ts).
export default async function IdeasPage({
  searchParams,
}: {
  searchParams: { unlock?: string; next?: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const ideas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });

  // FIX : ce fichier avait sa propre limite locale, désynchronisée de
  // lib/plan-limits.ts (10/5 au lieu des vraies limites 1/5/15) — corrigé
  // pour lire la même source que le reste de l'app.
  const maxIdeas = maxIdeasFor(user);

  const [ready, lockedIds] = await Promise.all([locksReady(), getLockedIds(ideas.map((i) => i.id))]);
  const openedIds = await getOpenedIds(lockedIds);
  const owners = await getOwnerNames(ideas.map((i) => i.id));

  const projects: HistoryProject[] = await Promise.all(
    ideas.map(async (idea) => {
      const schema = JSON.parse(idea.schemaData) as SchemaResult;
      const locked = lockedIds.has(idea.id);
      // Projet protégé et code pas encore tapé sur cet appareil : on n'envoie
      // au navigateur que son nom, rien de son contenu.
      const hidden = locked && !openedIds.has(idea.id);
      const { level, startedAt } = hidden ? { level: 0, startedAt: null } : await getProjectLevel(idea.id);
      return {
        id: idea.id,
        title: schema.projectTitle,
        score: hidden ? null : schema.overallScore,
        excerpt: hidden ? "" : `${idea.rawInput.slice(0, 80)}${idea.rawInput.length > 80 ? "..." : ""}`,
        progress: hidden ? 0 : await computeGlobalProgress(idea.id, startedAt),
        level,
        owner: owners.get(idea.id) ?? null,
        locked,
        hidden,
      };
    })
  );

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav />

      <div style={{ position: "relative", zIndex: 2, padding: "80px 24px 40px", maxWidth: 820, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <h1 style={{ fontSize: 18, fontWeight: 600 }}>Historique</h1>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>
              {ideas.length} / {maxIdeas} utilisées
            </span>
            {ideas.length < maxIdeas && (
              <Link href="/dashboard/new" className="btn-primary" style={{ fontSize: 13, padding: "8px 14px" }}>
                + Nouveau projet
              </Link>
            )}
          </div>
        </div>

        <ProjectsHistory
          projects={projects}
          maxIdeas={maxIdeas}
          locksReady={ready}
          unlockId={searchParams.unlock}
          nextPath={searchParams.next}
        />
      </div>
    </div>
  );
}
