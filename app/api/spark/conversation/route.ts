import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { hasDashboardAccess } from "@/lib/trial";
import { db } from "@/lib/db";
import { tierLevelFor } from "@/lib/plan-rights";
import {
  folderBelongsTo,
  moveConversation,
  setConversationFlag,
  setShareToken,
  SPARK_WORKSPACE_RIGHTS,
} from "@/lib/spark-workspace";

// Actions du menu « ⋯ » d'une conversation, et suppression en lot.
const BodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rename"), id: z.string(), title: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal("duplicate"), id: z.string() }),
  z.object({ action: z.literal("pin"), id: z.string(), value: z.boolean() }),
  z.object({ action: z.literal("archive"), id: z.string(), value: z.boolean() }),
  z.object({ action: z.literal("move"), id: z.string(), folderId: z.string().nullable() }),
  z.object({ action: z.literal("share"), id: z.string(), value: z.boolean() }),
  z.object({ action: z.literal("delete"), ids: z.array(z.string()).min(1).max(500) }),
  // « Tout supprimer » : le mot SUPPRIMER tapé par le client est revérifié ici.
  z.object({ action: z.literal("deleteAll"), ideaId: z.string(), confirm: z.literal("SUPPRIMER") }),
]);

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Ton abonnement est terminé : cette fonction est en pause." }, { status: 403 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const body = parsed.data;
  const rights = SPARK_WORKSPACE_RIGHTS[tierLevelFor(user)];
  const notReady = NextResponse.json(
    { error: "Cette fonction arrive dans quelques minutes, réessaie plus tard." },
    { status: 503 }
  );

  if (body.action === "deleteAll") {
    const idea = await db.idea.findFirst({ where: { id: body.ideaId, userId: user.id }, select: { id: true } });
    if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
    if (!(await isProjectOpen(idea.id))) {
      return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
    }
    const res = await db.conversation.deleteMany({ where: { ideaId: idea.id } });
    return NextResponse.json({ ok: true, deleted: res.count });
  }

  if (body.action === "delete") {
    const res = await db.conversation.deleteMany({ where: { id: { in: body.ids }, idea: { userId: user.id } } });
    return NextResponse.json({ ok: true, deleted: res.count });
  }

  const conv = await db.conversation.findFirst({
    where: { id: body.id, idea: { userId: user.id } },
    select: { id: true, ideaId: true, title: true },
  });
  if (!conv) return NextResponse.json({ error: "Conversation introuvable." }, { status: 404 });
  if (!(await isProjectOpen(conv.ideaId))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  switch (body.action) {
    case "rename": {
      await db.conversation.update({ where: { id: conv.id }, data: { title: body.title } });
      return NextResponse.json({ ok: true });
    }
    case "duplicate": {
      const messages = await db.chatMessage.findMany({
        where: { conversationId: conv.id },
        orderBy: { createdAt: "asc" },
        take: 400,
        select: { role: true, text: true, createdAt: true },
      });
      const copy = await db.conversation.create({
        data: { ideaId: conv.ideaId, title: `${conv.title} (copie)`.slice(0, 80) },
      });
      if (messages.length > 0) {
        await db.chatMessage.createMany({
          data: messages.map((m) => ({ conversationId: copy.id, role: m.role, text: m.text, createdAt: m.createdAt })),
        });
      }
      return NextResponse.json({ ok: true, conversation: { id: copy.id, title: copy.title, updatedAt: copy.updatedAt.toISOString() } });
    }
    case "pin": {
      if (!rights.pin && body.value) return NextResponse.json({ error: "Épingler est inclus dès le forfait Pro." }, { status: 403 });
      return (await setConversationFlag(conv.id, "pinned", body.value)) ? NextResponse.json({ ok: true }) : notReady;
    }
    case "archive": {
      return (await setConversationFlag(conv.id, "archived", body.value)) ? NextResponse.json({ ok: true }) : notReady;
    }
    case "move": {
      if (body.folderId && !(await folderBelongsTo(conv.ideaId, body.folderId))) {
        return NextResponse.json({ error: "Dossier introuvable." }, { status: 404 });
      }
      return (await moveConversation(conv.id, body.folderId)) ? NextResponse.json({ ok: true }) : notReady;
    }
    case "share": {
      if (!rights.share) return NextResponse.json({ error: "Partager est inclus dès le forfait Pro." }, { status: 403 });
      const token = await setShareToken(conv.id, body.value);
      if (token === false) return notReady;
      return NextResponse.json({ ok: true, token });
    }
  }
  return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
}
