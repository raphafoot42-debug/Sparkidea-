import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { rateLimit } from "@/lib/rate-limit";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { generateStrategicAnalysis } from "@/lib/ai/analysis-generator";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { hasDashboardAccess, TRIAL_TOKEN_LIMIT, trialTokensRemaining } from "@/lib/trial";
import { formatTokens } from "@/lib/plan-limits";
import { TOKENS_ESTIMATE } from "@/lib/usage";
import { countTokens } from "@/lib/ai-usage";

const BodySchema = z.object({ ideaId: z.string() });

// Régénération explicite de l'analyse stratégique — utile après un
// changement de schéma, ou si l'utilisateur veut une nouvelle lecture.
// Volontairement manuel (bouton), jamais automatique à chaque visite —
// voir le cache dans app/dashboard/analyse/page.tsx.
export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  // Avant : aucun contrôle d'accès ici, donc un compte sans forfait actif ni
  // essai valide pouvait relancer cet appel IA payant sans limite.
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Un forfait actif est nécessaire." }, { status: 403 });
  }

  // Pendant l'essai gratuit, chaque régénération consomme des tokens de
  // l'essai (même compteur partagé que le chat, voir lib/trial.ts) : sans ça, cet
  // appel de ~2200 tokens pouvait être répété sans fin et dépasser la cible
  // de coût de l'essai.
  if (user.subscriptionStatus === "TRIAL" && trialTokensRemaining(user.trialMessagesUsed) <= 0) {
    return NextResponse.json(
      {
        error: `Tu as utilisé les ${formatTokens(TRIAL_TOKEN_LIMIT)} tokens de l'essai gratuit. Passe à un forfait pour continuer.`,
        limitReached: true,
      },
      { status: 429 }
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) {
    return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  }
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  const schema = JSON.parse(idea.schemaData) as SchemaResult;

  // Essai : le message est réservé AVANT l'appel (atomique, impossible de
  // dépasser en cliquant plusieurs fois). Forfait payant : 6 régénérations
  // par jour au maximum, l'appel coûte de l'argent.
  if (user.subscriptionStatus === "TRIAL") {
    const claimed = await db.user.updateMany({
      where: { id: user.id, trialMessagesUsed: { lt: TRIAL_TOKEN_LIMIT } },
      data: { trialMessagesUsed: { increment: TOKENS_ESTIMATE } },
    });
    if (claimed.count === 0) {
      return NextResponse.json(
        { error: `Tu as utilisé les ${formatTokens(TRIAL_TOKEN_LIMIT)} tokens de l'essai gratuit. Passe à un forfait pour continuer.`, limitReached: true },
        { status: 429 }
      );
    }
  } else {
    const limit = await rateLimit(`regen-analysis:${user.id}`, 6, 24 * 3600);
    if (!limit.ok) {
      return NextResponse.json({ error: "Tu as relancé l'analyse plusieurs fois aujourd'hui. Réessaie demain." }, { status: 429 });
    }
  }

  try {
    const { result: analysis, tokens } = await countTokens(() => generateStrategicAnalysis(schema));
    if (user.subscriptionStatus === "TRIAL" && tokens > 0 && tokens !== TOKENS_ESTIMATE) {
      await db.user
        .update({ where: { id: user.id }, data: { trialMessagesUsed: { increment: tokens - TOKENS_ESTIMATE } } })
        .catch(() => undefined);
    }
    await db.idea.update({ where: { id: idea.id }, data: { analysisData: JSON.stringify(analysis) } });
    return NextResponse.json({ analysis });
  } catch (err) {
    console.error("[regenerate-analysis] Erreur IA :", err);
    // L'IA n'a pas répondu : les tokens réservés de l'essai sont rendus.
    if (user.subscriptionStatus === "TRIAL") {
      await db.user.update({ where: { id: user.id }, data: { trialMessagesUsed: { decrement: TOKENS_ESTIMATE } } }).catch(() => undefined);
    }
    return NextResponse.json({ error: "L'analyse n'a pas pu être régénérée, réessaie." }, { status: 500 });
  }
}
