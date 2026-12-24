import type { NextRequest } from "next/server";
import { db } from "./db";
import { clientIp } from "./rate-limit";
import { isTestMode } from "./test-mode";

// ---------------------------------------------------------------------------
// Plafond de dépense IA du côté GRATUIT (23/12, décidé avec Raphaël) :
// un visiteur sans compte ne peut JAMAIS coûter plus de 1 € sur 7 jours.
// Parcours normal : 0,50 € au plus (analyse 0,12, une mise à jour du plan
// 0,12, une dizaine de questions et 5 messages au chat, environ 0,15).
//
// Chaque appel IA gratuit « réserve » son coût estimé AVANT d'appeler l'IA,
// sur deux compteurs : la connexion internet ET l'appareil (cookie). Si l'un
// des deux dépasse 1 €, c'est bloqué. Les estimations sont volontairement
// hautes (on arrondit au-dessus).
//
// Contrairement aux limiteurs de fréquence (lib/rate-limit.ts), si la base
// est en panne on BLOQUE : de l'argent est en jeu.
//
// Plafond GLOBAL (24/12) : en plus du plafond par visiteur, tout le côté
// gratuit réuni ne peut pas dépasser FREE_GLOBAL_DAILY_CENTS par jour. Sans
// ça, quelqu'un qui change de connexion et d'appareil à chaque fois pourrait
// coûter 1 € par connexion, sans limite totale. 10 € par jour, c'est environ
// 20 parcours gratuits complets : largement au-dessus du trafic actuel. Pour
// une campagne de pub, monte ce chiffre AVANT de la lancer.
// ---------------------------------------------------------------------------

export const FREE_BUDGET_CENTS = 100; // 1 € par visiteur, sur 7 jours
export const FREE_GLOBAL_DAILY_CENTS = 1000; // 10 € par jour, tous visiteurs réunis
const WINDOW_SECONDS = 7 * 24 * 3600;

/** Coût estimé de chaque appel gratuit, en centimes d'euro (arrondi au-dessus). */
export const FREE_COST = {
  question: 1, // une question de précision (Sonnet, réponse très courte)
  clarity: 1, // vérifier qu'une réponse est claire
  plan: 12, // le plan complet + l'avis (Sonnet)
  chat: 1, // une question au chat gratuit (Haiku)
} as const;

async function add(key: string, cents: number): Promise<number> {
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "windowStart", "count")
    VALUES (${key}, NOW(), ${cents})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowStart" < NOW() - make_interval(secs => ${WINDOW_SECONDS}::double precision)
                     THEN ${cents} ELSE "RateLimit"."count" + ${cents} END,
      "windowStart" = CASE WHEN "RateLimit"."windowStart" < NOW() - make_interval(secs => ${WINDOW_SECONDS}::double precision)
                           THEN NOW() ELSE "RateLimit"."windowStart" END
    RETURNING "count"`;
  return Number(rows[0]?.count ?? 0);
}

/**
 * Réserve `cents` sur le budget gratuit du visiteur. Renvoie false s'il a
 * déjà atteint 1 €, si le côté gratuit a atteint son plafond du jour, ou si
 * la base ne répond pas : il ne faut alors PAS appeler l'IA.
 */
export async function spendFree(req: NextRequest, cents: number, deviceId?: string | null): Promise<boolean> {
  if (isTestMode()) return true;
  try {
    // Une clé par jour (UTC) : le compteur repart à zéro chaque jour.
    const global = await add(`free-eur:global:${new Date().toISOString().slice(0, 10)}`, cents);
    if (global > FREE_GLOBAL_DAILY_CENTS) return false;
    const byIp = await add(`free-eur:ip:${clientIp(req)}`, cents);
    const byDevice = deviceId ? await add(`free-eur:dev:${deviceId}`, cents) : 0;
    return byIp <= FREE_BUDGET_CENTS && byDevice <= FREE_BUDGET_CENTS;
  } catch (err) {
    console.error("[free-budget] Base indisponible : appel IA gratuit bloqué par sécurité.", err);
    return false;
  }
}

// Vrai dans les deux cas (plafond du visiteur ou plafond du jour atteint).
export const FREE_BUDGET_MESSAGE =
  "L'essai sans compte est terminé pour le moment. Crée ton compte pour continuer : 4 jours gratuits, sans carte bancaire.";
