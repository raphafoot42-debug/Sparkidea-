import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import type { TierLevel } from "@/lib/plan-rights";

// Spark en pleine page (façon Claude) : dossiers, épinglage, archives,
// partage d'une conversation, nettoyage des vieilles conversations.
//
// Ces données vivent dans des colonnes et tables ajoutées À LA MAIN dans
// Supabase (voir SQL-a-coller-dans-Supabase.txt), pas dans prisma/schema.prisma :
// tant que le SQL n'est pas lancé, tout ici répond « pas prêt » au lieu de
// faire planter Spark (les conversations et le chat marchent comme avant).

// --- Ce que chaque forfait permet dans Spark (décidé le 17/12 avec Raphaël) ---
// L'essentiel (renommer, dupliquer, archiver, supprimer, rechercher, dossiers)
// est pour tout le monde. Le Starter est pro mais simple ; chaque forfait
// au-dessus ajoute des outils, affichés avec un cadenas en dessous.
export type SparkWorkspaceRights = {
  maxFolders: number; // nombre de dossiers
  keepConversations: number | null; // au-delà, les vieilles conversations inutilisées partent (null = jamais)
  pin: boolean;
  share: boolean;
  exportConv: boolean;
  summarize: boolean;
  readLink: boolean;
};

export const SPARK_WORKSPACE_RIGHTS: Record<TierLevel, SparkWorkspaceRights> = {
  0: { maxFolders: 3, keepConversations: 20, pin: false, share: false, exportConv: false, summarize: false, readLink: false },
  1: { maxFolders: 10, keepConversations: 40, pin: true, share: true, exportConv: true, summarize: true, readLink: true },
  2: { maxFolders: 50, keepConversations: 100, pin: true, share: true, exportConv: true, summarize: true, readLink: true },
  3: { maxFolders: 50, keepConversations: null, pin: true, share: true, exportConv: true, summarize: true, readLink: true },
};

// Une conversation qui n'a pas été ouverte depuis 4 mois, épinglée ou rangée
// dans un dossier jamais comprise, peut partir quand il y en a trop.
const STALE_AFTER_MS = 120 * 24 * 60 * 60 * 1000;

export type WorkspaceConversation = {
  id: string;
  title: string;
  updatedAt: string;
  pinned: boolean;
  archived: boolean;
  folderId: string | null;
  shared: boolean;
};
export type WorkspaceFolder = { id: string; name: string };

type ConvRow = {
  id: string;
  title: string;
  updatedAt: Date;
  pinned: boolean;
  archived: boolean;
  folderId: string | null;
  shareToken: string | null;
  lastOpenedAt: Date | null;
};

function toConv(r: ConvRow): WorkspaceConversation {
  return {
    id: r.id,
    title: r.title,
    updatedAt: new Date(r.updatedAt).toISOString(),
    pinned: !!r.pinned,
    archived: !!r.archived,
    folderId: r.folderId ?? null,
    shared: !!r.shareToken,
  };
}

// Liste complète d'un projet, avec nettoyage silencieux des vieilles
// conversations. ready=false : le SQL n'est pas encore lancé.
export async function loadWorkspace(
  ideaId: string,
  rights: SparkWorkspaceRights
): Promise<{ ready: boolean; conversations: WorkspaceConversation[]; folders: WorkspaceFolder[] }> {
  try {
    let rows = await db.$queryRaw<ConvRow[]>`
      SELECT "id", "title", "updatedAt", "pinned", "archived", "folderId", "shareToken", "lastOpenedAt"
      FROM "Conversation" WHERE "ideaId" = ${ideaId}
      ORDER BY "updatedAt" DESC`;

    if (rights.keepConversations !== null) {
      const now = Date.now();
      const lastUse = (r: ConvRow) =>
        Math.max(new Date(r.updatedAt).getTime(), r.lastOpenedAt ? new Date(r.lastOpenedAt).getTime() : 0);
      const loose = rows.filter((r) => !r.pinned && !r.folderId).sort((a, b) => lastUse(b) - lastUse(a));
      const toDelete = loose
        .slice(rights.keepConversations)
        .filter((r) => now - lastUse(r) > STALE_AFTER_MS)
        .map((r) => r.id);
      if (toDelete.length > 0) {
        await db.conversation.deleteMany({ where: { id: { in: toDelete }, ideaId } });
        const gone = new Set(toDelete);
        rows = rows.filter((r) => !gone.has(r.id));
      }
    }

    const folders = await db.$queryRaw<WorkspaceFolder[]>`
      SELECT "id", "name" FROM "SparkFolder" WHERE "ideaId" = ${ideaId} ORDER BY "createdAt" ASC`;
    return { ready: true, conversations: rows.map(toConv), folders };
  } catch (err) {
    // Colonnes ou table absentes (SQL pas encore lancé) : liste simple.
    console.warn("[spark-workspace] extensions indisponibles :", (err as Error)?.message);
    const simple = await db.conversation.findMany({
      where: { ideaId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, updatedAt: true },
    });
    return {
      ready: false,
      conversations: simple.map((c) => ({
        id: c.id,
        title: c.title,
        updatedAt: c.updatedAt.toISOString(),
        pinned: false,
        archived: false,
        folderId: null,
        shared: false,
      })),
      folders: [],
    };
  }
}

