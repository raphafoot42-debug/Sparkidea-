import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { generateSchema } from "@/lib/ai/schema-generator";
import { MAX_IDEAS, toPlanKey } from "@/lib/plan-limits";
import { maxIdeasFor } from "@/lib/entitlements";
import { hasDashboardAccess } from "@/lib/trial";
import { findLocalCompetitors, marketBriefForAI } from "@/lib/competitors";
import { marketRightsFor } from "@/lib/market-watch";

// Contrairement à /api/generate (étape gratuite, anonyme, anti-abus par
// device), cette route sert un utilisateur DÉJÀ connecté et payant qui veut 
// créer un nouveau projet directement depuis son dashboard — pas de détour
// par l'accueil ni par sessionStorage.
const BodySchema = z.object({
  idea: z.string().min(6, "Décris un peu plus ton idée.").max(500),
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
      { error: "Un forfait actif est nécessaire pour créer un projet." },
      { status: 403 }
    );
  }

  // Essai gratuit : 1 seul projet, comme le forfait Starter — pas de
  // suppression automatique de l'existant, on bloque juste la création.
  if (user.subscriptionStatus === "TRIAL") {
    const existing = await db.idea.count({ where: { userId: user.id } });
    if (existing >= 1) {
      return NextResponse.json(
        { error: "L'essai gratuit est limité à 1 projet. Passe à un forfait pour en créer d'autres." },
        { status: 403 }
      );
    }
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Requête invalide." },
      { status: 400 }
    );
  }

  // Même concurrence réelle que dans l'analyse gratuite, ici en entier (pas
  // de verrou : l'utilisateur a déjà un accès complet). Cherchée avant le
  // plan pour que l'IA s'appuie dessus ; null si rien, jamais d'erreur.
  const market = await findLocalCompetitors(parsed.data.idea, { wideZone: marketRightsFor(user).wideZone });

  let schema;
  try {
    const generated = await generateSchema(parsed.data.idea + marketBriefForAI(market));
    schema = market ? { ...generated, market } : generated;
  } catch (err) {
    console.error("[api/ideas/create] Erreur génération IA :", err);
    return NextResponse.json(
      { error: "L'analyse a échoué, réessaie dans un instant." },
      { status: 500 }
    );
  }

  const idea = await db.idea.create({
    data: {
      userId: user.id,
      title: schema.projectTitle,
      rawInput: parsed.data.idea,
      schemaData: JSON.stringify(schema),
    },
  });

  await db.historyEntry.create({
    data: {
      ideaId: idea.id,
      type: "creation",
      summary: "Création du projet et premier schéma généré.",
    },
  });

  // Cap selon le forfait : on supprime les plus anciennes en trop, sans
  // bloquer la création du nouveau projet.
  try {
    const maxForPlan = maxIdeasFor(user);
    const allIdeas = await db.idea.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    const toDelete = allIdeas.slice(maxForPlan).map((i) => i.id);
    if (toDelete.length > 0) {
      await db.idea.deleteMany({ where: { id: { in: toDelete } } });
    }
  } catch (err) {
    console.error("[api/ideas/create] Erreur nettoyage anciennes idées :", err);
  }

  return NextResponse.json({ ideaId: idea.id });
}
