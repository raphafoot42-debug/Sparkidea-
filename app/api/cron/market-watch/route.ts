import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { refreshMarket } from "@/lib/competitors";
import { isWatchDue, marketRightsFor, unseenNewcomers } from "@/lib/market-watch";
import type { MarketScan } from "@/lib/market-types";
import { sendEmail } from "@/lib/email/send";
import { buildCompetitorAlertEmail } from "@/lib/email/competitor-alert";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Veille concurrence automatique, appelée une fois par jour par le cron
// Vercel (voir vercel.json), même si le client ne se connecte pas :
// - relance la recherche de chaque projet dont la veille est due (Pro chaque
//   mois, Élite toutes les 2 semaines, sur mesure dès 150 € chaque semaine) ;
// - forfaits dès 150 € : envoie un e-mail quand de nouveaux concurrents
//   apparaissent (jamais deux fois pour la même entreprise).
// Aucun coût IA : seulement l'annuaire public des entreprises (gratuit).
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
  const budgetMs = 50_000; // on s'arrête avant la limite : le reste passe demain
  let refreshed = 0;
  let emailed = 0;

  const users = await db.user.findMany({
    where: { OR: [{ subscriptionStatus: "ACTIVE" }, { isAdmin: true }] },
  });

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
      if (!market) continue;

      let dirty = false;
      try {
        if (isWatchDue(market, rights)) {
          const next = await refreshMarket(market, idea.rawInput || idea.title, { wideZone: rights.wideZone });
          if (next) {
            market = next;
            refreshed++;
            dirty = true;
          }
        }

        // E-mail (dès 150 €) : seulement les nouveautés pas encore vues sur le
        // tableau de bord et pas encore annoncées.
        let emailedSirets = market.emailedSirets ?? [];
        if (rights.emailAlerts) {
          const toAnnounce = unseenNewcomers(market).filter((b) => !emailedSirets.includes(b.siret));
          if (toAnnounce.length > 0) {
            const projectTitle = typeof schema.projectTitle === "string" ? schema.projectTitle : idea.title;
            const { subject, html } = buildCompetitorAlertEmail({
              firstName: user.firstName ?? null,
              projectTitle,
              city: market.city,
              since: market.previousFetchedAt ?? null,
              ideaId: idea.id,
              newcomers: toAnnounce,
            });
            await sendEmail({ to: user.email, subject, html });
            emailedSirets = [...emailedSirets, ...toAnnounce.map((b) => b.siret)];
            emailed++;
            dirty = true;
          }
        }

        if (dirty) {
          const updated: MarketScan = { ...market, emailedSirets };
          // Relecture juste avant d'écrire : ne pas écraser une modification
          // faite entre-temps sur le projet.
          const fresh = await db.idea.findUnique({ where: { id: idea.id }, select: { schemaData: true } });
          const latest = fresh ? (JSON.parse(fresh.schemaData) as Record<string, unknown>) : schema;
          await db.idea.update({
            where: { id: idea.id },
            data: { schemaData: JSON.stringify({ ...latest, market: updated }) },
          });
        }
      } catch (err) {
        console.error(`[cron/market-watch] Échec pour le projet ${idea.id} :`, err);
      }
    }
  }

  return NextResponse.json({ refreshed, emailed, users: users.length });
}
