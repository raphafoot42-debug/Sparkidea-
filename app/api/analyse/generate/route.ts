import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { hasDashboardAccess, TRIAL_TOKEN_LIMIT } from "@/lib/trial";
import { tokenLimitFor } from "@/lib/entitlements";
import { reserveAiTokens } from "@/lib/usage";
import { countTokens } from "@/lib/ai-usage";
import { clearLimit, rateLimit } from "@/lib/rate-limit";
import { generateAnalysis, schemaHashOf } from "@/lib/ai/analysis-generator";
import { analysisLevelFor, analysisNeedsRefresh, progressBrief, readAnalysis } from "@/lib/analysis-store";
import { lastActivityAt } from "@/lib/action-data";
import { trialAnalysisFromSchema, analysisForLevel } from "@/lib/analysis-types";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Prépare (ou met à jour) l'analyse d'un projet. Appelée toute seule par la
// page Analyse quand l'analyse manque, que le projet a changé ou que le
// client est monté de forfait — il n'y a plus de bouton « Régénérer ».
// Le serveur revérifie lui-même qu'une mise à jour est utile : appeler cette
// adresse en boucle ne relance rien et ne coûte rien.
// Forfaits payants : l'analyse est offerte (elle tourne toute seule, le
// client ne l'a pas demandée) ; son rythme est limité par
// analysisNeedsRefresh. Essai gratuit : comptée dans les tokens de l'essai.
export const maxDuration = 300;

const BodySchema = z.object({ ideaId: z.string().min(1).max(64) });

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

  let schema: SchemaResult;
  try {
    schema = JSON.parse(idea.schemaData) as SchemaResult;
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }
  const level = analysisLevelFor(user);
  const hash = schemaHashOf(schema, idea.rawInput);
  const current = readAnalysis(idea.analysisData);
  // Essai gratuit (23/12, revu) : aucune analyse préparée par l'IA pendant
  // l'essai. La page montre ce que le plan contient déjà (trialAnalysisFromSchema).
  if (user.subscriptionStatus === "TRIAL") {
    return NextResponse.json({ analysis: trialAnalysisFromSchema(schema), trialLocked: true });
  }
  if (!analysisNeedsRefresh(current, hash, level, await lastActivityAt(idea.id))) {
    return NextResponse.json({ analysis: analysisForLevel(current!, level) });
  }

  // Une seule préparation à la fois par projet (deux onglets ouverts…).
  const lockKey = `analyse-run:${idea.id}`;
  const lock = await rateLimit(lockKey, 1, 300);
  if (!lock.ok) return NextResponse.json({ busy: true }, { status: 409 });
  // Filet de sécurité : 6 préparations par jour et par compte au maximum.
  const daily = await rateLimit(`analyse-gen:${user.id}`, 6, 24 * 3600);
  if (!daily.ok) {
    await clearLimit(lockKey);
    return NextResponse.json({ error: "Ton analyse a déjà été mise à jour plusieurs fois aujourd'hui. Elle se remettra à jour demain." }, { status: 429 });
  }

  const isTrial = user.subscriptionStatus === "TRIAL";
  const reservation = isTrial
    ? await reserveAiTokens({
        userId: user.id,
        isTrial,
        source: "schema",
        monthlyLimit: tokenLimitFor(user),
        trialLimit: TRIAL_TOKEN_LIMIT,
        ideaId: idea.id,
      })
    : null;
  if (reservation && !reservation.ok) {
    await clearLimit(lockKey);
    return NextResponse.json({ error: "Tu as utilisé tous tes tokens de ce mois-ci.", limitReached: true }, { status: 429 });
  }

  try {
    const progress = await progressBrief(idea.id);
    const { result: fresh, tokens } = await countTokens(() => generateAnalysis(schema, idea.rawInput, level, !isTrial, progress));
    if (reservation?.ok) await reservation.commit(tokens);
    // Les tests déjà cochés par le client gardent leur état.
    const analysis = current
      ? { ...fresh, tests: fresh.tests.map((t) => ({ ...t, status: current.tests.find((o) => o.q === t.q)?.status ?? t.status })) }
      : fresh;
    await db.idea.update({ where: { id: idea.id }, data: { analysisData: JSON.stringify(analysis) } });
    return NextResponse.json({ analysis: analysisForLevel(analysis, level) });
  } catch (err) {
    console.error("[analyse/generate] Erreur IA :", err);
    if (reservation?.ok) await reservation.release();
    return NextResponse.json({ error: "Spark n'a pas pu préparer ton analyse. Réessaie dans un instant (aucun token décompté)." }, { status: 502 });
  } finally {
    await clearLimit(lockKey);
  }
}
