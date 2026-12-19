import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  createSession,
  isAccountLocked,
  isKnownDevice,
  MAX_FAILED_ATTEMPTS,
  recordFailedLogin,
  resetFailedLogins,
  verifyPassword,
} from "@/lib/auth";
import { alertFailedLogins, alertNewDevice } from "@/lib/login-alerts";
import { isStrongPassword } from "@/lib/password-policy";

const BodySchema = z.object({
  email: z.string().trim().toLowerCase().email("Email invalide."),
  password: z.string().min(1, "Mot de passe requis."),
});

export async function POST(req: NextRequest) {
  // Limite côté serveur, par connexion internet (lib/rate-limit.ts).
  const limit = await rateLimit(`login:${clientIp(req)}`, 20, 900);
  if (!limit.ok) return tooMany("Trop de tentatives de connexion. Réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const json = await req.json().catch(() => null); 
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Requête invalide." },
      { status: 400 }
    );
  }

  const { email, password } = parsed.data;

  const user = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  // Message volontairement générique (pas "email inconnu" vs "mot de passe faux")
  // pour ne pas révéler à un attaquant si un email existe dans la base.
  const invalidMsg = "Email ou mot de passe incorrect.";

  if (!user) {
    return NextResponse.json({ error: invalidMsg }, { status: 401 });
  }

  // Anti bruteforce : compte verrouillé après 5 échecs, 15 min. On renvoie
  // volontairement le même message "incorrect" plutôt que "compte
  // verrouillé" — sinon un attaquant apprend qu'il a trouvé le bon email
  // juste en enchaînant les essais jusqu'au verrou.
  if (isAccountLocked(user)) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessaie dans 10 minutes ou réinitialise ton mot de passe." },
      { status: 401 }
    );
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    // Un ancien blocage terminé ne compte plus : on repart de zéro (avant, un
    // seul essai raté après le blocage suffisait à rebloquer).
    const previous = user.lockedUntil ? 0 : user.failedLoginAttempts;
    await recordFailedLogin(user.id, previous);
    // Le compte vient d'être bloqué : e-mail d'alerte au titulaire.
    if (previous + 1 === MAX_FAILED_ATTEMPTS) await alertFailedLogins(user);
    return NextResponse.json({ error: invalidMsg }, { status: 401 });
  }

  const newDevice = !isKnownDevice(user.id);
  await resetFailedLogins(user.id);
  await createSession(user.id);
  // Première connexion depuis ce navigateur : « Est-ce toi ? » par e-mail.
  if (newDevice) await alertNewDevice(user);
  await db.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  // Plusieurs projets : on arrive sur Historique pour choisir (et taper le
  // code d'un projet protégé), jamais directement dans un projet.
  const projectCount = await db.idea.count({ where: { userId: user.id } });
  const home = projectCount > 1 ? "/dashboard/ideas" : "/dashboard";

  // Ancien mot de passe qui ne respecte pas les nouvelles règles (12
  // caractères, majuscule, chiffre, caractère spécial) : on lui demande d'en
  // choisir un plus solide, depuis Paramètres.
  const weakPassword = !isStrongPassword(password);

  return NextResponse.json({ ok: true, isAdmin: user.isAdmin, home, weakPassword });
}
