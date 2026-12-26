import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { optedOutUserIds } from "@/lib/email/unsubscribe";
import { sendEmail } from "@/lib/email/send";
import { buildDailyDigestEmail } from "@/lib/email/daily-digest";
import { rateLimit } from "@/lib/rate-limit";
import { runAccountRetention } from "@/lib/account-retention";

export const maxDuration = 60;

export const dynamic = "force-dynamic";

// Appelé une fois par jour par le cron Vercel (voir vercel.json).
// CRON_SECRET est OBLIGATOIRE : sans lui, n'importe qui pourrait déclencher
// l'envoi d'emails à tous les utilisateurs. Vercel Cron envoie
// automatiquement « Authorization: Bearer <CRON_SECRET> » quand la variable
// est définie dans le projet.
export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("[cron/daily-email] CRON_SECRET absent : envoi bloqué par sécurité.");
    return NextResponse.json({ error: "CRON_SECRET non configuré." }, { status: 503 });
  }
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Seulement les personnes qui utilisent le service (abonnés actifs, essai
  // en cours) : jamais les anciens comptes, ni les adresses de test. Avant,
  // l'e-mail partait à TOUS les inscrits (risque de spam et de blocage Gmail).
  const candidates = await db.user.findMany({
    where: {
      subscriptionStatus: { in: ["ACTIVE", "TRIAL"] },
      NOT: { email: { endsWith: ".test" } },
    },
    select: {
      id: true,
      email: true,
      subscriptionStatus: true,
      trialStartedAt: true,
      plan: true,
      isAdmin: true,
      ideas: {
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: {
          title: true,
          quests: {
            where: { status: "PENDING" },
            orderBy: { order: "asc" },
            take: 2,
            select: { title: true, track: true },
          },
        },
      },
    },
  });

  // Jamais aux personnes qui ont cliqué « Ne plus recevoir ces e-mails ».
  const optedOut = await optedOutUserIds();
  const users = candidates.filter((u) => hasDashboardAccess(u) && !optedOut.has(u.id));

  let sent = 0;
  let failed = 0;

  const startedAt = Date.now();
  for (const user of users) {
    // On s'arrête avant la limite de temps ; personne ne reçoit deux fois
    // l'e-mail le même jour, même si la tâche est relancée.
    if (Date.now() - startedAt > 45_000) break;
    const once = await rateLimit(`digest:${user.id}`, 1, 20 * 3600);
    if (!once.ok) continue;
    const latestIdea = user.ideas[0];
    const { subject, html } = buildDailyDigestEmail({
      userId: user.id,
      ideaTitle: latestIdea?.title ?? null,
      quests: latestIdea?.quests ?? [],
    });

    try {
      // "onboarding@resend.dev" = adresse de test fournie par Resend, qui
      // Solution temporaire via Gmail (voir lib/email/send.ts) — Resend
      // seul ne marche pas sans domaine vérifié pour envoyer à autre chose
      // que l'adresse du compte Resend lui-même. À remplacer une fois un
      // domaine vérifié (Resend → Domains → Add Domain → enregistrements
      // DNS) : il suffira de changer lib/email/send.ts, rien d'autre ici.
      await sendEmail({
        to: user.email,
        subject,
        html,
      });
      sent++;
    } catch (err) {
      console.error(`Échec envoi email pour ${user.id}:`, err);
      failed++;
    }
  }

  // Nettoyage des comptes inactifs (jamais payé → 2 mois, résilié → relance
  // puis 1 an), après l'envoi des e-mails du jour, avec son propre budget
  // de temps pour rester largement sous maxDuration (60s).
  const retention = await runAccountRetention(8_000).catch((err) => {
    console.error("[cron/daily-email] Échec du nettoyage des comptes inactifs :", err);
    return { deletedNeverPaid: 0, warned: 0, deletedCanceled: 0 };
  });

  return NextResponse.json({ sent, failed, total: users.length, retention });
}
