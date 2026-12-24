import { db } from "./db";
import { ABOUT_MAX, WORK_OPTIONS } from "./profile-options";

// ---------------------------------------------------------------------------
// Profil du compte (26/12) : couleur du rond, couleur du prénom, « ce qui te
// décrit le mieux » et « ce que Spark doit savoir sur toi ». Le prénom reste
// dans User.firstName. Table "UserProfile" ajoutée à la main dans Supabase
// (SQL du 26/12) : tant qu'elle n'existe pas, le profil est vide et le site
// fonctionne comme avant. Fichier serveur uniquement.
// ---------------------------------------------------------------------------

export type Profile = {
  avatarColor: string | null;
  nameColor: string | null;
  work: string | null;
  about: string | null;
};

export const EMPTY_PROFILE: Profile = { avatarColor: null, nameColor: null, work: null, about: null };

export async function getProfile(userId: string): Promise<Profile> {
  try {
    const rows = await db.$queryRaw<Profile[]>`
      SELECT "avatarColor", "nameColor", "work", "about" FROM "UserProfile" WHERE "userId" = ${userId} LIMIT 1`;
    return rows[0] ?? EMPTY_PROFILE;
  } catch {
    return EMPTY_PROFILE;
  }
}

/** Enregistre les champs donnés (les autres restent comme ils sont). */
export async function saveProfile(userId: string, changes: Partial<Profile>): Promise<boolean> {
  const next = { ...(await getProfile(userId)), ...changes };
  try {
    await db.$executeRaw`
      INSERT INTO "UserProfile" ("userId", "avatarColor", "nameColor", "work", "about", "updatedAt")
      VALUES (${userId}, ${next.avatarColor}, ${next.nameColor}, ${next.work}, ${next.about}, NOW())
      ON CONFLICT ("userId") DO UPDATE SET
        "avatarColor" = EXCLUDED."avatarColor",
        "nameColor" = EXCLUDED."nameColor",
        "work" = EXCLUDED."work",
        "about" = EXCLUDED."about",
        "updatedAt" = NOW()`;
    return true;
  } catch (err) {
    console.error("[profile] Table absente ou base indisponible :", err);
    return false;
  }
}

/**
 * Ajouté aux consignes de Spark : ce que le client a écrit dans Paramètres.
 * Relu à chaque message (environ 150 tokens pour 500 caractères), comme
 * annoncé dans Paramètres.
 */
export function profileBriefForChat(profile: Profile): string {
  const work = WORK_OPTIONS.find((w) => w.id === profile.work)?.brief ?? "";
  const about = (profile.about ?? "").trim().slice(0, ABOUT_MAX);
  if (!work && !about) return "";
  return (
    "\n\nCE QUE L'UTILISATEUR T'A DIT SUR LUI (dans ses Paramètres) :" +
    (work ? `\n- Sa situation : il ${work}.` : "") +
    (about ? `\n- À savoir : ${about}` : "") +
    "\nTiens-en compte dans tes conseils (niveau d'explication, budget, contraintes, préférences), sans le lui répéter."
  );
}
