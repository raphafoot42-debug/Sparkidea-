import { db } from "./db";
import { rateLimit } from "./rate-limit";
import { sendEmail } from "./email/send";
import { buildRetentionWarningEmail } from "./email/retention-warning";
import { optedOutUserIds } from "./email/unsubscribe";

// -----------------------------------------------------------------------
// Nettoyage des comptes inactifs (26/12, décidé avec Raphaël). Deux cas,
// jamais les abonnés actifs :
// - Jamais payé (essai gratuit jamais transformé) : juste du remplissage
//   inutile en base, supprimé directement 2 mois après la dernière
//   connexion, sans e-mail (si la personne revient, elle recrée un compte).
// - Ancien abonné (résilié) : plus de respect, on prévient par e-mail tous
//   les ~2 mois (lib/email/retention-warning.ts, ton calme), puis on
//   supprime après 1 an sans retour.
// Jamais les comptes admin ni les adresses de test (".test").
// -----------------------------------------------------------------------
const NEVER_PAID_INACTIVE_DAYS = 60;
const CANCELED_WARN_EVERY_DAYS = 60;
const CANCELED_DELETE_AFTER_DAYS = 365;

// Sécurité pour la toute première mise en ligne (26/12) : tant que cette
// variable n'est pas définie sur Vercel, on SIMULE (on compte et on log,
// mais on ne supprime rien ni n'envoie d'e-mail) — le temps de vérifier les
// chiffres dans les logs Vercel avant d'activer pour de vrai. Mettre
// RETENTION_LIVE=1 dans les variables d'environnement pour l'activer.
const LIVE = process.env.RETENTION_LIVE === "1";

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function deleteAccount(userId: string): Promise<void> {
  // UserSession est une table ajoutée à la main dans Supabase (pas dans
  // schema.prisma, voir lib/auth.ts) : à nettoyer à la main aussi.
  await db.$executeRaw`DELETE FROM "UserSession" WHERE "userId" = ${userId}`.catch(() => 0);
  await db.user.delete({ where: { id: userId } }).catch((err) => {
    console.error(`[account-retention] Échec suppression du compte ${userId} :`, err);
  });
}

export async function runAccountRetention(
  timeBudgetMs = 8_000
): Promise<{ deletedNeverPaid: number; warned: number; deletedCanceled: number }> {
  const start = Date.now();
  let deletedNeverPaid = 0;
  let warned = 0;
  let deletedCanceled = 0;

  // --- Jamais payé, inactif depuis 2 mois : suppression directe. ---
  const neverPaid = await db.user.findMany({
    where: {
      subscriptionStatus: { in: ["TRIAL", "NONE"] },
      isAdmin: false,
      NOT: { email: { endsWith: ".test" } },
      OR: [{ lastLoginAt: { lt: daysAgo(NEVER_PAID_INACTIVE_DAYS) } }, { lastLoginAt: null, createdAt: { lt: daysAgo(NEVER_PAID_INACTIVE_DAYS) } }],
    },
    select: { id: true },
  });
  for (const u of neverPaid) {
    if (Date.now() - start > timeBudgetMs) return { deletedNeverPaid, warned, deletedCanceled };
    if (LIVE) await deleteAccount(u.id);
    else console.log(`[account-retention] SIMULATION : supprimerait le compte jamais-payé ${u.id}`);
    deletedNeverPaid++;
  }

  // --- Ancien abonné résilié : relance tous les ~2 mois, suppression à 1 an. ---
  const canceled = await db.user.findMany({
    where: {
      subscriptionStatus: "CANCELED",
      isAdmin: false,
      NOT: { email: { endsWith: ".test" } },
      lastLoginAt: { lt: daysAgo(CANCELED_WARN_EVERY_DAYS) },
    },
    select: { id: true, email: true, firstName: true, language: true, lastLoginAt: true },
  });
  const optedOut = await optedOutUserIds();
  for (const u of canceled) {
    if (Date.now() - start > timeBudgetMs) break;
    const inactiveDays = u.lastLoginAt ? (Date.now() - u.lastLoginAt.getTime()) / 86_400_000 : Infinity;
    if (inactiveDays >= CANCELED_DELETE_AFTER_DAYS) {
      if (LIVE) await deleteAccount(u.id);
      else console.log(`[account-retention] SIMULATION : supprimerait le compte résilié ${u.id} (inactif depuis ${Math.round(inactiveDays)} j)`);
      deletedCanceled++;
      continue;
    }
    if (optedOut.has(u.id)) continue;
    // Une relance au plus tous les CANCELED_WARN_EVERY_DAYS jours par compte.
    const once = await rateLimit(`retention-warn:${u.id}`, 1, CANCELED_WARN_EVERY_DAYS * 24 * 3600);
    if (!once.ok) continue;
    if (!LIVE) {
      console.log(`[account-retention] SIMULATION : enverrait une relance à ${u.id}`);
      warned++;
      continue;
    }
    const { subject, html } = buildRetentionWarningEmail({ userId: u.id, firstName: u.firstName, en: u.language === "en" });
    try {
      await sendEmail({ to: u.email, subject, html });
      warned++;
    } catch (err) {
      console.error(`[account-retention] Échec e-mail de relance pour ${u.id} :`, err);
    }
  }

  return { deletedNeverPaid, warned, deletedCanceled };
}
