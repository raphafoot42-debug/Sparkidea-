import { createHmac, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";

// Désinscription des e-mails automatiques (actions du jour, veille).
// Chaque e-mail contient un lien signé (impossible à deviner pour un autre
// compte). Le choix est rangé dans la table "EmailOptOut", créée à la main
// dans Supabase (comme "RateLimit", elle n'est PAS dans schema.prisma) :
// si elle n'existe pas encore, rien ne casse, on considère simplement que
// personne ne s'est désinscrit.

function secret(): string {
  return process.env.SESSION_SECRET || "spark-idea-unsubscribe";
}

export function unsubscribeToken(userId: string): string {
  return createHmac("sha256", secret()).update(`unsubscribe:${userId}`).digest("hex").slice(0, 32);
}

export function isValidUnsubscribeToken(userId: string, token: string): boolean {
  const expected = Buffer.from(unsubscribeToken(userId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function unsubscribeUrl(userId: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_URL || "https://spark-idea-two.vercel.app";
  return `${base}/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(userId)}`;
}

// Pied de page commun à tous les e-mails automatiques.
export function emailFooterHtml(userId: string): string {
  return `
    <p style="font-size:11px;color:#999;line-height:1.5;margin-top:28px;border-top:1px solid #eee;padding-top:12px;">
      Tu reçois cet e-mail parce que tu as un compte Spark Idea.
      <a href="${unsubscribeUrl(userId)}" style="color:#999;">Ne plus recevoir ces e-mails</a>
    </p>`;
}

export async function optedOutUserIds(): Promise<Set<string>> {
  try {
    const rows = await db.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "EmailOptOut"`;
    return new Set(rows.map((r) => r.userId));
  } catch {
    return new Set();
  }
}

export async function setEmailOptOut(userId: string, off: boolean): Promise<boolean> {
  try {
    if (off) {
      await db.$executeRaw`INSERT INTO "EmailOptOut" ("userId") VALUES (${userId}) ON CONFLICT ("userId") DO NOTHING`;
    } else {
      await db.$executeRaw`DELETE FROM "EmailOptOut" WHERE "userId" = ${userId}`;
    }
    return true;
  } catch (err) {
    console.error("[unsubscribe] Table EmailOptOut absente ou inaccessible :", err);
    return false;
  }
}
