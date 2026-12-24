import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { maxIdeasFor } from "@/lib/entitlements";
import { computeGlobalProgress, getProjectLevel } from "@/lib/progress";
import { getLockedIds, getOpenedIds, locksReady } from "@/lib/project-lock";
import { type HistoryProject } from "@/components/ProjectsHistory";
import { HomeClient, type HomeNews, type HomeToday } from "@/components/HomeClient";
import { weatherForVisitor } from "@/lib/weather";
import { hasDashboardAccess, trialMsRemaining, TRIAL_DURATION_MS } from "@/lib/trial";
import { TRIAL_MESSAGE_LIMIT, trialMessagesUsedCount } from "@/lib/trial-messages";
import type { NewsFeed } from "@/lib/news-types";
import { getOwnerNames } from "@/lib/project-owner";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// « Accueil » (ex-Historique, 23/12) : la page d'arrivée de TOUS les clients
// après la connexion. En haut, l'heure, la météo et des widgets valables pour
// tous les projets ; en dessous, tous les projets (même fonctionnement
// qu'avant, code PIN compris). C'est aussi la porte d'entrée des projets
// protégés par un code d'accès (voir lib/project-lock.ts). Aucun appel IA.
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
      // Un projet mal enregistré ne doit pas casser tout l'Accueil.
      let schema = { projectTitle: idea.title, overallScore: null } as unknown as SchemaResult;
      try {
        schema = JSON.parse(idea.schemaData) as SchemaResult;
      } catch {
        // on garde le titre enregistré
      }
      const locked = lockedIds.has(idea.id);
      // Projet protégé et code pas encore tapé sur cet appareil : on n'envoie
      // au navigateur que son nom, rien de son contenu.
      const hidden = locked && !openedIds.has(idea.id);
      const { level, startedAt } = hidden ? { level: 0, startedAt: null } : await getProjectLevel(idea.id);
      return {
        id: idea.id,
        title: schema.projectTitle || idea.title,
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

  // --- Widgets : tout se calcule ici, sans IA -----------------------------
  const visible = projects.filter((p) => !p.hidden);
  const visibleIds = visible.map((p) => p.id);
  const titleOf = new Map(projects.map((p) => [p.id, p.title]));
  const since = new Date(Date.now() - 89 * 86400000); // 3 mois pour la fiche Activité
  since.setHours(0, 0, 0, 0);
  const done = visibleIds.length
    ? await db.quest.findMany({
        where: { ideaId: { in: visibleIds }, status: "DONE", completedAt: { gte: since } },
        orderBy: { completedAt: "desc" },
        select: { ideaId: true, title: true, completedAt: true },
        take: 1000,
      })
    : [];

  const news: HomeNews[] = [];
  for (const idea of ideas) {
    if (!visibleIds.includes(idea.id)) continue;
    try {
      const feed = (JSON.parse(idea.schemaData) as { news?: NewsFeed }).news;
      const fresh = new Set(feed && !feed.newSeen ? feed.newLinks ?? [] : []);
      for (const item of feed?.items?.slice(0, 3) ?? []) {
        news.push({ title: item.title, date: item.date, project: titleOf.get(idea.id) ?? "", ideaId: idea.id, fresh: fresh.has(item.link) });
      }
    } catch {
      // projet illisible : pas d'actus
    }
  }
  // Les nouvelles d'abord, puis les plus récentes ; 4 au plus pour garder le
  // widget court même avec 15 projets.
  news.sort((a, b) => (a.fresh !== b.fresh ? (a.fresh ? -1 : 1) : a.date < b.date ? 1 : -1));
  news.splice(4);

  const lang = user.language === "en" ? "en" : "fr";
  const weather = await weatherForVisitor(lang);
  const trial = user.subscriptionStatus === "TRIAL";

  // Bilan de l'essai (23/12) : ce qu'il a déjà fait, sans IA.
  let trialStats: { steps: number; competitors: number; city: string; actions: number; messagesLeft: number; endsAt: string } | null = null;
  if (trial && user.trialStartedAt) {
    let competitors = 0;
    let steps = 0;
    let city = "";
    for (const idea of ideas) {
      if (!visibleIds.includes(idea.id)) continue;
      try {
        const parsed = JSON.parse(idea.schemaData) as {
          nodes?: { type?: string; done?: boolean }[];
          market?: { city?: string; groups?: { total?: number }[] };
        };
        steps += (parsed.nodes ?? []).filter((n) => n.type === "todo" && n.done).length;
        competitors += parsed.market?.groups?.[0]?.total ?? 0;
        city = city || parsed.market?.city || "";
      } catch {
        // rien
      }
    }
    const actions = visibleIds.length ? await db.quest.count({ where: { ideaId: { in: visibleIds }, status: "DONE" } }) : 0;
    const messagesLeft = Math.max(0, TRIAL_MESSAGE_LIMIT - (await trialMessagesUsedCount(user.id)));
    const endsAt = new Date(user.trialStartedAt.getTime() + TRIAL_DURATION_MS).toISOString();
    trialStats = { steps, competitors, city, actions, messagesLeft, endsAt };
  }

  // « Ton action du jour » (24/12) : la première chose à faire, en haut de
  // l'Accueil, sur le projet le plus récent. D'abord la prochaine action
  // préparée par Spark ; sinon, la prochaine étape non faite du plan. Une
  // simple lecture de la base, aucun appel IA. Jamais pour un projet protégé
  // dont le code n'a pas été tapé sur cet appareil (visible seulement).
  let today: HomeToday | null = null;
  // Seulement si le client a accès au tableau de bord (pas après la fin de
  // l'essai ni après une résiliation : la carte mènerait à une page bloquée).
  const focus = hasDashboardAccess(user) ? visible[0] : undefined;
  if (focus) {
    const quest = await db.quest.findFirst({
      where: { ideaId: focus.id, status: "PENDING" },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
      select: { title: true },
    });
    if (quest) {
      today = { ideaId: focus.id, project: focus.title, title: quest.title, kind: "action" };
    } else {
      const idea = ideas.find((i) => i.id === focus.id);
      try {
        const nodes = (JSON.parse(idea?.schemaData ?? "{}") as { nodes?: { type?: string; done?: boolean; label?: string }[] }).nodes ?? [];
        const step = nodes.find((n) => n.type === "todo" && !n.done && n.label);
        if (step?.label) today = { ideaId: focus.id, project: focus.title, title: step.label, kind: "step" };
      } catch {
        // projet illisible : pas de carte
      }
    }
  }

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav home />
      <HomeClient
        firstName={user.firstName ?? ""}
        weather={weather}
        trialDaysLeft={trial ? Math.max(0, Math.ceil(trialMsRemaining(user) / 86400000)) : null}
        trialStats={trialStats}
        projects={projects}
        maxIdeas={maxIdeas}
        locksReady={ready}
        unlockId={searchParams.unlock}
        nextPath={searchParams.next}
        done={done.map((d) => ({ ideaId: d.ideaId, title: d.title, at: (d.completedAt as Date).toISOString() }))}
        news={news.slice(0, 3)}
        today={today}
      />
    </div>
  );
}
