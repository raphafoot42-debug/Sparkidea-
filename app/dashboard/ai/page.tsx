import { redirect } from "next/navigation";
import { requireProjectOpen } from "@/lib/project-lock";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { TRIAL_MESSAGE_LIMIT, trialMessagesUsedCount } from "@/lib/trial-messages";
import { tokenLimitFor } from "@/lib/entitlements";
import { countAiTokensThisMonth } from "@/lib/usage";
import { extraTokensThisMonth } from "@/lib/token-packs";
import { getProfile } from "@/lib/profile";
import { TIER_NAMES, tierLevelFor } from "@/lib/plan-rights";
import { SPARK_WORKSPACE_RIGHTS } from "@/lib/spark-workspace";
import { SparkWorkspace } from "@/components/SparkWorkspace";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Spark en pleine page, façon Claude (décidé le 17/12 avec Raphaël) :
// conversations à gauche avec dossiers, recherche et menu « ⋯ », la
// conversation au centre, et le menu « + » pour tout le reste.
// Avant, cette adresse renvoyait vers le tableau de bord.
export const dynamic = "force-dynamic";

export default async function SparkPage({ searchParams }: { searchParams: { idea?: string; c?: string; q?: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) redirect("/dashboard");

  const idea =
    (searchParams.idea
      ? await db.idea.findFirst({ where: { id: searchParams.idea, userId: user.id }, select: { id: true, title: true, schemaData: true } })
      : null) ??
    (await db.idea.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, schemaData: true } }));
  if (!idea) redirect("/dashboard");

  // Projet protégé par un code d'accès : demandé avant d'entrer.
  await requireProjectOpen(idea.id, `/dashboard/ai?idea=${idea.id}`);

  let schema: SchemaResult | null = null;
  try {
    schema = JSON.parse(idea.schemaData) as SchemaResult;
  } catch {
    schema = null;
  }
  // Étapes du plan, pour « Parler d'une étape de mon plan ».
  const steps = (schema?.nodes ?? [])
    .filter((n) => n.type === "todo")
    .map((n) => n.label)
    .filter((l): l is string => typeof l === "string" && l.length > 0)
    .slice(0, 12);

  const isTrial = user.subscriptionStatus === "TRIAL";
  // Essai : 8 messages en tout, partagés avec la carte du projet.
  // Abonné : forfait + tokens en plus achetés ce mois-ci (lib/token-packs.ts).
  const limit = isTrial ? TRIAL_MESSAGE_LIMIT : tokenLimitFor(user) + (await extraTokensThisMonth(user.id));
  const used = isTrial ? Math.min(TRIAL_MESSAGE_LIMIT, await trialMessagesUsedCount(user.id)) : await countAiTokensThisMonth(user.id);
  const level = tierLevelFor(user);
  // Couleurs du prénom et du rond choisies dans Paramètres (26/12).
  const profile = await getProfile(user.id);

  return (
    <SparkWorkspace
      ideaId={idea.id}
      projectTitle={schema?.projectTitle ?? idea.title}
      initialConversationId={searchParams.c ?? null}
      initialDraft={typeof searchParams.q === "string" ? searchParams.q.slice(0, 500) : undefined}
      quota={{ used, limit }}
      firstName={user.firstName ?? null}
      tier={level}
      planLabel={isTrial ? "Essai gratuit" : TIER_NAMES[level]}
      rights={SPARK_WORKSPACE_RIGHTS[level]}
      steps={steps}
      language={user.language}
      trial={isTrial}
      nameColor={profile.nameColor}
      avatarColor={profile.avatarColor}
    />
  );
}
