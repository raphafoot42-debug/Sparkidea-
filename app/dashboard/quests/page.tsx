import { hasDashboardAccess } from "@/lib/trial";
import { requireProjectOpen } from "@/lib/project-lock";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { ActionsClient } from "@/components/ActionsClient";
import { GoalOnboarding } from "@/components/GoalOnboarding";
import { GoalStrip } from "@/components/GoalStrip";
import { QuestChatClient } from "@/components/QuestChatClient";
import { tierLevelFor } from "@/lib/plan-rights";
import { ensureQuestBatch, ensureTrialActions } from "@/lib/quests";
import { analysisLevelFor } from "@/lib/analysis-store";
import { foundIsDue, giftUsed, readActionData } from "@/lib/action-data";
import { giftFor, sparkCanDo } from "@/lib/action-types";
import { tokenLimitFor } from "@/lib/entitlements";
import { countAiTokensThisMonth } from "@/lib/usage";
import { extraTokensThisMonth } from "@/lib/token-packs";
import { TRIAL_MESSAGE_LIMIT, trialMessagesUsedCount } from "@/lib/trial-messages";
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
  const isTrialUser = user.subscriptionStatus === "TRIAL";
  // Essai : pas d'écran d'objectif (il appelle l'IA), les actions sont tirées du plan.
  if (!idea.finalGoal && !isTrialUser) {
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
          <GoalOnboarding ideaId={idea.id} projectTitle={schema.projectTitle} language={user.language} />
        </div>
      </div>
    );
  }

  let nextLocked: { title: string; track: "marketing" | "technique" }[] = [];
  try {
    if (isTrialUser) nextLocked = await ensureTrialActions(idea.id, schema);
    else await ensureQuestBatch(idea.id, schema);
  } catch (err) {
    console.error("[dashboard/quests] Erreur génération des actions :", err);
  }

  // Toutes les actions, faites et à faire, dans l'ordre chronologique — c'est
  // la roadmap complète "de A à Z" demandée.
  const quests = await db.quest.findMany({
    where: { ideaId: idea.id, status: { in: ["PENDING", "DONE", "FOUND"] } },
    orderBy: [{ createdAt: "asc" }, { order: "asc" }],
  });
  const actionData = await readActionData(quests.map((q) => q.id));

  // Forfait : 0 Starter, 1 Pro, 2 Élite, 3 Veille, 4 VIP (-1 pendant l'essai).
  const level = user.subscriptionStatus === "TRIAL" ? -1 : analysisLevelFor(user);
  const g = level >= 0 && !sparkCanDo(level) ? giftFor(level) : null;
  const gift = g && !(await giftUsed(user.id, g.key)) ? { label: g.label } : null;
  const due = level >= 2 ? await foundIsDue(idea.id, level) : false;

  // Pendant l'essai, le vrai plafond est celui de l'essai (compteur partagé
  // User.trialMessagesUsed), pas celui d'un forfait payant.
  const isTrial = user.subscriptionStatus === "TRIAL";
  // Essai : 8 messages en tout (lib/trial-messages.ts), pas des tokens.
  // Abonné : forfait + tokens en plus achetés ce mois-ci (lib/token-packs.ts).
  const aiMessageLimit = isTrial ? TRIAL_MESSAGE_LIMIT : tokenLimitFor(user) + (await extraTokensThisMonth(user.id));
  const aiUsedThisMonth = isTrial
    ? Math.min(TRIAL_MESSAGE_LIMIT, await trialMessagesUsedCount(user.id))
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
        <ActionsClient
          ideaId={idea.id}
          projectTitle={schema.projectTitle}
          level={Math.max(0, level)}
          gift={gift}
          foundDue={due}
          trial={isTrial}
          nextLocked={nextLocked}
          language={user.language}
          actions={quests.map((q) => ({
            id: q.id,
            title: q.title,
            detail: q.detail,
            track: q.track === "technique" ? ("technique" as const) : ("marketing" as const),
            status: q.status as "PENDING" | "DONE" | "FOUND",
            completedAt: q.completedAt ? q.completedAt.toISOString() : null,
            data: actionData.get(q.id) ?? null,
          }))}
        />
      </div>

      {/* Même assistant IA que sur le dashboard principal — pas une copie
          séparée, le même compagnon de projet, toujours à portée de main. */}
      <QuestChatClient
        ideaId={idea.id}
        projectTitle={schema.projectTitle}
        quota={{ used: aiUsedThisMonth, limit: aiMessageLimit, trial: isTrial }}
        firstName={user.firstName ?? undefined}
        tier={tierLevelFor(user)}
        language={user.language}
      />
    </div>
  );
}
