import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { restoreFullSchema } from "@/lib/redact";
import { maxIdeasFor } from "@/lib/entitlements";
import { hasDashboardAccess } from "@/lib/trial";

// Appelée une seule fois, depuis /welcome, juste avant d'entrer dans le
// dashboard en essai gratuit (voir lib/trial.ts). Contrairement au paiement
// (checkout Stripe + PendingCheckout + webhook), ici pas besoin de détour :
// l'utilisateur est déjà connecté et l'essai est déjà actif depuis
// l'inscription, donc on enregistre directement le schéma généré avant
// inscription (mémorisé côté client en sessionStorage) — sans le régénérer,
// ce qui économise au passage un appel IA.
const BodySchema = z.object({
  rawInput: z.string().min(1),
  schemaData: z.unknown(),
  sealed: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) { 
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  const hasSchema = parsed.success && !!parsed.data.schemaData;

  // Déjà un projet : on n'en ajoute un nouveau que s'il y a un plan à
  // enregistrer ET de la place dans son forfait (essai : 1 projet). Sinon
  // on le ramène sur son projet le plus récent (rechargement de /welcome,
  // forfait plein) sans rien dupliquer. Le navigateur efface le plan en
  // attente dès qu'il est enregistré, donc un rechargement ne duplique pas.
  const existing = await db.idea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  // Essai, ou compte sans accès (résilié) : 1 projet.
  const room = user.subscriptionStatus === "TRIAL" || !hasDashboardAccess(user) ? 1 : maxIdeasFor(user);
  if (existing.length > 0 && (!hasSchema || existing.length >= room)) {
    return NextResponse.json({ ideaId: existing[0].id, saved: false, full: hasSchema });
  }
  if (!parsed.success || !hasSchema) {
    // Pas de plan en attente (inscription directe) : il créera son premier
    // projet depuis son tableau de bord.
    return NextResponse.json({ ideaId: null });
  }

  // Le résultat gratuit était verrouillé (voir lib/redact.ts) : on rouvre
  // l'enveloppe scellée pour enregistrer le projet COMPLET de l'abonné.
  const fullSchemaData = restoreFullSchema(parsed.data.schemaData, parsed.data.sealed);
  const schema = fullSchemaData as { projectTitle?: string };
  const idea = await db.idea.create({
    data: {
      userId: user.id,
      title: typeof schema?.projectTitle === "string" ? schema.projectTitle : "Mon projet",
      rawInput: parsed.data.rawInput,
      schemaData: JSON.stringify(fullSchemaData),
    },
  });

  await db.historyEntry.create({
    data: {
      ideaId: idea.id,
      type: "creation",
      summary: "Création du projet et premier schéma généré.",
    },
  });

  return NextResponse.json({ ideaId: idea.id });
}
