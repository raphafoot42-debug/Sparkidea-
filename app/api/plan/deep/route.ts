import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { generateDeepPlan } from "@/lib/ai/deep-plan";
import { DEEP_RIGHTS, nextDeepPlanAt, tierLevelFor } from "@/lib/plan-rights";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { previewOfDeepPlan, type DeepPlan } from "@/lib/deep-plan-types";
import type { MarketScan } from "@/lib/market-types";
import { rateLimit } from "@/lib/rate-limit";

// Range le plan approfondi en RELISANT le projet juste avant d'écrire : la
// génération peut durer 1 à 2 minutes, et pendant ce temps la veille
// (concurrents, actus) a pu enregistrer des données qu'on ne doit pas effacer.
// Libère le verrou si la préparation a échoué : le client peut réessayer
// tout de suite.
async function releaseDeepLock(ideaId: string) {
  const key = `deep-plan:${ideaId}`;
  await db.$executeRaw`DELETE FROM "RateLimit" WHERE "key" = ${key}`.catch(() => undefined);
}

async function saveDeep(ideaId: string, deep: DeepPlan) {
  const fresh = await db.idea.findUnique({ where: { id: ideaId }, select: { schemaData: true } });
  let current: Record<string, unknown> = {};
  try {
    current = fresh ? JSON.parse(fresh.schemaData) : {};
  } catch {
    current = {};
  }
  await db.idea.update({ where: { id: ideaId }, data: { schemaData: JSON.stringify({ ...current, deep }) } });
}

// Génère le « Plan approfondi » d'un projet selon le forfait (voir
// lib/ai/deep-plan.ts et DEEP_RIGHTS) et le range dans le schéma du projet.
// Le modèle le plus puissant peut prendre une à deux minutes.
export const maxDuration = 300;

const BodySchema = z.object({ ideaId: z.string().min(1) });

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

  const level = tierLevelFor(user);
  const rights = DEEP_RIGHTS[level];
  if (!rights.available && !rights.preview) {
    return NextResponse.json({ error: "Le plan approfondi est inclus à partir du forfait Pro.", upgrade: true }, { status: 403 });
  }

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  let schema: SchemaResult & { deep?: DeepPlan; market?: MarketScan };
  try {
    schema = JSON.parse(idea.schemaData);
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }

  // Starter et essai : aperçu verrouillé. Le chiffrage est préparé UNE fois
  // (niveau Pro), rangé en entier pour être débloqué tout de suite s'il passe
  // à Pro, mais seule la liste des postes part au navigateur.
  if (!rights.available) {
    if (schema.deep) return NextResponse.json({ preview: previewOfDeepPlan(schema.deep) });
    // Un seul calcul à la fois par projet (double clic, deux onglets).
    const lock = await rateLimit(`deep-plan:${idea.id}`, 1, 180);
    if (!lock.ok) return NextResponse.json({ error: "Préparation déjà en cours, patiente une minute." }, { status: 429 });
    let prepared: DeepPlan;
    try {
      prepared = await generateDeepPlan({ schema, rawInput: idea.rawInput, market: schema.market, level: 1, model: DEEP_RIGHTS[1].model });
    } catch (err) {
      console.error("[api/plan/deep] Échec de l'aperçu :", err);
      await releaseDeepLock(idea.id);
      return NextResponse.json({ error: "La préparation a échoué, réessaie dans un instant." }, { status: 500 });
    }
    await saveDeep(idea.id, prepared);
    return NextResponse.json({ preview: previewOfDeepPlan(prepared) });
  }

  const next = nextDeepPlanAt(schema.deep, level);
  if (next) {
    return NextResponse.json(
      { error: `Nouvelle version possible le ${next.toLocaleDateString("fr-FR")}.`, nextAt: next.toISOString() },
      { status: 429 }
    );
  }

  const lock = await rateLimit(`deep-plan:${idea.id}`, 1, 180);
  if (!lock.ok) return NextResponse.json({ error: "Préparation déjà en cours, patiente une minute." }, { status: 429 });

  let deep: DeepPlan;
  try {
    deep = await generateDeepPlan({ schema, rawInput: idea.rawInput, market: schema.market, level, model: rights.model });
  } catch (err) {
    console.error("[api/plan/deep] Échec :", err);
    await releaseDeepLock(idea.id);
    return NextResponse.json({ error: "La préparation a échoué, réessaie dans un instant." }, { status: 500 });
  }

  await saveDeep(idea.id, deep);
  return NextResponse.json({ deep });
}
