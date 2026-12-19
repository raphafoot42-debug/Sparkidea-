import crypto from "crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";

// Code PIN par projet, façon profils Netflix (19/12, demandé par Raphaël).
// Un compte peut être partagé (gros forfait, un projet par ami) : chaque
// projet peut avoir son propre code PIN à 6 chiffres et son propre e-mail
// de récupération (celui de la personne à qui appartient le projet).
//
// Sécurité :
// - PIN haché (bcrypt), jamais stocké ni affiché en clair.
// - 3 PIN faux → bloqué 5 min ; chaque nouveau blocage double la durée
//   (5, 10, 20, 40 min… jusqu'à 24 h). Même un robot ne peut tester que
//   quelques PIN par jour : il lui faudrait des siècles pour trouver.
// - Une fois le bon PIN tapé, un cookie signé ouvre le projet 7 jours sur
//   cet appareil ; changer ou retirer le PIN invalide tous ces cookies.
// - Toutes les pages du projet et les conversations Spark le vérifient
//   côté serveur.
//
// Table ajoutée À LA MAIN dans Supabase (SQL-a-coller-dans-Supabase.txt),
// pas dans prisma/schema.prisma : tant que le SQL n'est pas lancé, aucun
// projet n'est verrouillé et le site marche exactement comme avant.

const UNLOCK_DAYS = 7;
const MAX_FAILS = 3;
const BASE_LOCK_MS = 5 * 60 * 1000;
const MAX_LOCK_MS = 24 * 60 * 60 * 1000;
const cookieName = (ideaId: string) => `spark_unlock_${ideaId}`;

export const PIN_REGEX = /^[0-9]{6}$/;

export type ProjectLockRow = {
  ideaId: string;
  pinHash: string;
  recoveryEmail: string;
  failedAttempts: number;
  lockouts: number;
  lockedUntil: Date | null;
};

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET manquant dans .env");
  return s;
}

function hmac(value: string): string {
  return crypto.createHmac("sha256", secret()).update(value).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Empreinte courte du hash : change dès que le PIN change.
function fingerprint(pinHash: string): string {
  return crypto.createHash("sha256").update(pinHash).digest("hex").slice(0, 16);
}

export async function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, 12);
}

/** Verrou d'un projet, ou null s'il n'a pas de PIN (ou si la table n'existe pas encore). */
export async function getLock(ideaId: string): Promise<ProjectLockRow | null> {
  try {
    const rows = await db.$queryRaw<ProjectLockRow[]>`
      SELECT "ideaId", "pinHash", "recoveryEmail", "failedAttempts", "lockouts", "lockedUntil"
      FROM "ProjectLock" WHERE "ideaId" = ${ideaId} LIMIT 1`;
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

/** Projets protégés parmi une liste. Table absente : aucun. */
export async function getLockedIds(ideaIds: string[]): Promise<Set<string>> {
  if (ideaIds.length === 0) return new Set();
  try {
    const rows = await db.$queryRaw<{ ideaId: string }[]>`
      SELECT "ideaId" FROM "ProjectLock" WHERE "ideaId" = ANY(${ideaIds})`;
    return new Set(rows.map((r) => r.ideaId));
  } catch {
    return new Set();
  }
}

/** Les tables de sécurité existent-elles ? (sinon on n'affiche pas l'option) */
export async function locksReady(): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1 FROM "ProjectLock" LIMIT 1`;
    await db.$queryRaw`SELECT 1 FROM "SecurityCode" LIMIT 1`;
    return true;
  } catch {
    return false;
  }
}

/** Crée ou remplace le PIN d'un projet (remet les compteurs d'essais à zéro). */
export async function savePin(ideaId: string, pinHash: string, recoveryEmail: string) {
  await db.$executeRaw`
    INSERT INTO "ProjectLock" ("ideaId", "pinHash", "recoveryEmail", "failedAttempts", "lockouts", "lockedUntil", "updatedAt")
    VALUES (${ideaId}, ${pinHash}, ${recoveryEmail}, 0, 0, NULL, NOW())
    ON CONFLICT ("ideaId") DO UPDATE SET
      "pinHash" = ${pinHash}, "recoveryEmail" = ${recoveryEmail},
      "failedAttempts" = 0, "lockouts" = 0, "lockedUntil" = NULL, "updatedAt" = NOW()`;
}

export async function setRecoveryEmail(ideaId: string, email: string) {
  await db.$executeRaw`UPDATE "ProjectLock" SET "recoveryEmail" = ${email}, "updatedAt" = NOW() WHERE "ideaId" = ${ideaId}`;
}

export async function removePin(ideaId: string) {
  await db.$executeRaw`DELETE FROM "ProjectLock" WHERE "ideaId" = ${ideaId}`;
  cookies().delete(cookieName(ideaId));
}

export type PinCheck =
  | { ok: true }
  | { ok: false; reason: "wrong"; attemptsLeft: number }
  | { ok: false; reason: "blocked"; retryInMinutes: number; justBlocked: boolean };

/**
 * Vérifie un PIN avec la limite d'essais. Le compteur est en base : il ne
 * se contourne ni en changeant d'appareil, ni en vidant ses cookies. Chaque
 * essai est « réservé » en base AVANT la comparaison, en une seule requête :
 * même 1000 essais envoyés en même temps n'en font passer que 3.
 */
export async function checkPin(lock: ProjectLockRow, pin: string): Promise<PinCheck> {
  const reserved = await db.$queryRaw<{ failedAttempts: number; lockouts: number }[]>`
    UPDATE "ProjectLock" SET "failedAttempts" = "failedAttempts" + 1
    WHERE "ideaId" = ${lock.ideaId}
      AND ("lockedUntil" IS NULL OR "lockedUntil" <= NOW())
      AND "failedAttempts" < ${MAX_FAILS}
    RETURNING "failedAttempts", "lockouts"`;

  if (reserved.length === 0) {
    const fresh = await getLock(lock.ideaId);
    const until = fresh?.lockedUntil ? new Date(fresh.lockedUntil).getTime() : Date.now() + BASE_LOCK_MS;
    return {
      ok: false,
      reason: "blocked",
      retryInMinutes: Math.max(1, Math.ceil((until - Date.now()) / 60000)),
      justBlocked: false,
    };
  }

  const good = PIN_REGEX.test(pin) && (await bcrypt.compare(pin, lock.pinHash));
  if (good) {
    await db.$executeRaw`
      UPDATE "ProjectLock" SET "failedAttempts" = 0, "lockouts" = 0, "lockedUntil" = NULL WHERE "ideaId" = ${lock.ideaId}`;
    return { ok: true };
  }

  const fails = Number(reserved[0].failedAttempts);
  if (fails >= MAX_FAILS) {
    const lockouts = Number(reserved[0].lockouts) + 1;
    const ms = Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** (lockouts - 1));
    await db.$executeRaw`
      UPDATE "ProjectLock" SET "failedAttempts" = 0, "lockouts" = ${lockouts}, "lockedUntil" = NOW() + make_interval(secs => ${ms / 1000}::double precision)
      WHERE "ideaId" = ${lock.ideaId}`;
    return { ok: false, reason: "blocked", retryInMinutes: Math.ceil(ms / 60000), justBlocked: true };
  }
  return { ok: false, reason: "wrong", attemptsLeft: MAX_FAILS - fails };
}

export function pinErrorMessage(check: Exclude<PinCheck, { ok: true }>): string {
  if (check.reason === "blocked") {
    const m = check.retryInMinutes;
    const wait = m >= 60 ? `${Math.ceil(m / 60)} h` : `${m} min`;
    return `Trop d'essais. Le projet est bloqué pendant ${wait}.`;
  }
  return `Code PIN incorrect. ${check.attemptsLeft} essai${check.attemptsLeft > 1 ? "s" : ""} restant${check.attemptsLeft > 1 ? "s" : ""}.`;
}

