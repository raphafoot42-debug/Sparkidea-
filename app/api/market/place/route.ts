import { NextRequest, NextResponse } from "next/server";
import { findBusiness, loadOwnedMarket, patchSchema } from "@/lib/market-access";
import { fetchPlace, placesEnabled, PLACES_MAX_AGE_MS } from "@/lib/places";
import { rateLimit } from "@/lib/rate-limit";

// Photos, note et horaires d'un concurrent (Google), à l'ouverture de sa
// fiche. Gardés 30 jours. Rien si la clé Google n'est pas configurée.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { ideaId?: unknown; siret?: unknown } | null;
  const access = await loadOwnedMarket(body?.ideaId);
  if (access instanceof NextResponse) return access;
  const { idea, market, user } = access;
  const siret = typeof body?.siret === "string" ? body.siret : "";
  const b = findBusiness(market, siret);
  if (!b) return NextResponse.json({ error: "Entreprise introuvable." }, { status: 404 });

  const cached = market.places?.[siret];
  if (cached && Date.now() - new Date(cached.at).getTime() < PLACES_MAX_AGE_MS) {
    return NextResponse.json({ place: cached });
  }
  if (!placesEnabled()) return NextResponse.json({ place: null, disabled: true });

  const limited = await rateLimit(`market-place:${user.id}`, 80, 24 * 3600);
  if (!limited.ok) return NextResponse.json({ place: cached ?? null });

  const place = await fetchPlace(b);
  if (!place) return NextResponse.json({ place: cached ?? null });
  await patchSchema(idea.id, (schema, m) => ({
    ...schema,
    market: { ...m, places: { ...(m.places ?? {}), [siret]: place } },
  })).catch(() => false);
  return NextResponse.json({ place });
}
