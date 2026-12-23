import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { clearLimit, clientIp, isLimited, rateLimit, restartLimitWindow, tooMany } from "@/lib/rate-limit";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, hashPassword, isAccountLocked, isKnownDevice, resetFailedLogins, verifyPassword } from "@/lib/auth";
import { alertFailedLogins, alertNewDevice } from "@/lib/login-alerts";
import { isStrongPassword } from "@/lib/password-policy";

const BodySchema = z.object({
  email: z.string().trim().toLowerCase().email("Email invalide."),
  password: z.string().min(1, "Mot de passe requis."),
});

// Blocage des mauvais mots de passe (19/12, revu après la relecture sécurité) :
//  - 3 erreurs depuis la même connexion internet → CETTE connexion est
//    bloquée 10 minutes pour ce compte. Le vrai client, chez lui, n'est pas
//    bloqué par quelqu'un d'autre qui tape son e-mail.
//  - 20 erreurs en 1 h, toutes connexions confondues (attaque répartie) →
//    le compte entier est bloqué 10 minutes.
//  - Le compteur suit l'e-mail tapé, qu'il ait un compte ou non : les
//    réponses sont identiques et ne révèlent jamais si un e-mail est inscrit.
const IP_FAILS = 3;
const IP_WINDOW = 10 * 60;
const ACCOUNT_FAILS = 20;
const ACCOUNT_WINDOW = 60 * 60;
const LOCK_SECONDS = 10 * 60;

const INVALID = "Email ou mot de passe incorrect.";
const BLOCKED = "Trop de tentatives. Réessaie dans 10 minutes ou réinitialise ton mot de passe.";

// Quand l'e-mail n'existe pas, on vérifie quand même un vrai hash bcrypt :
// la réponse prend le même temps, et on ne devine pas qu'un e-mail est inscrit.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHash) dummyHash = hashPassword(crypto.randomBytes(16).toString("hex"));
  return dummyHash;
}

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  // Limite large par connexion internet, tous comptes confondus.
  const limit = await rateLimit(`login:${ip}`, 20, 900);
  if (!limit.ok) return tooMany("Trop de tentatives de connexion. Réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Requête invalide." }, { status: 400 });
  }
  const { email, password } = parsed.data;
  const emailKey = crypto.createHash("sha256").update(email).digest("hex").slice(0, 32);
  const ipKey = `login-fail:${emailKey}:${ip}`;
  const accountKey = `login-fail:${emailKey}`;

  if ((await isLimited(ipKey, IP_FAILS, IP_WINDOW)) || (await isLimited(accountKey, ACCOUNT_FAILS, LOCK_SECONDS))) {
    return NextResponse.json({ error: BLOCKED }, { status: 401 });
  }

  const user = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  // Ancien blocage posé par la version précédente (encore en cours).
  if (user && isAccountLocked(user)) {
    return NextResponse.json({ error: BLOCKED }, { status: 401 });
  }

  const valid = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash())).catch(() => false);
  if (!user || !valid) {
    const perIp = await rateLimit(ipKey, IP_FAILS - 1, IP_WINDOW);
    const perAccount = await rateLimit(accountKey, ACCOUNT_FAILS - 1, ACCOUNT_WINDOW);
    // Le blocage dure 10 minutes à partir de la dernière erreur.
    if (!perIp.ok) await restartLimitWindow(ipKey);
    if (!perAccount.ok) await restartLimitWindow(accountKey);
    // Alerte au titulaire quand une connexion vient d'être bloquée
    // (au plus une par heure, voir lib/login-alerts.ts).
    if (user && (!perIp.ok || !perAccount.ok)) await alertFailedLogins(user);
    return NextResponse.json({ error: !perIp.ok || !perAccount.ok ? BLOCKED : INVALID }, { status: 401 });
  }

  const newDevice = !isKnownDevice(user.id);
  await clearLimit(ipKey);
  await clearLimit(accountKey);
  await resetFailedLogins(user.id);
  await createSession(user.id);
  // Première connexion depuis ce navigateur : « Est-ce toi ? » par e-mail.
  if (newDevice) await alertNewDevice(user);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  // Tout le monde arrive sur l'Accueil (23/12) : il choisit son projet (et
  // tape le code d'un projet protégé). Sans projet : les questions de départ.
  const projectCount = await db.idea.count({ where: { userId: user.id } });
  const home = projectCount > 0 ? "/dashboard/ideas" : "/dashboard";

  // Ancien mot de passe qui ne respecte pas les nouvelles règles : on lui
  // demande d'en choisir un plus solide, depuis Paramètres.
  const weakPassword = !isStrongPassword(password);

  return NextResponse.json({ ok: true, isAdmin: user.isAdmin, home, weakPassword });
}
