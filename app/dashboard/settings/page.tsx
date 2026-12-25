import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentSessionId, getCurrentUser } from "@/lib/auth";
import { SettingsClient } from "@/components/SettingsClient";
import { TRIAL_DURATION_MS, hasDashboardAccess } from "@/lib/trial";
import { stripe } from "@/lib/stripe";
import { db } from "@/lib/db";
import { getLock, getLockedIds, getOpenedIds, isProjectOpen, locksReady } from "@/lib/project-lock";
import { maskEmail } from "@/lib/security-codes";
import { getOwnerNames } from "@/lib/project-owner";
import { listDevices } from "@/lib/devices";
import { TIER_NAMES, tierLevelFor } from "@/lib/plan-rights";
import { PLAN_PRICES, toPlanKey, yearlySavings } from "@/lib/plan-limits";
import { customChargeCents, tierFor } from "@/lib/custom-plan";
import { maxIdeasFor, tokenLimitFor } from "@/lib/entitlements";
import { aiTokensByProject, countAiTokensThisMonth } from "@/lib/usage";
import { TRIAL_MESSAGE_LIMIT, trialMessagesUsedCount } from "@/lib/trial-messages";
import { extraTokensThisMonth, fulfillTokenSession, packsSpentThisMonthCents, packsThisMonth, tokenPacksReady } from "@/lib/token-packs";
import { applyCardFromSession } from "@/lib/billing";
import { getProfile } from "@/lib/profile";
import type { CurrentProject, ProjectRow, SectionId, SettingsData } from "@/components/settings/shared";

// ---------------------------------------------------------------------------
// PARAMÈTRES (26/12) : la page lit tout ici, côté serveur (rien ne coûte :
// aucune IA), puis SettingsClient affiche les 7 rubriques. Vérification
// serveur réelle : sans connexion, retour à la page de connexion.
// Au retour de Stripe (tokens en plus, nouvelle carte), la page vérifie la
// session elle-même : le client voit tout de suite le résultat, même si le
// webhook de Stripe n'est pas encore passé (les deux ne créditent qu'une fois).
// ---------------------------------------------------------------------------

export const dynamic = "force-dynamic";

const SECTIONS: SectionId[] = ["general", "account", "plan", "usage", "projects", "devices", "help"];