/** Ouvre le projet sur cet appareil (cookie signé, 7 jours). */
export function grantUnlock(ideaId: string, pinHash: string) {
  const issued = Date.now();
  const payload = `${ideaId}|${issued}|${fingerprint(pinHash)}`;
  cookies().set(cookieName(ideaId), `${issued}.${hmac(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * UNLOCK_DAYS,
  });
}

/** Referme le projet sur cet appareil. */
export function revokeUnlock(ideaId: string) {
  cookies().delete(cookieName(ideaId));
}

function hasValidUnlock(ideaId: string, pinHash: string): boolean {
  const raw = cookies().get(cookieName(ideaId))?.value;
  if (!raw) return false;
  const dot = raw.indexOf(".");
  if (dot === -1) return false;
  const issued = Number(raw.slice(0, dot));
  if (!Number.isFinite(issued) || Date.now() - issued > UNLOCK_DAYS * 86_400_000) return false;
  return safeEqual(raw.slice(dot + 1), hmac(`${ideaId}|${issued}|${fingerprint(pinHash)}`));
}

/** true si le projet est libre d'accès sur cet appareil (pas de PIN, ou PIN déjà tapé). */
export async function isProjectOpen(ideaId: string): Promise<boolean> {
  const lock = await getLock(ideaId);
  return !lock || hasValidUnlock(ideaId, lock.pinHash);
}

/** Projets ouverts sur cet appareil parmi ceux qui sont protégés. */
export async function getOpenedIds(lockedIds: Set<string>): Promise<Set<string>> {
  const opened = new Set<string>();
  for (const id of Array.from(lockedIds)) {
    const lock = await getLock(id);
    if (lock && hasValidUnlock(id, lock.pinHash)) opened.add(id);
  }
  return opened;
}

/**
 * À appeler dans chaque page du tableau de bord, juste après avoir choisi le
 * projet affiché : s'il est protégé et pas encore ouvert sur cet appareil, on
 * renvoie vers Historique, qui demande le PIN puis ramène ici.
 */
export async function requireProjectOpen(ideaId: string, nextPath: string) {
  if (await isProjectOpen(ideaId)) return;
  redirect(`/dashboard/ideas?unlock=${encodeURIComponent(ideaId)}&next=${encodeURIComponent(nextPath)}`);
}
