import { NextResponse, type NextRequest } from "next/server";
import { db } from "./db";

// Limiteur de fréquence côté SERVEUR (on ne fait jamais confiance au
// navigateur pour compter). Utilise la table "RateLimit" déjà présente en base
// (clé, début de fenêtre, compteur) : une ligne par clé, remise à zéro quand la
// fenêtre est dépassée, en une seule requête atomique.
//
// En cas de panne de la base, on LAISSE PASSER (et on le note dans les logs) :
// une panne ne doit jamais bloquer tous les visiteurs.

export function clientIp(req: NextRequest): string {
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "inconnu";
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ ok: boolean; retryAfterSeconds: number }> {
  try {
    const rows = await db.$queryRaw<{ count: number; windowStart: Date }[]>`
      INSERT INTO "RateLimit" ("key", "windowStart", "count")
      VALUES (${key}, NOW(), 1)
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimit"."windowStart" < NOW() - make_interval(secs => ${windowSeconds}::double precision)
                       THEN 1 ELSE "RateLimit"."count" + 1 END,
        "windowStart" = CASE WHEN "RateLimit"."windowStart" < NOW() - make_interval(secs => ${windowSeconds}::double precision)
                             THEN NOW() ELSE "RateLimit"."windowStart" END
      RETURNING "count", "windowStart"`;
    const row = rows[0];
    if (!row) return { ok: true, retryAfterSeconds: 0 };
    const count = Number(row.count);
    if (count <= limit) return { ok: true, retryAfterSeconds: 0 };
    const elapsed = (Date.now() - new Date(row.windowStart).getTime()) / 1000;
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(windowSeconds - elapsed)) };
  } catch (err) {
    console.error("[rate-limit] Base indisponible, requête laissée passer :", err);
    return { ok: true, retryAfterSeconds: 0 };
  }
}

export function tooMany(message: string, retryAfterSeconds: number) {
  return NextResponse.json({ error: message }, { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } });
}

/**
 * Lit un compteur sans l'augmenter : true si la clé a déjà atteint `limit`
 * dans la fenêtre en cours (sert à bloquer AVANT de vérifier un mot de passe).
 */
export async function isLimited(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const rows = await db.$queryRaw<{ count: number }[]>`
      SELECT "count" FROM "RateLimit"
      WHERE "key" = ${key}
        AND "windowStart" >= NOW() - make_interval(secs => ${windowSeconds}::double precision)
      LIMIT 1`;
    return rows.length > 0 && Number(rows[0].count) >= limit;
  } catch {
    return false;
  }
}

/** Remet un compteur à zéro (ex. connexion réussie). */
export async function clearLimit(key: string): Promise<void> {
  await db.$executeRaw`DELETE FROM "RateLimit" WHERE "key" = ${key}`.catch(() => 0);
}

/** Fait repartir la fenêtre d'une clé à maintenant (le blocage dure toute la fenêtre). */
export async function restartLimitWindow(key: string): Promise<void> {
  await db.$executeRaw`UPDATE "RateLimit" SET "windowStart" = NOW() WHERE "key" = ${key}`.catch(() => 0);
}