function projectTitle(idea: { title: string; schemaData: string }): string {
  try {
    return (JSON.parse(idea.schemaData) as { projectTitle?: string }).projectTitle || idea.title || "Mon projet";
  } catch {
    return idea.title || "Mon projet";
  }
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: {
    blocked?: string;
    idea?: string;
    pin?: string;
    upgrade?: string;
    section?: string;
    tokens?: string;
    card?: string;
    session_id?: string;
  };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const blocked = searchParams.blocked === "1" || !hasDashboardAccess(user);
  const trial = user.subscriptionStatus === "TRIAL";
  const level = tierLevelFor(user);
  const euros =
    typeof user.customMonthlyAmount === "number" && user.customMonthlyAmount > 0 ? Math.floor(user.customMonthlyAmount / 100) : null;

  // --- Retour de Stripe ----------------------------------------------------------
  const sid = typeof searchParams.session_id === "string" && /^cs_[A-Za-z0-9_]{8,250}$/.test(searchParams.session_id) ? searchParams.session_id : null;
  let bought: { tokens: number } | null = null;
  let cardResult: "ok" | "error" | null = null;
  if (sid && searchParams.tokens === "ok") {
    try {
      const session = await stripe.checkout.sessions.retrieve(sid);
      if (session.metadata?.userId === user.id) {
        const r = await fulfillTokenSession(session);
        if (r.ok) bought = { tokens: r.tokens };
      }
    } catch (err) {
      console.error("[settings] Retour des tokens en plus :", err);
    }
  } else if (sid && searchParams.card === "ok") {
    try {
      const session = await stripe.checkout.sessions.retrieve(sid);
      cardResult = session.metadata?.userId === user.id && (await applyCardFromSession(session)) ? "ok" : "error";
    } catch (err) {
      console.error("[settings] Retour de la nouvelle carte :", err);
      cardResult = "error";
    }
  }

  // --- Abonnement (mensuel ou annuel, résiliation programmée ?) -------------------
  // Si Stripe ne répond pas, la page s'affiche quand même, sans ces précisions.
  let billing: SettingsData["billing"] = null;
  if (user.subscriptionStatus === "ACTIVE" && user.stripeSubscriptionId) {
    try {
      const sub = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
      billing = {
        yearly: sub.items.data[0]?.price?.recurring?.interval === "year",
        periodStartMs: sub.current_period_start * 1000,
        periodEndMs: sub.current_period_end * 1000,
        cancelScheduled: sub.cancel_at_period_end,
      };
    } catch (err) {
      console.error("[settings] Lecture de l'abonnement impossible :", err);
    }
  }
  const yearly = billing ? billing.yearly : user.billingInterval === "yearly";

  // Prix réellement facturé, par mois ou par an (comme le menu du compte).
  let price: SettingsData["price"] = null;
  if (!trial && user.subscriptionStatus === "ACTIVE") {
    if (euros !== null) {
      price = yearly ? { amount: customChargeCents(euros, "yearly") / 100, per: "year" } : { amount: euros, per: "month" };
    } else if (user.plan) {
      const p = PLAN_PRICES[toPlanKey(user.plan)];
      price = yearly ? { amount: p.yearly, per: "year" } : { amount: p.monthly, per: "month" };
    }
  }
  // « Passer à l'annuel » : seulement pour un forfait fixe payé au mois.
  const savings =
    !trial && user.subscriptionStatus === "ACTIVE" && euros === null && !yearly && user.plan ? yearlySavings(toPlanKey(user.plan)) : 0;

  // --- Tokens du mois ------------------------------------------------------------
  // Essai : on compte des messages (8 en tout). Abonné : forfait + tokens en
  // plus achetés ce mois-ci (après le retour de Stripe ci-dessus).
  const base = trial ? TRIAL_MESSAGE_LIMIT : tokenLimitFor(user);
  const extra = trial ? 0 : await extraTokensThisMonth(user.id);
  const used = trial ? Math.min(TRIAL_MESSAGE_LIMIT, await trialMessagesUsedCount(user.id)) : await countAiTokensThisMonth(user.id);
  const now = new Date();
  const resetsAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).toISOString();
  const packsReady = !trial && (await tokenPacksReady());
  const packList = packsReady ? await packsThisMonth(user.id) : [];
  const spentCents = packsReady ? await packsSpentThisMonthCents(user.id) : 0;

  // --- Projets : la liste du compte, et « ce projet » (?idea=) ------------------------
  const ideas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, schemaData: true, createdAt: true },
  });
  const ids = ideas.map((i) => i.id);
  const ready = await locksReady();
  const lockedIds = ready ? await getLockedIds(ids) : new Set<string>();
  const openedIds = ready && lockedIds.size > 0 ? await getOpenedIds(lockedIds) : new Set<string>();
  const owners = await getOwnerNames(ids);
  const tokenRows = !trial && level >= 1 && ids.length > 0 ? await aiTokensByProject(user.id) : [];
  const projects: ProjectRow[] = ideas.map((i) => {
    // Protégé et pas encore ouvert sur cet appareil : ni nom ni propriétaire.
    const hidden = lockedIds.has(i.id) && !openedIds.has(i.id);
    const r = tokenRows.find((x) => x.ideaId === i.id);
    return {
      id: i.id,
      title: hidden ? "" : projectTitle(i),
      hidden,
      owner: hidden ? null : owners.get(i.id) ?? null,
      month: r?.month ?? 0,
      total: r?.total ?? 0,
      createdAt: new Date(i.createdAt).toISOString(),
    };
  });

  const ideaId = typeof searchParams.idea === "string" && ids.includes(searchParams.idea) ? searchParams.idea : null;
  let currentProject: CurrentProject | null = null;
  if (!blocked && ideaId && ready) {
    const idea = ideas.find((i) => i.id === ideaId);
    const row = projects.find((p) => p.id === ideaId);
    if (idea && row) {
      const lock = await getLock(idea.id);
      const opened = lock ? await isProjectOpen(idea.id) : true;
      const hidden = !!lock && !opened;
      currentProject = {
        id: idea.id,
        title: hidden ? "" : projectTitle(idea),
        owner: hidden ? null : owners.get(idea.id) ?? null,
        locked: !!lock,
        opened,
        recoveryEmail: lock && opened ? maskEmail(lock.recoveryEmail) : null,
        startSetup: searchParams.pin === "setup",
        createdAt: row.createdAt,
        month: row.month,
        total: row.total,
      };
    }
  }

  // « Retour » : le projet d'où l'on vient, sinon l'Accueil. Accès bloqué :
  // un ancien abonné garde la lecture de son plan (/dashboard) ; sinon le
  // tableau de bord renverrait ici, donc retour à la page d'accueil du site.
  const backHref = blocked && user.subscriptionStatus !== "CANCELED" ? "/" : ideaId ? `/dashboard?idea=${encodeURIComponent(ideaId)}` : "/dashboard";

  const devices = await listDevices(user.id, currentSessionId());
  const profile = await getProfile(user.id);

  // Rubrique ouverte à l'arrivée : ?section=, sinon d'après le lien suivi.
  const asked = SECTIONS.find((s) => s === searchParams.section) ?? null;
  const initialSection: SectionId | null =
    asked ?? (searchParams.pin === "setup" && currentProject ? "projects" : searchParams.upgrade === "1" ? "account" : null);

  // Le thème affiché comme choisi = celui de cet appareil s'il existe.
  const deviceTheme = cookies().get("spark_theme")?.value;
  const theme: "dark" | "light" = deviceTheme === "light" || deviceTheme === "dark" ? deviceTheme : user.theme === "light" ? "light" : "dark";
  const prefLang = typeof user.language === "string" && user.language ? user.language : "fr";

  const data: SettingsData = {
    lang: prefLang === "fr" ? "fr" : "en",
    prefLang,
    theme,
    email: user.email,
    firstName: user.firstName ?? null,
    memberSince: new Date(user.createdAt).toISOString(),
    status: user.subscriptionStatus,
    trial,
    trialEndsAt:
      trial && user.trialStartedAt ? new Date(new Date(user.trialStartedAt).getTime() + TRIAL_DURATION_MS).toISOString() : null,
    blocked,
    upgrade: searchParams.upgrade === "1",
    level,
    planName: trial ? null : euros !== null ? tierFor(euros).name : TIER_NAMES[level],
    custom: euros !== null,
    price,
    monthlyTokens: tokenLimitFor(user),
    maxProjects: trial ? 1 : maxIdeasFor(user),
    yearlySavings: savings > 0 ? savings : null,
    billing,
    hasSubscription: user.subscriptionStatus === "ACTIVE" && !!user.stripeCustomerId && !!user.stripeSubscriptionId,
    usage: { used, base, extra, resetsAt, monthEnd },
    packs: { list: packList, spentCents, ready: packsReady },
    bought,
    cardResult,
    profile,
    projects,
    currentProject,
    devices: devices && devices.length > 0 ? devices : null,
    initialSection,
    backHref,
    ideaId,
  };

  return <SettingsClient data={data} />;
}
