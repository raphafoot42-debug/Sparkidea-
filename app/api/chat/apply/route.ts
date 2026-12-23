import { NextRequest, NextResponse } from "next/server";
import { trialMapView } from "@/lib/trial-map";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { hasDashboardAccess } from "@/lib/trial";
import { schemaForClient, tierLevelFor } from "@/lib/plan-rights";
import { clearStalePending } from "@/lib/action-data";
import { db } from "@/lib/db";
import { NodeSchema, type SchemaResult } from "@/lib/ai/schema-generator";

const BodySchema = z.object({
  ideaId: z.string(),
  node: NodeSchema, 
});

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  // Abonnement terminé (ou essai expiré) : ces fonctions sont en pause, même
  // appelées directement sans passer par le site.
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Ton abonnement est terminé : cette fonction est en pause." }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const { ideaId, node } = parsed.data;

  const idea = await db.idea.findFirst({ where: { id: ideaId, userId: user.id } });
  if (!idea) {
    return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  }
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  const currentSchema = JSON.parse(idea.schemaData) as SchemaResult;
  const updatedSchema: SchemaResult = { ...currentSchema, nodes: [...currentSchema.nodes, node] };

  await db.idea.update({
    where: { id: idea.id },
    data: { schemaData: JSON.stringify(updatedSchema) },
  });
  await db.historyEntry.create({
    data: { ideaId: idea.id, type: "schema_update", summary: `Ajout au schéma : "${node.label}"` },
  });

  // Cascade demandée par Raphaël : si le schéma change, l'horizon des
  // actions n'est plus forcément pertinent (les actions ont été générées sur
  // la base de l'ancien schéma). On supprime les actions PENDING des deux
  // pistes — pas les DONE, on garde l'historique — pour qu'elles se
  // régénèrent au prochain chargement, avec les garde-fous anti-boucle déjà
  // en place (lib/quests.ts : pas plus d'une génération payante par piste
  // toutes les 20 secondes, et repli sur une action de secours en cas
  // d'échec IA).
  await clearStalePending(idea.id);

  return NextResponse.json({ schema: user.subscriptionStatus === "TRIAL" ? trialMapView(schemaForClient(updatedSchema, tierLevelFor(user))) : schemaForClient(updatedSchema, tierLevelFor(user)) });
}
