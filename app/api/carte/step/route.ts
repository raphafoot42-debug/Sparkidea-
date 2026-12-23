import { NextRequest, NextResponse } from "next/server";
import { trialMapView } from "@/lib/trial-map";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { hasDashboardAccess } from "@/lib/trial";
import { rateLimit } from "@/lib/rate-limit";
import { touchActivity } from "@/lib/action-data";
import { progressBrief } from "@/lib/analysis-store";
import { schemaForClient, tierLevelFor } from "@/lib/plan-rights";
import { generateNextStep } from "@/lib/ai/map-ai";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Carte du projet : « J'ai fini cette étape » (ou annuler).
// Une étape finie quitte la carte. S'il reste moins de 3 étapes à faire,
// Spark en prépare UNE nouvelle (payée par Spark, pas dans les tokens du
// client ; au plus 3 par jour et par projet). Les actions ne sont pas
// effacées : elles continuent, rattachées aux étapes encore ouvertes.
export const maxDuration = 120;

const BodySchema = z.object({
  ideaId: z.string().min(1).max(64),
  nodeId: z.string().min(1).max(40),
  action: z.enum(["done", "undo"]),
});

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
  const { ideaId, nodeId, action } = parsed.data;

  const idea = await db.idea.findFirst({ where: { id: ideaId, userId: user.id } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  const limit = await rateLimit(`carte-step:${idea.id}`, 40, 24 * 3600);
  if (!limit.ok) return NextResponse.json({ error: "Trop de changements aujourd'hui, réessaie demain." }, { status: 429 });

  let schema = JSON.parse(idea.schemaData) as SchemaResult;
  const node = schema.nodes.find((n) => n.id === nodeId && n.type === "todo");
  if (!node) return NextResponse.json({ error: "Étape introuvable." }, { status: 404 });

  schema = {
    ...schema,
    nodes: schema.nodes.map((n) =>
      n.id === nodeId ? { ...n, done: action === "done", doneAt: action === "done" ? new Date().toISOString() : undefined } : n
    ),
  };

  let added = false;
  const open = schema.nodes.filter((n) => n.type === "todo" && !n.done).length;
  // Le projet continue : une nouvelle étape quand il en reste moins de 3.
  // Seuls les forfaits payants (pas l'essai) et au plus 3 fois par jour.
  if (action === "done" && open < 3 && user.subscriptionStatus !== "TRIAL" && schema.nodes.length < 40) {
    const daily = await rateLimit(`carte-next:${idea.id}`, 3, 24 * 3600);
    if (daily.ok) {
      try {
        const { node: next } = await generateNextStep({
          schema,
          rawInput: idea.rawInput ?? "",
          progress: await progressBrief(idea.id),
          language: user.language,
        });
        if (next && !schema.nodes.some((n) => n.id === next.id)) {
          schema = { ...schema, nodes: [...schema.nodes, next] };
          added = true;
        }
      } catch (err) {
        console.error("[carte/step] Étape suivante non préparée :", err);
      }
    }
  }

  await db.idea.update({ where: { id: idea.id }, data: { schemaData: JSON.stringify(schema) } });
  await db.historyEntry.create({
    data: {
      ideaId: idea.id,
      type: "schema_update",
      summary: action === "done" ? `Étape terminée : "${node.label}"` : `Étape remise à faire : "${node.label}"`,
    },
  });
  await touchActivity(idea.id);

  return NextResponse.json({ schema: user.subscriptionStatus === "TRIAL" ? trialMapView(schemaForClient(schema, tierLevelFor(user))) : schemaForClient(schema, tierLevelFor(user)), added });
}
