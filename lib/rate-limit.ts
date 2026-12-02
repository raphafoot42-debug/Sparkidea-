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