// Ouverture d'une conversation : sert au nettoyage (une conversation qu'on
// relit n'est jamais considérée comme abandonnée).
export async function touchConversation(conversationId: string): Promise<void> {
  try {
    await db.$executeRaw`UPDATE "Conversation" SET "lastOpenedAt" = NOW() WHERE "id" = ${conversationId}`;
  } catch {
    /* SQL pas encore lancé : sans effet */
  }
}

export async function setConversationFlag(
  conversationId: string,
  field: "pinned" | "archived",
  value: boolean
): Promise<boolean> {
  try {
    if (field === "pinned") {
      await db.$executeRaw`UPDATE "Conversation" SET "pinned" = ${value} WHERE "id" = ${conversationId}`;
    } else {
      await db.$executeRaw`UPDATE "Conversation" SET "archived" = ${value} WHERE "id" = ${conversationId}`;
    }
    return true;
  } catch {
    return false;
  }
}

export async function moveConversation(conversationId: string, folderId: string | null): Promise<boolean> {
  try {
    await db.$executeRaw`UPDATE "Conversation" SET "folderId" = ${folderId} WHERE "id" = ${conversationId}`;
    return true;
  } catch {
    return false;
  }
}

export async function setShareToken(conversationId: string, on: boolean): Promise<string | null | false> {
  try {
    if (!on) {
      await db.$executeRaw`UPDATE "Conversation" SET "shareToken" = NULL WHERE "id" = ${conversationId}`;
      return null;
    }
    const existing = await db.$queryRaw<{ shareToken: string | null }[]>`
      SELECT "shareToken" FROM "Conversation" WHERE "id" = ${conversationId}`;
    if (existing[0]?.shareToken) return existing[0].shareToken;
    const token = randomUUID().replace(/-/g, "").slice(0, 16);
    await db.$executeRaw`UPDATE "Conversation" SET "shareToken" = ${token} WHERE "id" = ${conversationId}`;
    return token;
  } catch {
    return false;
  }
}

export async function findSharedConversation(
  token: string
): Promise<{ title: string; projectTitle: string; messages: { role: string; text: string }[] } | null> {
  if (!/^[a-f0-9]{16}$/.test(token)) return null;
  try {
    const rows = await db.$queryRaw<{ id: string; title: string; ideaTitle: string }[]>`
      SELECT c."id", c."title", i."title" AS "ideaTitle"
      FROM "Conversation" c JOIN "Idea" i ON i."id" = c."ideaId"
      WHERE c."shareToken" = ${token} LIMIT 1`;
    const row = rows[0];
    if (!row) return null;
    const messages = await db.chatMessage.findMany({
      where: { conversationId: row.id },
      orderBy: { createdAt: "asc" },
      take: 200,
      select: { role: true, text: true },
    });
    return { title: row.title, projectTitle: row.ideaTitle, messages };
  } catch {
    return null;
  }
}

export async function createFolder(ideaId: string, name: string, max: number): Promise<WorkspaceFolder | "limit" | null> {
  try {
    const count = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "SparkFolder" WHERE "ideaId" = ${ideaId}`;
    if (Number(count[0]?.n ?? 0) >= max) return "limit";
    const id = randomUUID();
    await db.$executeRaw`INSERT INTO "SparkFolder" ("id", "ideaId", "name") VALUES (${id}, ${ideaId}, ${name})`;
    return { id, name };
  } catch {
    return null;
  }
}

export async function renameFolder(ideaId: string, folderId: string, name: string): Promise<boolean> {
  try {
    const n = await db.$executeRaw`UPDATE "SparkFolder" SET "name" = ${name} WHERE "id" = ${folderId} AND "ideaId" = ${ideaId}`;
    return n > 0;
  } catch {
    return false;
  }
}

// Supprimer un dossier ne supprime pas ses conversations : elles reviennent
// dans la liste normale.
export async function deleteFolder(ideaId: string, folderId: string): Promise<boolean> {
  try {
    await db.$executeRaw`UPDATE "Conversation" SET "folderId" = NULL WHERE "folderId" = ${folderId} AND "ideaId" = ${ideaId}`;
    const n = await db.$executeRaw`DELETE FROM "SparkFolder" WHERE "id" = ${folderId} AND "ideaId" = ${ideaId}`;
    return n > 0;
  } catch {
    return false;
  }
}

export async function folderBelongsTo(ideaId: string, folderId: string): Promise<boolean> {
  try {
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "SparkFolder" WHERE "id" = ${folderId} AND "ideaId" = ${ideaId} LIMIT 1`;
    return rows.length > 0;
  } catch {
    return false;
  }
}

export async function saveRating(userId: string, conversationId: string | null, useful: boolean, excerpt: string): Promise<boolean> {
  try {
    await db.$executeRaw`
      INSERT INTO "SparkRating" ("id", "userId", "conversationId", "useful", "excerpt")
      VALUES (${randomUUID()}, ${userId}, ${conversationId}, ${useful}, ${excerpt.slice(0, 300)})`;
    return true;
  } catch {
    return false;
  }
}
