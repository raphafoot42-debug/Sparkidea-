import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess } from "@/lib/trial";
import { rateLimit, tooMany } from "@/lib/rate-limit";
import { refreshMarket } from "@/lib/competitors";
import { marketRightsFor, nextRefreshAt } from "@/lib/market-watch";
import { hideLockedEvents, stripPrivateMarket, type MarketScan } from "@/lib/market-types";

// Espace Concurrence : lance la première recherche (tout abonné, si le projet
// n'en a pas encore) ou l'actualise (veille selon le forfait : Pro chaque
// mois, Élite toutes les 2 semaines, sur mesure dès 150 € chaque semaine —
// voir lib/market-watch.ts). Appelée aussi toute seule par le tableau de bord
// quand la veille est due : le client n'a rien à cliquer. Le résultat est
// rangé dans le schéma du projet, comme celui de l'analyse.
const BodySchema = z.object({ ideaId: z.string().min(1) });

// La veille parcourt plusieurs pages de l'annuaire : on laisse le temps.
export const maxDuration = 60;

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
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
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
        { error: "La veille automatique de ta concurrence est incluse à partir du forfait Pro.", upgrade: true },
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

  // Première recherche : elle passe par l'IA (lecture de la ville et de
  // l'activité). Limitée à 3 essais par jour et par projet.
  if (!previous) {
    const limited = await rateLimit(`market-first:${idea.id}`, 3, 24 * 3600);
    if (!limited.ok) return tooMany("Recherche déjà tentée plusieurs fois aujourd'hui. Réessaie demain.", limited.retryAfterSeconds);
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

  // La recherche peut prendre plusieurs secondes : on relit le projet juste
  // avant d'écrire, pour ne pas écraser une modification faite entre-temps.
  const fresh = await db.idea.findUnique({ where: { id: idea.id }, select: { schemaData: true } });
  let latest = schema;
  try {
    if (fresh) latest = JSON.parse(fresh.schemaData) as Record<string, unknown>;
  } catch {
    latest = schema;
  }
  // Ce que le client a fait pendant la recherche (adresse du local, idées,
  // fiches lues, photos) est repris de la version la plus récente.
  const latestMarket = latest.market as MarketScan | undefined;
  if (latestMarket) {
    if (latestMarket.home) market.home = latestMarket.home;
    else delete market.home;
    if (latestMarket.profiles) market.profiles = { ...(market.profiles ?? {}), ...latestMarket.profiles };
    if (latestMarket.places) market.places = { ...(market.places ?? {}), ...latestMarket.places };
    if (latestMarket.ideas) market.ideas = latestMarket.ideas;
    if (latestMarket.ideasAt) market.ideasAt = latestMarket.ideasAt;
    if (latestMarket.keptIdeas) market.keptIdeas = latestMarket.keptIdeas;
    if (!market.center && latestMarket.center) market.center = latestMarket.center;
  }
  await db.idea.update({
    where: { id: idea.id },
    data: { schemaData: JSON.stringify({ ...latest, market }) },
  });

  return NextResponse.json({ market: stripPrivateMarket(hideLockedEvents(market, rights.level < 1)) });
}
