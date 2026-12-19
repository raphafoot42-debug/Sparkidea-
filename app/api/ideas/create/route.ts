import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { generateSchema } from "@/lib/ai/schema-generator";
import { maxIdeasFor } from "@/lib/entitlements";
import { hasDashboardAccess } from "@/lib/trial";
import { findLocalCompetitors, marketBriefForAI } from "@/lib/competitors";
import { marketRightsFor } from "@/lib/market-watch";
import { rateLimit } from "@/lib/rate-limit";
import { getLockedIds, getOpenedIds } from "@/lib/project-lock";

// Contrairement à /api/generate (étape gratuite, anonyme, anti-abus par
// device), cette route sert un utilisateur DÉJÀ connecté et payant qui veut 
// créer un nouveau projet directement depuis son dashboard — pas de détour
// par l'accueil ni par sessionStorage.
const BodySchema = z.object({
  idea: z.string().min(6, "Décris un peu plus ton idée.").max(500),
  // Le client a confirmé qu'il veut remplacer son plus ancien projet
  // (forfait au maximum de projets).
  replaceOldest: z.boolean().optional(),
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
  // Forfait déjà au maximum de projets : on ne supprime plus rien en
  // silence. On prévient d'abord, et on ne remplace le plus ancien que si le
  // client l'a confirmé.
  const maxForPlan = maxIdeasFor(user);
  const owned = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true },
  });
  // Un projet protégé par un code PIN pas saisi sur cet appareil n'est
  // jamais supprimé à la place de quelqu'un d'autre (compte partagé).
  const lockedIds = await getLockedIds(owned.map((i) => i.id));
  const openedIds = await getOpenedIds(lockedIds);
  const replaceable = owned.filter((i) => !lockedIds.has(i.id) || openedIds.has(i.id));
  const toFree = owned.length - maxForPlan + 1;
  if (owned.length >= maxForPlan && replaceable.length < toFree) {
    return NextResponse.json(
      { error: `Ton forfait permet ${maxForPlan} projet${maxForPlan > 1 ? "s" : ""}, et les autres sont protégés par un code PIN : impossible d'en remplacer un.` },
      { status: 409 }
    );
  }
  if (owned.length >= maxForPlan && !parsed.data.replaceOldest) {
    const oldest = replaceable[replaceable.length - 1];
    return NextResponse.json(
      {
        error: `Ton forfait permet ${maxForPlan} projet${maxForPlan > 1 ? "s" : ""}. Créer celui-ci remplacera « ${oldest?.title ?? "ton plus ancien projet"} », qui sera supprimé.`,
        needsReplace: true,
      },
      { status: 409 }
    );
  }

  // Chaque création lance une analyse complète : 10 par jour au maximum.
  const limit = await rateLimit(`idea-create:${user.id}`, 10, 24 * 3600);
  if (!limit.ok) {
    return NextResponse.json({ error: "Tu as créé beaucoup de projets aujourd'hui. Réessaie demain." }, { status: 429 });
  }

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

  // Le client a confirmé le remplacement : on retire les plus anciens en trop.
  try {
    const allIdeas = await db.idea.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    const extra = allIdeas.length - maxForPlan;
    // Les plus anciens d'abord, jamais un projet protégé et fermé (voir plus haut).
    const toDelete = allIdeas
      .filter((i) => i.id !== idea.id && (!lockedIds.has(i.id) || openedIds.has(i.id)))
      .slice(-Math.max(0, extra))
      .map((i) => i.id);
    if (extra > 0 && toDelete.length > 0) {
      await db.idea.deleteMany({ where: { id: { in: toDelete } } });
    }
  } catch (err) {
    console.error("[api/ideas/create] Erreur nettoyage anciennes idées :", err);
  }

  return NextResponse.json({ ideaId: idea.id });
}
