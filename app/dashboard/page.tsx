import { hasDashboardAccess } from "@/lib/trial";
import { requireProjectOpen } from "@/lib/project-lock";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { DashboardClient } from "@/components/DashboardClient";
import { ProjectSwitcher } from "@/components/ProjectSwitcher";
import { ensureQuestBatch } from "@/lib/quests";
import { computeGlobalProgress } from "@/lib/progress";
import { PrestigeClient } from "@/components/PrestigeClient";
import { TrialBanner } from "@/components/TrialBanner";
import { readActionData } from "@/lib/action-data";
import { QuestChatClient } from "@/components/QuestChatClient";
import { canExportPdf } from "@/lib/plan-limits";
import { tokenLimitFor } from "@/lib/entitlements";
import { countAiTokensThisMonth } from "@/lib/usage";
import { extraTokensThisMonth } from "@/lib/token-packs";
import { TRIAL_MESSAGE_LIMIT, trialMessagesUsedCount } from "@/lib/trial-messages";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { MarketPanel } from "@/components/MarketPanel";
import type { MarketScan, WithMarket } from "@/lib/market-types";
import { ProjectUpdates } from "@/components/CompetitorAlert";
import { hideLockedEvents, stripPrivateMarket } from "@/lib/market-types";
import type { NewsFeed } from "@/lib/news-types";
import { isWatchDue, marketRightsFor } from "@/lib/market-watch";
import { ReadOnlyPlan } from "@/components/ReadOnlyPlan";
import { NEWS_RIGHTS, schemaForClient, tierLevelFor } from "@/lib/plan-rights";
import { trialMapView } from "@/lib/trial-map";
import { TrialUpsell } from "@/components/TrialUpsell";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: { idea?: string; payment?: string; n?: string };
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const waitTries = Number.parseInt(searchParams.n ?? "0", 10) || 0;
  if (!hasDashboardAccess(user) && searchParams.payment === "success" && waitTries < 20) {
    // Retour de Stripe : le paiement est fait mais la confirmation de
    // Stripe peut mettre quelques secondes à arriver. On l'attend ici au
    // lieu d'afficher « pas de forfait actif ».
    return (
      <div style={{ position: "relative", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <meta httpEquiv="refresh" content={`3;url=/dashboard?payment=success&n=${waitTries + 1}`} />
        <AnimatedGrid intensity="discrete" />
        <div className="panel" style={{ position: "relative", zIndex: 2, maxWidth: 440, padding: "28px 24px", textAlign: "center" }}>
          <h1 style={{ fontSize: 19, fontWeight: 700, marginBottom: 8 }}>Paiement reçu, merci !</h1>
          <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
            On active ton forfait, ça prend quelques secondes. Cette page se met à jour toute seule.
          </p>
          <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 14 }}>
            Toujours rien après une minute ?{" "}
            <Link href="/dashboard/settings" style={{ color: "var(--line)" }}>
              Voir mon compte
            </Link>{" "}
            ou écris-nous : ton paiement n&apos;est jamais perdu.
          </p>
        </div>
      </div>
    );
  }

  if (!hasDashboardAccess(user)) {
    // Ancien abonné (résilié) : il garde la lecture de son dernier plan, le
    // reste est en pause (voir ReadOnlyPlan). Sinon (essai terminé sans
    // abonnement), page des forfaits comme avant.
    if (user.subscriptionStatus === "CANCELED") {
      const last = await db.idea.findFirst({
        where: { userId: user.id, ...(searchParams.idea ? { id: searchParams.idea } : {}) },
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, schemaData: true },
      });
      if (last) {
        await requireProjectOpen(last.id, `/dashboard?idea=${last.id}`);
        let readOnly: SchemaResult | null = null;
        try {
          readOnly = JSON.parse(last.schemaData) as SchemaResult;
        } catch {
          readOnly = null;
        }
        if (readOnly && Array.isArray(readOnly.nodes)) {
          return (
            <div style={{ position: "relative", minHeight: "100vh" }}>
              <AnimatedGrid intensity="discrete" />
              <DrawerNav />
              <div style={{ position: "relative", zIndex: 2 }}>
                <ReadOnlyPlan schema={readOnly} projectTitle={readOnly.projectTitle ?? last.title} />
              </div>
            </div>
          );
        }
      }
    }
    redirect("/dashboard/settings?blocked=1");
  }

  const allIdeas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true },
  });

  // Pendant l'essai, le vrai plafond est celui de l'essai (compteur partagé
  // User.trialMessagesUsed), pas celui d'un forfait payant.
  const isTrial = user.subscriptionStatus === "TRIAL";
  // Essai : 8 messages en tout (lib/trial-messages.ts), pas des tokens.
  // Abonné : forfait + tokens en plus achetés ce mois-ci (lib/token-packs.ts).
  const aiMessageLimit = isTrial ? TRIAL_MESSAGE_LIMIT : tokenLimitFor(user) + (await extraTokensThisMonth(user.id));
  const aiUsedThisMonth = isTrial
    ? Math.min(TRIAL_MESSAGE_LIMIT, await trialMessagesUsedCount(user.id))
    : await countAiTokensThisMonth(user.id);

  if (allIdeas.length === 0) {
    return (
      <div style={{ position: "relative", minHeight: "100vh" }}>
        <AnimatedGrid intensity="discrete" />
        <DrawerNav />
        <div style={{ position: "relative", zIndex: 2, padding: "80px 40px" }}>
          {user.subscriptionStatus === "TRIAL" && (
            <TrialBanner trialStartedAt={user.trialStartedAt} messagesLeft={Math.max(0, aiMessageLimit - aiUsedThisMonth)} />
          )}
          {/* Premier passage sans projet (par exemple, abonnement pris
              directement depuis les forfaits) : on le guide vers les mêmes
              questions que la page d'accueil, pour que son plan soit
              construit sur SON projet. */}
          <div className="panel" style={{ maxWidth: 560, margin: "40px auto 0", padding: "30px 26px", textAlign: "center" }}>
            <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>
              Bienvenue{user.firstName ? `, ${user.firstName}` : ""} !
            </h1>
            <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, marginBottom: 20 }}>
              Ton espace est prêt. Il ne manque plus que ton projet : décris-le en quelques mots, Spark te pose
              quelques questions, puis on te prépare ton plan, tes actions du jour et ta concurrence réelle.
            </p>
            <Link href="/" className="btn-primary" style={{ display: "inline-block", fontSize: 14, padding: "10px 20px" }}>
              Décrire mon projet →
            </Link>
            <div style={{ marginTop: 14 }}>
              <Link href="/dashboard/new" style={{ fontSize: 12.5, color: "var(--muted)" }}>
                Je préfère l&apos;écrire en une phrase
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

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

  const activeIdea = idea ?? (await db.idea.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { goals: { orderBy: { createdAt: "asc" } } },
  }))!;

  // Projet protégé par un code d'accès : demandé avant d'entrer.
  await requireProjectOpen(activeIdea.id, `/dashboard?idea=${activeIdea.id}`);

  // Plan approfondi chiffré retiré si le forfait n'y donne pas droit : ce plan
  // part dans le navigateur (carte, PDF).
  const clientSchema = schemaForClient(JSON.parse(activeIdea.schemaData) as SchemaResult, tierLevelFor(user));
  // Essai : 3 étapes ouvertes, le reste de la carte verrouillé (lib/trial-map.ts).
  const schema = user.subscriptionStatus === "TRIAL" ? trialMapView(clientSchema) : clientSchema;

  // Carte du projet : les actions rattachées à chaque étape (x/y faites).
  const stepQuests = await db.quest.findMany({
    where: { ideaId: activeIdea.id, status: { in: ["PENDING", "DONE"] } },
    select: { id: true, title: true, status: true },
    orderBy: { createdAt: "asc" },
    take: 300,
  });
  const stepData = await readActionData(stepQuests.map((q) => q.id));
  const actionsByStep: Record<string, { title: string; done: boolean }[]> = {};
  for (const q of stepQuests) {
    const step = stepData.get(q.id)?.step;
    if (!step) continue;
    (actionsByStep[step] ??= []).push({ title: q.title, done: q.status === "DONE" });
  }
  // Fiches lues par Spark et annonces officielles : jamais envoyées telles
  // quelles au navigateur (elles dépendent du forfait).
  {
    const withMarket = schema as SchemaResult & WithMarket;
    if (withMarket.market) {
      withMarket.market = stripPrivateMarket(hideLockedEvents(withMarket.market, marketRightsFor(user).level < 1));
    }
  }

  // Sert à faire évoluer la question posée dans le panneau du haut à
  // droite (voir MindMap.tsx) une fois qu'un vrai revenu est déclaré —
  // avant, cette question ne se posait qu'une seule fois au tout début,
  // jamais réévaluée après un vrai changement de stade du projet.
  const latestCheckIn = await db.checkIn.findFirst({
    where: { ideaId: activeIdea.id },
    orderBy: { createdAt: "desc" },
    select: { revenue: true },
  });
  const hasRevenue = (latestCheckIn?.revenue ?? 0) > 0;

  try {
    await ensureQuestBatch(activeIdea.id, schema);
  } catch (err) {
    console.error("[dashboard] Erreur génération des actions :", err);
  }

  const progress = await computeGlobalProgress(activeIdea.id);

  // Veille concurrence (Pro et plus) : alerte « nouveaux concurrents » en
  // haut du tableau de bord, vérification automatique quand c'est le moment.
  const watchRights = marketRightsFor(user);
  let rawMarket: MarketScan | null = null;
  let rawNews: NewsFeed | null = null;
  try {
    const parsedSchema = JSON.parse(activeIdea.schemaData) as WithMarket & { news?: NewsFeed };
    rawMarket = parsedSchema.market ?? null;
    rawNews = parsedSchema.news ?? null;
  } catch {
    rawMarket = null;
  }
  // Règles et aides officielles : vérifiées toutes seules pour les abonnés
  // (Pro et plus). L'IA ne repasse que si l'administration a publié du
  // nouveau, sinon c'est gratuit. Pas d'essai gratuit ici (économie).
  const paying = user.subscriptionStatus === "ACTIVE" || user.isAdmin;
  const newsTier = tierLevelFor(user);
  const newsRights = NEWS_RIGHTS[newsTier];
  const newsWatch =
    paying && newsTier >= 1 && rawNews
      ? {
          label: newsRights.label,
          due: new Date(rawNews.fetchedAt).getTime() + newsRights.refreshEveryHours * 3600 * 1000 <= Date.now(),
        }
      : null;
  const marketWatch =
    rawMarket && watchRights.refreshEveryDays !== null && watchRights.alerts
      ? { refreshEveryDays: watchRights.refreshEveryDays, due: isWatchDue(rawMarket, watchRights) }
      : null;

  return (
    <div style={{ position: "relative" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav />

      {/* Sélecteur de projet + bouton vers l'action du jour — en haut de page */}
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
        {user.subscriptionStatus === "TRIAL" && (
          <div style={{ width: "100%", maxWidth: 640 }}>
            <TrialBanner trialStartedAt={user.trialStartedAt} messagesLeft={Math.max(0, aiMessageLimit - aiUsedThisMonth)} />
          </div>
        )}
        {(marketWatch || newsWatch) && (
          <div style={{ width: "100%", maxWidth: 640 }}>
            <ProjectUpdates
              key={activeIdea.id}
              ideaId={activeIdea.id}
              initialMarket={rawMarket ? stripPrivateMarket(rawMarket) : null}
              marketWatch={marketWatch}
              initialNews={rawNews}
              newsWatch={newsWatch}
            />
          </div>
        )}
        <div style={{ width: "100%", maxWidth: 640 }}>
          {activeIdea.shareToken && activeIdea.shareViews > 0 && (
            <div style={{ textAlign: "right", marginBottom: 4 }}>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>{activeIdea.shareViews} vue{activeIdea.shareViews > 1 ? "s" : ""}</span>
            </div>
          )}
        </div>
        <ProjectSwitcher projects={allIdeas} activeIdeaId={activeIdea.id} />
        <Link
          href={`/dashboard/quests?idea=${activeIdea.id}`}
          prefetch={false}
          className="btn-primary"
          style={{ marginTop: 16, display: "inline-block", padding: "8px 18px", fontSize: 13 }}
        >
          Voir mes actions →
        </Link>
        {progress >= 100 && <PrestigeClient ideaId={activeIdea.id} />}
      </div>

      {/* Le schéma complet (carte mentale), directement en dessous, même page */}
      <div style={{ position: "relative", zIndex: 2, borderTop: "1px solid var(--border)" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
            padding: "18px 20px 0",
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 12, color: "var(--muted)" }}>{user.language === "en" ? "Project map" : "Carte du projet"}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            <MarketPanel market={(schema as SchemaResult & WithMarket).market} buttonStyle={{ fontSize: 12, padding: "5px 12px" }} />
          </div>
        </div>
        <DashboardClient
          ideaId={activeIdea.id}
          initialSchema={schema}
          hasRevenue={hasRevenue}
          tier={tierLevelFor(user)}
          canPdf={canExportPdf(user)}
          language={user.language}
          actionsByStep={actionsByStep}
          trial={user.subscriptionStatus === "TRIAL"}
        />
      </div>

      {/* Essai : ce que chaque forfait ajoute à la carte, puis les forfaits. */}
      {isTrial && (
        <div style={{ position: "relative", zIndex: 2, padding: "0 20px 60px" }}>
          <TrialUpsell page="carte" />
        </div>
      )}

      {/* Assistant IA personnel du projet — flottant, toujours disponible
          ici, pas caché derrière un clic sur une action précise (avant,
          seule /dashboard/ai le montait, atteignable uniquement via "Voir
          plus" sur une action). Il connaît déjà le schéma et les actions en
          cours, comme un vrai assistant dédié au projet. */}
      <QuestChatClient
        ideaId={activeIdea.id}
        projectTitle={schema.projectTitle ?? activeIdea.title}
        quota={{ used: aiUsedThisMonth, limit: aiMessageLimit, trial: isTrial }}
        firstName={user.firstName ?? undefined}
        tier={tierLevelFor(user)}
        language={user.language}
      />
    </div>
  );
}
