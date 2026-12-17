import { NextRequest, NextResponse } from "next/server";
import { geocodeAddress } from "@/lib/competitors";
import { loadOwnedMarket, patchSchema } from "@/lib/market-access";
import { rateLimit, tooMany } from "@/lib/rate-limit";

// Adresse du futur local : la carte et les distances partent de là (sinon
// du centre de la ville). Base Adresse Nationale, gratuite.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { ideaId?: unknown; address?: unknown; clear?: unknown } | null;
  const access = await loadOwnedMarket(body?.ideaId);
  if (access instanceof NextResponse) return access;
  const { idea, market, user } = access;

  if (body?.clear === true) {
    await patchSchema(idea.id, (schema, m) => {
      const next = { ...m };
      delete next.home;
      return { ...schema, market: next };
    });
    return NextResponse.json({ home: null });
  }

  const address = typeof body?.address === "string" ? body.address.trim() : "";
  if (address.length < 5 || address.length > 200) {
    return NextResponse.json({ error: "Indique une adresse complète (numéro, rue, ville)." }, { status: 400 });
  }
  const limited = await rateLimit(`market-home:${user.id}`, 20, 3600);
  if (!limited.ok) return tooMany("Trop d'essais, réessaie dans un moment.", limited.retryAfterSeconds);

  const found = await geocodeAddress(address, market.center ?? null);
  if (!found) {
    return NextResponse.json({ error: "Adresse introuvable. Vérifie le numéro, la rue et la ville." }, { status: 404 });
  }
  await patchSchema(idea.id, (schema, m) => ({ ...schema, market: { ...m, home: found } }));
  return NextResponse.json({ home: found });
}
