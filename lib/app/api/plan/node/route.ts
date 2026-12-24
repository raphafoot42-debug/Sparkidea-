import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { clearStalePending } from "@/lib/action-data";
import { db } from "@/lib/db";
import { hasDashboardAccess, TRIAL_TOKEN_LIMIT, trialLockedText } from "@/lib/trial";
import { tokenLimitFor } from "@/lib/entitlements";
import { reserveAiTokens } from "@/lib/usage";
import { countTokens } from "@/lib/ai-usage";
import { generateNodeAlternatives } from "@/lib/ai/node-alternatives";
import { AI_RIGHTS, schemaForClient, tierLevelFor } from "@/lib/plan-rights";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { cleanLinkIds } from "@/lib/official-links";

// « Changer ce point » dans le tableau de bord :
// - action "alternatives" : l'IA propose 3 versions de la fiche (compte comme
//   un message IA, même compteur que le chat) ;
// - action "replace" : la version choisie remplace l'ancienne fiche. Comme
//   quand on ajoute un point au plan, les actions en attente sont recalculées.
export const maxDuration = 120;

const Option = z.object({
  label: z.string().min(2).max(120),
  comment: z.string().min(2).max(700),
  detail: z.string().min(2).max(2500),
  links: z.array(z.string().max(40)).max(3).optional(),
});

const BodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("alternatives"), ideaId: z.string().min(1), nodeId: z.string().min(1).max(40) }),
  z.object({ action: z.literal("replace"), ideaId: z.string().min(1), nodeId: z.string().min(1).max(40), option: Option }),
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
  if (user.subscriptionStatus === "TRIAL") {
    return NextResponse.json({ error: trialLockedText(user.language), trialLocked: true, upgrade: true }, { status: 403 });
  }

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const body = parsed.data;

  const idea = await db.idea.findFirst({ where: { id: body.ideaId, userId: user.id } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  const schema = JSON.parse(idea.schemaData) as SchemaResult;
  const node = schema.nodes.find((n) => n.id === body.nodeId);
  if (!node) return NextResponse.json({ error: "Point introuvable." }, { status: 404 });
  const level = tierLevelFor(user);

  if (body.action === "alternatives") {
    const isTrial = user.subscriptionStatus === "TRIAL";
    const reservation = await reserveAiTokens({
      userId: user.id,
      isTrial,
      source: "schema",
      monthlyLimit: tokenLimitFor(user),
      trialLimit: TRIAL_TOKEN_LIMIT,
      ideaId: idea.id,
    });
    if (!reservation.ok) {
      return NextResponse.json({ error: "Tu as utilisé tous tes tokens avec Spark pour ce mois-ci.", limitReached: true }, { status: 429 });
    }
    try {
      const { result: options, tokens } = await countTokens(() =>
        generateNodeAlternatives({ schema, nodeId: node.id, rawInput: idea.rawInput, model: AI_RIGHTS[level].model })
      );
      if (options.length === 0) throw new Error("Aucune option exploitable.");
      await reservation.commit(tokens);
      return NextResponse.json({ options });
    } catch (err) {
      await reservation.release();
      console.error("[api/plan/node] Alternatives impossibles :", err);
      return NextResponse.json({ error: "Spark n'a pas pu proposer d'options, réessaie." }, { status: 500 });
    }
  }

  // action "replace" : on garde l'identité de la fiche (id, type, rattachement)
  // et on remplace son contenu. Les photos et l'exemple de l'ancienne version
  // ne correspondent plus : on les retire.
  const { example: _example, images: _images, imageCredits: _credits, imageUrl: _imageUrl, links: _links, ...kept } = node;
  const links = cleanLinkIds(body.option.links);
  const updatedNode = {
    ...kept,
    label: body.option.label,
    comment: body.option.comment,
    detail: body.option.detail,
    ...(links ? { links } : {}),
  };
  const updated: SchemaResult = { ...schema, nodes: schema.nodes.map((n) => (n.id === node.id ? updatedNode : n)) };

  await db.idea.update({ where: { id: idea.id }, data: { schemaData: JSON.stringify(updated) } });
  await db.historyEntry.create({
    data: { ideaId: idea.id, type: "schema_update", summary: `Point modifié : « ${node.label} » → « ${body.option.label} »` },
  });
  await clearStalePending(idea.id);

  return NextResponse.json({ schema: schemaForClient(updated, level) });
}
