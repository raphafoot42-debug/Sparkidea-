import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { refreshMarket } from "@/lib/competitors";
import { isWatchDue, marketRightsFor, unseenNewcomers } from "@/lib/market-watch";
import type { MarketScan } from "@/lib/market-types";
import type { NewsFeed } from "@/lib/news-types";
import { refreshProjectNews, unseenNews } from "@/lib/news";
import { NEWS_RIGHTS, tierLevelFor } from "@/lib/plan-rights";
import { sendEmail } from "@/lib/email/send";
import { buildCompetitorAlertEmail } from "@/lib/email/competitor-alert";
import { optedOutUserIds } from "@/lib/email/unsubscribe";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Veille concurrence automatique, appelée une fois par jour par le cron
// Vercel (voir vercel.json), même si le client ne se connecte pas :
// - relance la recherche de chaque projet dont la veille est due (Pro chaque
//   mois, Élite toutes les 2 semaines, sur mesure dès 150 € chaque semaine) ;
// - forfaits dès 150 € : met aussi à jour les règles et aides officielles, et
//   envoie un e-mail « Du nouveau pour ton projet » (nouveaux concurrents,
//   nouvelles règles et aides), jamais deux fois pour la même chose.
// Concurrence : gratuit (annuaire public). Actus : l'IA ne repasse que si
// l'administration a publié du nouveau.
// CRON_SECRET obligatoire, comme pour /api/cron/daily-email.
export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("[cron/market-watch] CRON_SECRET absent : veille bloquée par sécurité.");
    return NextResponse.json({ error: "CRON_SECRET non configuré." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const budgetMs = 30_000; // on ne commence plus de projet après 30 s : un projet peut prendre ~25 s, le reste passe demain
  let refreshed = 0;
  let emailed = 0;

  const users = await db.user.findMany({
    where: {
      OR: [{ subscriptionStatus: "ACTIVE" }, { isAdmin: true }],
      // Comptes de test (adresses en .test) : jamais d'e-mail ni d'appel IA.
      NOT: { email: { endsWith: ".test" } },
    },
  });

  const optedOut = await optedOutUserIds();

  for (const user of users) {
    if (Date.now() - startedAt > budgetMs) break;
    if (!hasDashboardAccess(user)) continue;
    const rights = marketRightsFor(user);
    if (rights.refreshEveryDays === null) continue;

    const ideas = await db.idea.findMany({
      where: { userId: user.id },
      select: { id: true, title: true, rawInput: true, schemaData: true },
    });

    for (const idea of ideas) {
      if (Date.now() - startedAt > budgetMs) break;
      let schema: Record<string, unknown>;
      try {
        schema = JSON.parse(idea.schemaData) as Record<string, unknown>;
      } catch {
        continue;
      }
      let market = (schema.market as MarketScan | undefined) ?? null;
      let news = (schema.news as NewsFeed | undefined) ?? null;
      if (!market && !news) continue;
      const projectText = `${typeof schema.projectTitle === "string" ? schema.projectTitle : idea.title}\n${idea.rawInput}`;

      let marketDirty = false;
      let newsDirty = false;
      try {
        if (market && isWatchDue(market, rights)) {
          const next = await refreshMarket(market, idea.rawInput || idea.title, { wideZone: rights.wideZone });
          if (next) {
            market = next;
            refreshed++;
            marketDirty = true;
          }
        }

        // Règles et aides officielles : seulement pour les forfaits avec
        // e-mail (dès 150 €), et l'IA ne repasse que si l'administration a
        // publié du nouveau. Les autres forfaits sont mis à jour quand le
        // client ouvre son tableau de bord.
        if (rights.emailAlerts && news) {
          const nr = NEWS_RIGHTS[tierLevelFor(user)];
          const due = new Date(news.fetchedAt).getTime() + nr.refreshEveryHours * 3600 * 1000 <= Date.now();
          if (due) {
            const next = await refreshProjectNews(news, projectText, { count: nr.items, explain: nr.explain });
            if (next) {
              news = next;
              newsDirty = true;
            }
          }
        }

        // E-mail (dès 150 €) : seulement ce qui n'a pas encore été vu sur le
        // tableau de bord ni annoncé.
        let emailedSirets = market?.emailedSirets ?? [];
        let emailedLinks = news?.emailedLinks ?? [];
        // Une seule alerte par projet et par jour, même si la tâche est
        // relancée ou coupée juste après l'envoi (vérifié seulement s'il y a
        // quelque chose à envoyer, plus bas).
        if (rights.emailAlerts && !optedOut.has(user.id)) {
          const newcomers = unseenNewcomers(market).filter((b) => !emailedSirets.includes(b.siret));
          const freshNews = unseenNews(news).filter((n) => !emailedLinks.includes(n.link));
          const hasNews = newcomers.length > 0 || freshNews.length > 0;
          if (hasNews && (await rateLimit(`alert-mail:${idea.id}`, 1, 20 * 3600)).ok) {
            const projectTitle = typeof schema.projectTitle === "string" ? schema.projectTitle : idea.title;
            const { subject, html } = buildCompetitorAlertEmail({
              userId: user.id,
              firstName: user.firstName ?? null,
              projectTitle,
              city: market?.city ?? "",
              since: market?.previousFetchedAt ?? null,
              ideaId: idea.id,
              newcomers,
              news: freshNews,
            });
            await sendEmail({ to: user.email, subject, html });
            emailed++;
            if (newcomers.length > 0) {
              emailedSirets = [...emailedSirets, ...newcomers.map((b) => b.siret)];
              marketDirty = true;
            }
            if (freshNews.length > 0) {
              emailedLinks = [...emailedLinks, ...freshNews.map((n) => n.link)];
              newsDirty = true;
            }
          }
        }

        if (marketDirty || newsDirty) {
          // Relecture juste avant d'écrire : ne pas écraser une modification
          // faite entre-temps sur le projet.
          const fresh = await db.idea.findUnique({ where: { id: idea.id }, select: { schemaData: true } });
          const latest = fresh ? (JSON.parse(fresh.schemaData) as Record<string, unknown>) : schema;
          await db.idea.update({
            where: { id: idea.id },
            data: {
              schemaData: JSON.stringify({
                ...latest,
                ...(marketDirty && market ? { market: { ...market, emailedSirets } } : {}),
                ...(newsDirty && news ? { news: { ...news, emailedLinks } } : {}),
              }),
            },
          });
        }
      } catch (err) {
        console.error(`[cron/market-watch] Échec pour le projet ${idea.id} :`, err);
      }
    }
  }

  return NextResponse.json({ refreshed, emailed, users: users.length });
}
