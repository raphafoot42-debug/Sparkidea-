import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { refreshMarket } from "@/lib/competitors";
import { marketRightsFor, nextRefreshAt } from "@/lib/market-watch";
import type { MarketScan } from "@/lib/market-types";

// Espace Concurrence : lance la première recherche (tout abonné, si le projet
// n'en a pas encore) ou l'actualise (veille, selon le forfait : chaque mois à
// partir de 150 €, chaque semaine à partir de 250 €). Le résultat est rangé
// dans le schéma du projet, comme celui de l'analyse.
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

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) {
    return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  }

  let schema: Record<string, unknown>;
  try {
    schema = JSON.parse(idea.schemaData) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }
  const previous = (schema.market as MarketScan | undefined) ?? null;
  const rights = marketRightsFor(user);

  if (previous) {
    if (rights.refreshEveryDays === null) {
      return NextResponse.json(
        { error: "La veille (actualisation de la liste) est incluse à partir du forfait sur mesure à 150 €/mois.", upgrade: true },
        { status: 403 }
      );
    }
    const next = nextRefreshAt(previous, rights);
    if (next) {
      return NextResponse.json(
        { error: `Prochaine actualisation possible le ${next.toLocaleDateString("fr-FR")}.`, nextRefreshAt: next.toISOString() },
        { status: 429 }
      );
    }
  }

  const market = await refreshMarket(previous, idea.rawInput || idea.title, { wideZone: rights.wideZone });
  if (!market) {
    return NextResponse.json(
      {
        error:
          "Aucune entreprise trouvée pour ce projet (projet en ligne, ville absente de la description, ou annuaire indisponible). Réessaie plus tard.",
      },
      { status: 404 }
    );
  }

  await db.idea.update({
    where: { id: idea.id },
    data: { schemaData: JSON.stringify({ ...schema, market }) },
  });

  return NextResponse.json({ market });
}
