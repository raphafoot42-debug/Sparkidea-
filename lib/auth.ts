import bcrypt from "bcryptjs";
import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { db } from "./db";

const SESSION_COOKIE = "spark_session";
// 180 jours (26/12, demandé par Raphaël pour l'application installable) :
// une fois connecté, on reste connecté sur cet appareil pendant 6 mois, pour
// ouvrir directement sur le tableau de bord au quotidien, comme une vraie
// application. Toujours révocable : changer de mot de passe ou se
// déconnecter partout (Paramètres > Appareils connectés) invalide le jeton
// immédiatement, quelle que soit sa date d'expiration.
const SESSION_DURATION_DAYS = 180;

// ----------------------------------------------------------------------- 
// Mots de passe : toujours hachés, jamais stockés ni affichés en clair.
// bcrypt est volontairement lent (c'est voulu, ça protège contre le
// bruteforce même si la base de données fuite un jour).
// -----------------------------------------------------------------------
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// -----------------------------------------------------------------------
// Sessions : un token aléatoire signé, stocké en cookie httpOnly (invisible
// et inaccessible en JavaScript côté client, donc protégé contre le XSS).
// Pour rester simple ici, le token EST l'identifiant utilisateur signé avec
// SESSION_SECRET, plus l'identifiant de l'appareil (voir « Appareils
// connectés » plus bas) pour pouvoir le déconnecter à distance.
// -----------------------------------------------------------------------
function sign(value: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET manquant dans .env");
  const hmac = crypto.createHmac("sha256", secret).update(value).digest("hex");
  return `${value}.${hmac}`;
}

function unsign(signed: string): string | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET manquant dans .env");
  const lastDot = signed.lastIndexOf(".");
  if (lastDot === -1) return null;
  const value = signed.slice(0, lastDot);
  const hmac = signed.slice(lastDot + 1);
  const expected = crypto.createHmac("sha256", secret).update(value).digest("hex");
  // Comparaison à temps constant pour éviter les attaques par timing.
  const a = Buffer.from(hmac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return value;
}

// Jeton de session : identifiant + date de création + empreinte du mot de
// passe, le tout signé. Le serveur refuse un jeton de plus de 30 jours, et
// changer de mot de passe déconnecte tous les autres appareils (l'empreinte
// ne correspond plus). Les anciens jetons (identifiant seul) sont refusés :
// les utilisateurs se reconnectent une fois.
function passwordFingerprint(passwordHash: string): string {
  return crypto.createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
}

// -----------------------------------------------------------------------
// Appareils connectés (19/12) : chaque connexion crée une ligne dans la
// table UserSession (ajoutée à la main dans Supabase, voir
// SQL-a-coller-dans-Supabase.txt). Son identifiant est dans le jeton : on
// peut ainsi lister les appareils et en déconnecter un (Paramètres).
// Tant que la table n'existe pas, tout marche comme avant (jeton sans
// identifiant). Une fois créée, les anciens jetons sont refusés : chacun se
// reconnecte une fois, et « Déconnecter partout » touche bien tout le monde.
// -----------------------------------------------------------------------
let sessionsTableSeenAt = 0; // dernière fois qu'on a vu la table exister

async function sessionsTableReady(): Promise<boolean> {
  if (Date.now() - sessionsTableSeenAt < 5 * 60 * 1000) return true;
  try {
    await db.$queryRaw`SELECT 1 FROM "UserSession" LIMIT 1`;
    sessionsTableSeenAt = Date.now();
    return true;
  } catch {
    return false;
  }
}

async function recordSession(userId: string): Promise<string> {
  const sid = crypto.randomBytes(16).toString("hex");
  const userAgent = (headers().get("user-agent") ?? "").slice(0, 300);
  try {
    await db.$executeRaw`
      INSERT INTO "UserSession" ("id", "userId", "userAgent", "createdAt", "lastSeenAt")
      VALUES (${sid}, ${userId}, ${userAgent}, NOW(), NOW())`;
    sessionsTableSeenAt = Date.now();
    return sid;
  } catch {
    return ""; // table pas encore créée : jeton à l'ancienne
  }
}

/** Marque toutes les sessions du compte comme déconnectées (changement de mot de passe). */
export async function revokeAllSessions(userId: string) {
  await db.$executeRaw`
    UPDATE "UserSession" SET "revokedAt" = NOW() WHERE "userId" = ${userId} AND "revokedAt" IS NULL`.catch(() => 0);
}

/** Identifiant de la session de cet appareil ("" si aucune). */
export function currentSessionId(): string {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const payload = token ? unsign(token) : null;
  return payload?.split("|")[3] ?? "";
}

// -----------------------------------------------------------------------
// Appareils connus (19/12) : un cookie signé garde les comptes déjà
// connectés depuis ce navigateur. Une connexion réussie depuis un appareil
// inconnu déclenche un e-mail « Est-ce toi ? » (lib/login-alerts.ts).
// -----------------------------------------------------------------------
const KNOWN_DEVICE_COOKIE = "spark_known";

function knownUserIds(): string[] {
  const raw = cookies().get(KNOWN_DEVICE_COOKIE)?.value;
  const payload = raw ? unsign(raw) : null;
  return payload ? payload.split(",").filter(Boolean) : [];
}

export function isKnownDevice(userId: string): boolean {
  return knownUserIds().includes(userId);
}

