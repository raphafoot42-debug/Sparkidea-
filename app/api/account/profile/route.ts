import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { saveProfile, type Profile } from "@/lib/profile";
import { ABOUT_MAX, FIRST_NAME_MAX, isAvatarColor, isNameColor, isWork } from "@/lib/profile-options";
import { rateLimit, tooMany } from "@/lib/rate-limit";

// Paramètres → Général → Profil (26/12) : prénom, couleurs, situation et
// « ce que Spark doit savoir sur toi ». Le prénom est enregistré sur le
// compte (User.firstName, déjà utilisé par Spark) ; le reste dans
// "UserProfile" (lib/profile.ts). Aucun appel IA ici.

const BodySchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "Écris ton prénom.")
    .max(FIRST_NAME_MAX, "Ton prénom est trop long.")
    .regex(/^[\p{L}\p{M}' .-]+$/u, "Ton prénom ne peut contenir que des lettres.")
    .optional(),
  avatarColor: z.string().refine(isAvatarColor).optional(),
  nameColor: z.string().refine(isNameColor).optional(),
  work: z.string().refine(isWork).optional(),
  about: z.string().max(ABOUT_MAX, `${ABOUT_MAX} caractères au maximum.`).optional(),
});

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const limit = await rateLimit(`profile:${user.id}`, 30, 600);
  if (!limit.ok) return tooMany("Trop d'essais. Réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Requête invalide." }, { status: 400 });
  }
  const { firstName, ...rest } = parsed.data;

  if (firstName !== undefined) {
    await db.user.update({ where: { id: user.id }, data: { firstName } });
  }

  const changes: Partial<Profile> = {};
  if (rest.avatarColor !== undefined) changes.avatarColor = rest.avatarColor;
  if (rest.nameColor !== undefined) changes.nameColor = rest.nameColor;
  if (rest.work !== undefined) changes.work = rest.work;
  if (rest.about !== undefined) changes.about = rest.about.trim();
  if (Object.keys(changes).length > 0) {
    const ok = await saveProfile(user.id, changes);
    if (!ok) return NextResponse.json({ error: "Cette fonction arrive bientôt." }, { status: 503 });
  }

  return NextResponse.json({ ok: true });
}
