import crypto from "crypto";
import type Stripe from "stripe";
import { db } from "./db";
import { startOfCurrentMonth } from "./plan-limits";
import { isPackId, packById, type PackId } from "./token-pack-catalog";

// ---------------------------------------------------------------------------
// TOKENS EN PLUS (26/12) — côté serveur. Règles décidées avec Raphaël :
//  - disponibles pour tout abonné actif, même à 100 % de tokens ;
//  - ils s'ajoutent au total du mois en cours : forfait + packs du mois ;
//  - ils s'arrêtent à la fin du mois (le 1er, retour au seul forfait) ;
//  - 60 € au maximum par mois et par client ;
//  - crédités seulement quand Stripe confirme le paiement, jamais deux fois.
// Table "TokenPack" ajoutée à la main dans Supabase (SQL du 26/12). Tant
// qu'elle n'existe pas, les packs valent 0 et l'achat est refusé avant tout
// paiement : un client ne paie jamais sans recevoir ses tokens.
// Fichier serveur uniquement (accès base de données).
// ---------------------------------------------------------------------------

/** La table existe-t-elle ? (SQL du 26/12 lancé dans Supabase) */
export async function tokenPacksReady(): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1 FROM "TokenPack" LIMIT 1`;
    return true;
  } catch {
    return false;
  }
}

/** Tokens ajoutés au mois en cours par les packs achetés ce mois-ci. */
export async function extraTokensThisMonth(userId: string): Promise<number> {
  const since = startOfCurrentMonth();
  try {
    const rows = await db.$queryRaw<{ total: bigint | number | null }[]>`
      SELECT COALESCE(SUM("tokens"), 0) AS total FROM "TokenPack"
      WHERE "userId" = ${userId} AND "createdAt" >= ${since}`;
    return Number(rows[0]?.total ?? 0);
  } catch {
    return 0;
  }
}

export type PackPurchase = { id: string; pack: PackId; tokens: number; amountCents: number; createdAt: string };

/** Les packs achetés ce mois-ci, du plus récent au plus ancien. */
export async function packsThisMonth(userId: string): Promise<PackPurchase[]> {
  const since = startOfCurrentMonth();
  try {
    const rows = await db.$queryRaw<{ id: string; pack: string; tokens: number; amountCents: number; createdAt: Date }[]>`
      SELECT "id", "pack", "tokens", "amountCents", "createdAt" FROM "TokenPack"
      WHERE "userId" = ${userId} AND "createdAt" >= ${since}
      ORDER BY "createdAt" DESC`;
    return rows
      .filter((r) => isPackId(r.pack))
      .map((r) => ({
        id: r.id,
        pack: r.pack as PackId,
        tokens: Number(r.tokens),
        amountCents: Number(r.amountCents),
        createdAt: new Date(r.createdAt).toISOString(),
      }));
  } catch {
    return [];
  }
}

/** Montant déjà payé en packs ce mois-ci, en centimes (pour le plafond de 60 €). */
export async function packsSpentThisMonthCents(userId: string): Promise<number> {
  const since = startOfCurrentMonth();
  try {
    const rows = await db.$queryRaw<{ total: bigint | number | null }[]>`
      SELECT COALESCE(SUM("amountCents"), 0) AS total FROM "TokenPack"
      WHERE "userId" = ${userId} AND "createdAt" >= ${since} AND "tokens" > 0`;
    return Number(rows[0]?.total ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Crédite le pack d'une session Stripe payée. Appelé par le webhook ET au
 * retour sur Paramètres : le premier des deux crédite, l'autre ne fait rien
 * (une session Stripe ne crédite jamais deux fois). Le nombre de tokens vient
 * toujours de notre grille, jamais de ce qu'envoie le navigateur.
 */
export async function fulfillTokenSession(
  session: Stripe.Checkout.Session
): Promise<{ ok: true; tokens: number; userId: string } | { ok: false }> {
  const md = session.metadata ?? {};
  if (md.kind !== "tokens" || !md.userId || !isPackId(md.pack)) return { ok: false };
  if (session.payment_status !== "paid") return { ok: false };
  const pack = packById(md.pack);
  const paid = session.amount_total ?? 0;
  if (paid < pack.cents) return { ok: false };
  const paymentIntentId =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
  const id = crypto.randomUUID();
  await db.$executeRaw`
    INSERT INTO "TokenPack" ("id", "userId", "pack", "tokens", "amountCents", "stripeSessionId", "paymentIntentId", "createdAt")
    VALUES (${id}, ${md.userId}, ${pack.id}, ${pack.tokens}, ${paid}, ${session.id}, ${paymentIntentId}, NOW())
    ON CONFLICT ("stripeSessionId") DO NOTHING`;
  return { ok: true, tokens: pack.tokens, userId: md.userId };
}

/** Remboursement total d'un pack depuis Stripe : ses tokens sont retirés. */
export async function cancelTokenPackByPaymentIntent(paymentIntentId: string): Promise<boolean> {
  try {
    const n = await db.$executeRaw`UPDATE "TokenPack" SET "tokens" = 0 WHERE "paymentIntentId" = ${paymentIntentId}`;
    return n > 0;
  } catch {
    return false;
  }
}

/** Le paiement du reçu d'un pack (pour ouvrir le reçu de Stripe). */
export async function packPaymentIntent(userId: string, packRowId: string): Promise<string | null> {
  try {
    const rows = await db.$queryRaw<{ paymentIntentId: string | null }[]>`
      SELECT "paymentIntentId" FROM "TokenPack" WHERE "id" = ${packRowId} AND "userId" = ${userId} LIMIT 1`;
    return rows[0]?.paymentIntentId ?? null;
  } catch {
    return null;
  }
}
