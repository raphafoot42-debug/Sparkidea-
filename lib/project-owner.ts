import { db } from "./db";

// Petit nom du propriétaire d'un projet (colonne "ownerName" de Idea,
// ajoutée à la main dans Supabase). Sans la colonne : rien d'affiché.

export async function getOwnerNames(ideaIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ideaIds.length === 0) return out;
  try {
    const rows = await db.$queryRaw<{ id: string; ownerName: string | null }[]>`
      SELECT "id", "ownerName" FROM "Idea" WHERE "id" = ANY(${ideaIds})`;
    for (const r of rows) if (r.ownerName) out.set(r.id, r.ownerName);
  } catch {
    // colonne pas encore créée
  }
  return out;
}

export async function setOwnerName(ideaId: string, name: string): Promise<boolean> {
  try {
    await db.$executeRaw`UPDATE "Idea" SET "ownerName" = ${name || null} WHERE "id" = ${ideaId}`;
    return true;
  } catch {
    return false;
  }
}
