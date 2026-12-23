import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { generateBusinessPlan } from "@/lib/ai/deep-plan";
import { tierLevelFor } from "@/lib/plan-rights";
import { analysisLevelFor } from "@/lib/analysis-store";
import { bpForClient, bpInputHash, bpNextAt } from "@/lib/business-plan";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { previewOfDeepPlan, type DeepPlan, type DeepPlanPreview } from "@/lib/deep-plan-types";
import type { MarketScan } from "@/lib/market-types";
import { rateLimit } from "@/lib/rate-limit";

// Business plan (ex-Plan approfondi), règles du 23/12 : voir
// lib/business-plan.ts. Payé par Spark (pas compté dans les tokens du
// client) : c'est pour ça qu'il ne se refait que si la carte ou les chiffres
// ont changé, et au plus une fois tous les 30 / 14 / 7 jours selon le forfait.
// L'essai gratuit reçoit seulement la liste des postes (aperçu verrouillé).
export const maxDuration = 300;

const BodySchema = z.object({ ideaId: z.string().min(1) });

async function releaseLock(ideaId: string) {
  const key = `deep-plan:${ideaId}`;
  await db.$executeRaw`DELETE FROM "RateLimit" WHERE "key" = ${key}`.catch(() => undefined);
}

// Relit le projet juste avant d'écrire : la génération dure 1 à 2 minutes et
// la veille a pu enregistrer des données entre-temps.
async function saveInSchema(ideaId: string, patch: { deep?: DeepPlan; deepPreview?: DeepPlanPreview }) {
  const fresh = await db.idea.findUnique({ where: { id: ideaId }, select: { schemaData: true } });
  let current: Record<string, unknown> = {};
  try {
    current = fresh ? JSON.parse(fresh.schemaData) : {};
  } catch {
    current = {};
  }
  await db.idea.update({ where: { id: ideaId }, data: { schemaData: JSON.stringify({ ...current, ...patch }) } });
}

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Un forfait actif est nécessaire." }, { status: 403 });
  }

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  let schema: SchemaResult & { deep?: DeepPlan; deepPreview?: DeepPlanPreview; market?: MarketScan };
  try {
    schema = JSON.parse(idea.schemaData);
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }

  const trial = user.subscriptionStatus === "TRIAL";
  const tierLevel = tierLevelFor(user);
  const bpLevel = trial ? 0 : analysisLevelFor(user);
  const checkins = await db.checkIn.findMany({
    where: { ideaId: idea.id },
    orderBy: { createdAt: "asc" },
    select: { clients: true, revenue: true },
  });
  const hash = bpInputHash(schema, idea.rawInput, checkins);

  // Essai gratuit : une seule préparation, seuls les intitulés sont gardés.
  if (trial) {
    if (schema.deepPreview) return NextResponse.json({ preview: schema.deepPreview });
    if (schema.deep) return NextResponse.json({ preview: previewOfDeepPlan(schema.deep) });
  } else {
    const { at, changed } = bpNextAt(schema.deep, bpLevel, hash);
    if (schema.deep && (!changed || at)) {
      return NextResponse.json({
        deep: bpForClient(schema.deep, bpLevel),
        unchanged: !changed,
        nextAt: at ? at.toISOString() : null,
      });
    }
  }

  // Un seul calcul à la fois par projet (double clic, deux onglets).
  const lock = await rateLimit(`deep-plan:${idea.id}`, 1, 300);
  if (!lock.ok) return NextResponse.json({ error: "Préparation déjà en cours, patiente une minute.", busy: true }, { status: 429 });

  let deep: DeepPlan;
  try {
    deep = await generateBusinessPlan({
      schema,
      rawInput: idea.rawInput,
      market: schema.market,
      bpLevel,
      tierLevel,
      language: user.language,
      inputHash: hash,
    });
  } catch (err) {
    console.error("[api/plan/deep] Échec :", err);
    await releaseLock(idea.id);
    return NextResponse.json({ error: "La préparation a échoué, réessaie dans un instant." }, { status: 500 });
  }

  if (trial) {
    const preview = previewOfDeepPlan(deep);
    await saveInSchema(idea.id, { deepPreview: preview });
    return NextResponse.json({ preview });
  }
  await saveInSchema(idea.id, { deep });
  return NextResponse.json({ deep: bpForClient(deep, bpLevel), nextAt: null });
}
