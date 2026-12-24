import { redirect } from "next/navigation";
import { requireProjectOpen } from "@/lib/project-lock";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { TRIAL_OPEN_STEPS } from "@/lib/trial-map";
import { DrawerNav } from "@/components/DrawerNav";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { NewsSpace, type RuleRow } from "@/components/NewsSpace";
import { NEWS_RIGHTS, TIER_NAMES, tierLevelFor } from "@/lib/plan-rights";
import { resolveLinks } from "@/lib/official-links";
import { fetchOfficialNews, unseenNews } from "@/lib/news";
import { schemaHashOf } from "@/lib/ai/analysis-generator";
import type { NewsFeed } from "@/lib/news-types";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// « Actus & règles » : un onglet du tableau de bord, par projet, en deux
// petites pages (règles tirées du plan, actus officielles) avec une fiche
// qui glisse depuis la droite au clic (même modèle que « Concurrence »).
export default async function NewsPage({ searchParams }: { searchParams: { idea?: string; view?: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasDashboardAccess(user)) redirect("/dashboard/settings?blocked=1");

  const ideas = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, schemaData: true, rawInput: true },
  });

  if (ideas.length === 0) {
    return (
      <div style={{ position: "relative", minHeight: "100vh" }}>
        <AnimatedGrid intensity="discrete" />
        <DrawerNav />
        <div style={{ position: "relative", zIndex: 2, padding: "80px 40px", color: "var(--muted)" }}>
          Aucun projet pour l&apos;instant.{" "}
          <Link href="/dashboard/new" style={{ color: "var(--line)" }}>
            Crée-en un →
          </Link>
        </div>
      </div>
    );
  }

  const idea = ideas.find((i) => i.id === searchParams.idea) ?? ideas[0];

  // Projet protégé par un code d'accès : demandé avant d'entrer.
  await requireProjectOpen(idea.id, `/dashboard/actus?idea=${idea.id}`);

  let news: NewsFeed | null = null;
  let projectTitle = idea.title;
  let todos: SchemaResult["nodes"] = [];
  let schemaForHash: SchemaResult | null = null;
  try {
    const schema = JSON.parse(idea.schemaData) as SchemaResult & { news?: NewsFeed };
    news = schema.news ?? null;
    if (schema.projectTitle) projectTitle = schema.projectTitle;
    todos = (schema.nodes ?? []).filter((n) => n.type === "todo");
    schemaForHash = schema;
  } catch {
    news = null;
  }

  const trial = user.subscriptionStatus === "TRIAL";
  const level = tierLevelFor(user);
  const rights = NEWS_RIGHTS[level];

  // Les règles : une par fiche du plan qui a des liens officiels. En essai,
  // seules les fiches ouvertes (les 3 premières) donnent une règle — les
  // suivantes sont annoncées, sans contenu. Toujours lues dans le schéma
  // actuel : elles suivent automatiquement le plan, sans rien à régénérer.
  const openTodos = trial ? todos.slice(0, TRIAL_OPEN_STEPS) : todos;
  const rules: RuleRow[] = openTodos
    .filter((n) => (n.links?.length ?? 0) > 0)
    .map((n) => ({
      id: n.id,
      label: n.label,
      comment: n.comment,
      // Déjà générés pour la fiche du plan (aucun coût en plus ici) : le
      // détail sert de « comment faire », la photo illustre la règle.
      detail: n.detail || undefined,
      photo: n.imageUrl || n.images?.[0],
      sources: resolveLinks(n.links),
    }));
  const lockedRulesCount = trial ? todos.slice(TRIAL_OPEN_STEPS).filter((n) => (n.links?.length ?? 0) > 0).length : 0;

  // Essai : les dernières actus du flux officiel, SANS tri par l'IA (gratuit).
  let trialNews: NewsFeed["items"] = [];
  let trialNewsTotal = 0;
  if (trial) {
    const all = await fetchOfficialNews();
    const pro = all.filter((n) => n.link.includes("entreprendre.service-public"));
    const pool = pro.length >= 4 ? pro : all;
    trialNewsTotal = pool.length;
    trialNews = pool.slice(0, 4);
  }

  // Abonné : retri automatique (aucun bouton, comme l'Analyse) dès que le
  // projet a changé depuis le dernier tri — sinon, au rythme du forfait.
  const hash = !trial && schemaForHash ? schemaHashOf(schemaForHash, idea.rawInput) : "";
  const dueByTime = !trial && news ? Date.now() - new Date(news.fetchedAt).getTime() >= rights.refreshEveryHours * 3600 * 1000 : false;
  const needsRefresh = !trial && (!news || news.newsHash !== hash || dueByTime);
  // Actus publiées depuis la dernière visite, pas encore vues (lecture seule
  // ici : la case « vu » se coche depuis l'Accueil, comme pour la concurrence).
  const newLinks = !trial ? unseenNews(news).map((n) => n.link) : [];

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
                href={`/dashboard/actus?idea=${i.id}`}
                className={i.id === idea.id ? "btn-primary" : "btn-secondary"}
                style={{ fontSize: 12, padding: "5px 12px", borderRadius: 999 }}
              >
                {i.title}
              </Link>
            ))}
          </div>
        )}
        <NewsSpace
          key={idea.id}
          ideaId={idea.id}
          projectTitle={projectTitle}
          rules={rules}
          lockedRulesCount={lockedRulesCount}
          initialNews={trial ? trialNews : undefined}
          trialNewsTotal={trial ? trialNewsTotal : undefined}
          news={!trial ? news : null}
          newLinks={newLinks}
          needsRefresh={needsRefresh}
          level={level}
          tierName={TIER_NAMES[level]}
          rights={rights}
          trial={trial}
          view={searchParams.view === "actus" || searchParams.view === "regles" ? searchParams.view : "hub"}
        />
      </div>
    </div>
  );
}