function rememberDevice(userId: string) {
  const ids = [userId, ...knownUserIds().filter((id) => id !== userId)].slice(0, 5);
  cookies().set(KNOWN_DEVICE_COOKIE, sign(ids.join(",")), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export function passwordFingerprintOf(passwordHash: string): string {
  return passwordFingerprint(passwordHash);
}

/** Signe / vérifie une valeur avec SESSION_SECRET (liens des e-mails de sécurité). */
export function signValue(value: string): string {
  return sign(value);
}
export function unsignValue(signed: string): string | null {
  return unsign(signed);
}

export async function createSession(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user) throw new Error("UNAUTHORIZED");
  const sid = await recordSession(userId);
  rememberDevice(userId);
  const token = sign(`${userId}|${Date.now()}|${passwordFingerprint(user.passwordHash)}|${sid}`);
  cookies().set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * SESSION_DURATION_DAYS,
  });
}

export async function destroySession() {
  const sid = currentSessionId();
  if (sid) {
    await db.$executeRaw`UPDATE "UserSession" SET "revokedAt" = NOW() WHERE "id" = ${sid}`.catch(() => 0);
  }
  cookies().delete(SESSION_COOKIE);
}

/** Vérifie que la session de l'appareil n'a pas été déconnectée. */
async function sessionStillValid(userId: string, sid: string): Promise<boolean> {
  if (!sid) return !(await sessionsTableReady());
  try {
    const rows = await db.$queryRaw<{ lastSeenAt: Date; revokedAt: Date | null }[]>`
      SELECT "lastSeenAt", "revokedAt" FROM "UserSession"
      WHERE "id" = ${sid} AND "userId" = ${userId} LIMIT 1`;
    const row = rows[0];
    if (!row || row.revokedAt) return false;
    // « Dernière activité » mise à jour au plus toutes les 10 minutes.
    if (Date.now() - new Date(row.lastSeenAt).getTime() > 10 * 60 * 1000) {
      await db.$executeRaw`UPDATE "UserSession" SET "lastSeenAt" = NOW() WHERE "id" = ${sid}`.catch(() => 0);
    }
    return true;
  } catch {
    return true; // base indisponible pour cette table : on ne bloque personne
  }
}

export async function getCurrentUser() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const payload = unsign(token);
  if (!payload) return null;
  const [userId, issuedAt, fingerprint, sid = ""] = payload.split("|");
  const issued = Number(issuedAt);
  if (!userId || !fingerprint || !Number.isFinite(issued)) return null;
  if (Date.now() - issued > SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000) return null;

  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || passwordFingerprint(user.passwordHash) !== fingerprint) return null;
  if (!(await sessionStillValid(userId, sid))) return null;
  return user;
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new Error("UNAUTHORIZED");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (!user.isAdmin) throw new Error("FORBIDDEN");
  return user;
}

// -----------------------------------------------------------------------
// Anti bruteforce : 3 échecs consécutifs verrouillent le compte 10 minutes
// (19/12, demandé par Raphaël ; avant : 5 échecs, 15 minutes).
// Le compteur repart de zéro dès qu'une connexion réussit. On verrouille
// le COMPTE (par email), pas l'IP — plus simple, et suffisant contre un
// bot qui teste des mots de passe sur un compte ciblé.
// -----------------------------------------------------------------------
export const MAX_FAILED_ATTEMPTS = 3;
const LOCK_DURATION_MS = 10 * 60 * 1000;

export function isAccountLocked(user: { lockedUntil: Date | null }): boolean {
  return !!user.lockedUntil && user.lockedUntil.getTime() > Date.now();
}

export async function recordFailedLogin(userId: string, currentAttempts: number) {
  const attempts = currentAttempts + 1;
  await db.user.update({
    where: { id: userId },
    data: {
      failedLoginAttempts: attempts,
      lockedUntil: attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_DURATION_MS) : null,
    },
  });
}

export async function resetFailedLogins(userId: string) {
  await db.user.update({
    where: { id: userId },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });
}

// -----------------------------------------------------------------------
// Mot de passe oublié : token aléatoire (pas le HMAC de session — celui-ci
// à usage unique, envoyé par email, jamais stocké en clair côté serveur).
// -----------------------------------------------------------------------
const RESET_TOKEN_DURATION_MS = 60 * 60 * 1000; // 1h

export async function createPasswordResetToken(userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  await db.user.update({
    where: { id: userId },
    data: { resetTokenHash: tokenHash, resetTokenExpiry: new Date(Date.now() + RESET_TOKEN_DURATION_MS) },
  });
  return rawToken; // envoyé par email, jamais loggé ni stocké tel quel
}

export async function consumePasswordResetToken(rawToken: string) {
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const user = await db.user.findFirst({ where: { resetTokenHash: tokenHash } });
  if (!user || !user.resetTokenExpiry || user.resetTokenExpiry.getTime() < Date.now()) {
    return null;
  }
  return user;
}

export async function clearPasswordResetToken(userId: string) {
  await db.user.update({
    where: { id: userId },
    data: { resetTokenHash: null, resetTokenExpiry: null },
  });
}

// -----------------------------------------------------------------------
// Session admin autonome — indépendante de la base de données.
// Le cookie contient la valeur "admin" signée avec SESSION_SECRET.
// Aucun compte utilisateur requis : on vérifie uniquement le code ADMIN_CODE.
// -----------------------------------------------------------------------
const ADMIN_COOKIE = "spark_admin_session";

// Session admin : jeton daté, refusé par le serveur après 8 h (avant, le même
// jeton restait valable indéfiniment).
const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;

export async function createAdminSession() {
  const token = sign(`admin|${Date.now()}`);
  cookies().set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8, // 8 h
  });
}

export function verifyAdminSession(): boolean {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token) return false;
  const payload = unsign(token);
  if (!payload) return false;
  const [role, issuedAt] = payload.split("|");
  const issued = Number(issuedAt);
  return role === "admin" && Number.isFinite(issued) && Date.now() - issued < ADMIN_SESSION_MS;
}

export async function destroyAdminSession() {
  cookies().delete(ADMIN_COOKIE);
}
