import { hasDashboardAccess } from "@/lib/trial";
import { requireProjectOpen } from "@/lib/project-lock";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { AllQuestsClient } from "@/components/AllQuestsClient";
import { GoalOnboarding } from "@/components/GoalOnboarding";
import { GoalStrip } from "@/components/GoalStrip";
import { QuestChatClient } from "@/components/QuestChatClient";
import { tierLevelFor } from "@/lib/plan-rights";
import { ensureQuestBatch } from "@/lib/quests";
import { computeTechnicalProgress } from "@/lib/progress";
import { tokenLimitFor } from "@/lib/entitlements";
import { countAiTokensThisMonth } from "@/lib/usage";
import { TRIAL_TOKEN_LIMIT } from "@/lib/trial";
import type { SchemaResult } from "@/lib/ai/schema-generator";

export default async function QuestsPage({
  searchParams,
}: {
  searchParams: { idea?: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) redirect("/dashboard/settings?blocked=1");

  const idea = searchParams.idea
    ? await db.idea.findFirst({
        where: { id: searchParams.idea, userId: user.id },
        include: { goals: { orderBy: { createdAt: "asc" } } },
      })
    : await db.idea.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        include: { goals: { orderBy: { createdAt: "asc" } } },
      });

  if (!idea) redirect("/dashboard/new");

  // Projet protégé par un code d'accès : demandé avant d'entrer.
  await requireProjectOpen(idea.id, `/dashboard/quests?idea=${idea.id}`);

  const schema = JSON.parse(idea.schemaData) as SchemaResult;

  // Tant que l'utilisateur n'a pas fixé son but final lui-même, on ne génère
  // aucune action et on affiche l'écran de saisie à la place.
  if (!idea.finalGoal) {
    return (
      <div style={{ position: "relative", minHeight: "100vh" }}>
        <AnimatedGrid intensity="discrete" />
        <DrawerNav />
        <div
          style={{
            position: "relative",
            zIndex: 2,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "80px 20px 60px",
          }}
        >
          <GoalOnboarding ideaId={idea.id} projectTitle={schema.projectTitle} />
        </div>
      </div>
    );
  }

  try {
    await ensureQuestBatch(idea.id, schema);
  } catch (err) {
    console.error("[dashboard/quests] Erreur génération des actions :", err);
  }

  // Toutes les actions, faites et à faire, dans l'ordre chronologique — c'est
  // la roadmap complète "de A à Z" demandée.
  const quests = await db.quest.findMany({
    where: { ideaId: idea.id },
    orderBy: [{ createdAt: "asc" }, { order: "asc" }],
  });

  const technicalProgress = await computeTechnicalProgress(idea.id);
  // Pendant l'essai, le vrai plafond est celui de l'essai (compteur partagé
  // User.trialMessagesUsed), pas celui d'un forfait payant.
  const isTrial = user.subscriptionStatus === "TRIAL";
  const aiMessageLimit = isTrial ? TRIAL_TOKEN_LIMIT : tokenLimitFor(user);
  const aiUsedThisMonth = isTrial
    ? user.trialMessagesUsed
    : await countAiTokensThisMonth(user.id);

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav />
      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "80px 20px 60px",
        }}
      >
        {idea.finalGoal && (
          <GoalStrip
            ideaId={idea.id}
            goals={(idea.goals.length > 0 ? idea.goals : [{
              id: `${idea.id}-initial`,
              text: idea.finalGoal,
            }]).map((goal) => ({ id: goal.id, text: goal.text }))}
          />
        )}
        {isTrial && !quests.some((q) => q.status === "PENDING") && (
          <div
            className="panel"
            style={{ maxWidth: 560, padding: "14px 18px", marginBottom: 16, fontSize: 13, lineHeight: 1.6, textAlign: "center" }}
          >
            Tu as terminé toutes les actions de l&apos;essai gratuit. Passe à un forfait pour débloquer la suite.{" "}
            <a href="/pricing" style={{ color: "var(--line)" }}>
              Voir les forfaits
            </a>
          </div>
        )}
        <AllQuestsClient
          projectTitle={schema.projectTitle}
          activeIdeaId={idea.id}
          technicalProgress={technicalProgress}
          quests={quests.map((q) => ({
            id: q.id,
            title: q.title,
            detail: q.detail,
            track: q.track as "marketing" | "technique",
            status: q.status as "PENDING" | "DONE",
          }))}
        />
      </div>

      {/* Même assistant IA que sur le dashboard principal — pas une copie
          séparée, le même compagnon de projet, toujours à portée de main. */}
      <QuestChatClient
        ideaId={idea.id}
        projectTitle={schema.projectTitle}
        quota={{ used: aiUsedThisMonth, limit: aiMessageLimit }}
        firstName={user.firstName ?? undefined}
        tier={tierLevelFor(user)}
        language={user.language}
      />
    </div>
  );
}
