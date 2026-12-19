import { isProjectOpen } from "./project-lock";
import { NextResponse } from "next/server";
import { requireUser } from "./auth";
import { db } from "./db";
import { hasDashboardAccess } from "./trial";
import type { MarketScan } from "./market-types";

// Outils communs aux routes de l'espace Concurrence (fichier serveur).

type AccessUser = Awaited<ReturnType<typeof requireUser>>;

export type OwnedMarket = {
  user: AccessUser;
  idea: { id: string; title: string; rawInput: string; schemaData: string };
  schema: Record<string, unknown>;
  market: MarketScan;
};

// Vérifie la connexion, l'accès au tableau de bord et que le projet est bien
// celui du client. Renvoie une réponse d'erreur prête à renvoyer sinon.
export async function loadOwnedMarket(ideaId: unknown): Promise<OwnedMarket | NextResponse> {
  let user: AccessUser;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Un forfait actif est nécessaire." }, { status: 403 });
  }
  if (typeof ideaId !== "string" || ideaId.length === 0 || ideaId.length > 64) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const idea = await db.idea.findFirst({
    where: { id: ideaId, userId: user.id },
    select: { id: true, title: true, rawInput: true, schemaData: true },
  });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  // Projet protégé par un code PIN pas encore saisi sur cet appareil.
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  let schema: Record<string, unknown>;
  try {
    schema = JSON.parse(idea.schemaData) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }
  const market = schema.market as MarketScan | undefined;
  if (!market || !Array.isArray(market.groups)) {
    return NextResponse.json({ error: "Pas encore de recherche de concurrence pour ce projet." }, { status: 404 });
  }
  return { user, idea, schema, market };
}

// Relit le projet juste avant d'écrire (une veille ou une autre fiche a pu
// l'enregistrer entre-temps) et n'applique que le changement demandé.
export async function patchSchema(
  ideaId: string,
  change: (schema: Record<string, unknown>, market: MarketScan) => Record<string, unknown> | null
): Promise<boolean> {
  const fresh = await db.idea.findUnique({ where: { id: ideaId }, select: { schemaData: true } });
  if (!fresh) return false;
  let latest: Record<string, unknown>;
  try {
    latest = JSON.parse(fresh.schemaData) as Record<string, unknown>;
  } catch {
    return false;
  }
  const market = latest.market as MarketScan | undefined;
  if (!market) return false;
  const next = change(latest, market);
  if (!next) return false;
  await db.idea.update({ where: { id: ideaId }, data: { schemaData: JSON.stringify(next) } });
  return true;
}

// Toutes les entreprises de la recherche, sans doublon.
export function findBusiness(market: MarketScan, siret: string) {
  for (const g of market.groups) for (const b of g.items) if (b.siret === siret) return b;
  return null;
}
