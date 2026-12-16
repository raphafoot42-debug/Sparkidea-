import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { answerChatMessage, type SchemaResult } from "@/lib/ai/schema-generator";
import { QUEST_CHAT_MESSAGE_LIMITS, toPlanKey } from "@/lib/plan-limits";
import { messageLimitFor } from "@/lib/entitlements";
import { countAiMessagesThisMonth, reserveAiMessage } from "@/lib/usage";
import { hasDashboardAccess, TRIAL_MESSAGE_LIMIT, trialMessagesRemaining } from "@/lib/trial";
import { AI_RIGHTS, tierLevelFor } from "@/lib/plan-rights";
import { marketEventsForChat, marketFiguresForChat } from "@/lib/competitors";
import type { WithMarket } from "@/lib/market-types";

// Élite et VIP utilisent Claude Opus : on laisse le temps de répondre.
export const maxDuration = 120;

const BodySchema = z.object({
  ideaId: z.string(),
  // Avant : 500 caractères max, incohérent avec le chat de l'assistant
  // personnel (8000). Aligné pour la même raison : un vrai paragraphe ne
  // doit pas être coupé.
  message: z.string().min(1).max(8000),
  // Historique déjà tenu côté client (MindMap.tsx garde ses messages en
  // mémoire pendant la session) — pas besoin d'une nouvelle table en base
  // pour ce chat-là, on renvoie juste ce qui existe déjà. Plafonné à 10
  // messages côté client avant l'envoi.
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(8000) }))
    .max(10)
    .optional(),
  image: z
    .object({
      base64: z.string().max(8_000_000),
      mediaType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  if (!hasDashboardAccess(user)) {
    return NextResponse.json(
      { error: "Ton essai gratuit est terminé. Choisis un forfait pour continuer à utiliser Spark." },
      { status: 403 }
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const { ideaId, message, history, image } = parsed.data;

  // --- Isolation stricte entre projets ---
  // On ne charge QUE l'idée demandée, ET seulement si elle appartient bien
  // à l'utilisateur connecté. Impossible de toucher un autre projet, même
  // le sien, sans passer explicitement son ID — donc impossible d'en
  // modifier un autre par erreur pendant la conversation.
  const idea = await db.idea.findFirst({
    where: { id: ideaId, userId: user.id },
  });
  if (!idea) {
    return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  }

  // --- Limite mensuelle de messages ---
  // FIX : depuis que `plan` est un String? (SQLite ne supporte pas les enums
  // natifs), il n'est plus garanti par le typage d'être "STARTER"/"PRO"/"STUDIO".
  // toPlanKey() valide explicitement, avec repli sûr sur STARTER si la valeur
  // stockée est inattendue.
  // Essai gratuit : plafond global de messages sur toute la durée de l'essai, pas de
  // logique mensuelle (voir lib/trial.ts) — sinon, quota du forfait payant.
  if (user.subscriptionStatus === "TRIAL") {
    if (trialMessagesRemaining(user.trialMessagesUsed) <= 0) {
      return NextResponse.json(
        {
          error: `Limite de ${TRIAL_MESSAGE_LIMIT} messages de l'essai gratuit atteinte. Passe à un forfait pour continuer.`,
          limitReached: true,
        },
        { status: 429 }
      );
    }
  } else {
    const planKey = toPlanKey(user.plan);
    const limit = messageLimitFor(user);

    // Compteur unique tous chats confondus (schéma + quêtes), voir lib/usage.ts.
    const usedThisMonth = await countAiMessagesThisMonth(user.id);

    if (usedThisMonth >= limit) {
      // Bloque uniquement le chat — l'utilisateur garde sa page avec le
      // schéma déjà généré, comme décidé.
      return NextResponse.json(
        {
          error: `Limite de ${limit} messages atteinte ce mois-ci. Ton schéma reste accessible, la conversation reprendra le mois prochain.`,
          limitReached: true,
        },
        { status: 429 }
      );
    }
  }

  const currentSchema = JSON.parse(idea.schemaData) as SchemaResult;

  // Réservation atomique du message AVANT l'appel IA (voir lib/usage.ts) :
  // empêche de dépasser le quota avec des requêtes envoyées en parallèle.
  const isTrial = user.subscriptionStatus === "TRIAL";
  const monthlyLimit = messageLimitFor(user);
  const reservation = await reserveAiMessage({
    userId: user.id,
    isTrial,
    source: "schema",
    monthlyLimit,
    trialLimit: TRIAL_MESSAGE_LIMIT,
  });
  if (!reservation.ok) {
    return NextResponse.json(
      {
        error: isTrial
          ? `Limite de ${TRIAL_MESSAGE_LIMIT} messages de l'essai gratuit atteinte. Passe à un forfait pour continuer.`
          : `Limite de ${monthlyLimit} messages atteinte ce mois-ci. Ton schéma reste accessible, la conversation reprendra le mois prochain.`,
        limitReached: true,
      },
      { status: 429 }
    );
  }

  try {
    const latestCheckIn = await db.checkIn.findFirst({
      where: { ideaId: idea.id },
      orderBy: { createdAt: "desc" },
      select: { clients: true, revenue: true, audience: true },
    });
    // Puissance et mémoire de l'IA selon le forfait (lib/plan-rights.ts).
    const rights = AI_RIGHTS[tierLevelFor(user)];
    const result = await answerChatMessage(
      currentSchema,
      message,
      (history ?? []).slice(-rights.historyMessages),
      image,
      latestCheckIn,
      {
        model: rights.model,
        maxTokens: rights.maxTokens,
        // Chiffres réels du marché local (tous) et événements officiels chez
        // les concurrents (dès l'Élite) : données publiques, sans IA en plus.
        projectContext:
          (idea.rawInput ?? "").slice(0, 3000) +
          marketFiguresForChat((currentSchema as SchemaResult & WithMarket).market) +
          (tierLevelFor(user) >= 2 ? marketEventsForChat((currentSchema as SchemaResult & WithMarket).market) : ""),
        language: user.language,
      }
    );

    // Changement de comportement volontaire : avant, un "newNode" détecté
    // par l'IA était appliqué directement au schéma, sans que l'utilisateur
    // ait rien validé. Décidé avec Raphaël : l'IA doit maintenant PROPOSER
    // le changement, pas l'appliquer elle-même — la confirmation se fait
    // côté utilisateur, via /api/chat/apply, seulement s'il clique "Appliquer".
    return NextResponse.json({ reply: result.reply, proposedNode: result.newNode ?? null });
  } catch (err) {
    // L'IA n'a pas répondu : on rend le message réservé au client.
    await reservation.release();
    console.error("Erreur chat IA :", err);
    return NextResponse.json({ error: "Spark n'a pas pu répondre, réessaie." }, { status: 500 });
  }
}
