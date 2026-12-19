import { NextResponse } from "next/server";
import { z } from "zod";
import { currentSessionId, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rateLimit, tooMany } from "@/lib/rate-limit";

// Paramètres → Appareils : déconnecter un appareil, ou tous les autres.
const Body = z.union([
  z.object({ action: z.literal("revoke"), id: z.string().min(1).max(64) }),
  z.object({ action: z.literal("revoke-others") }),
]);

export async function POST(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const limit = await rateLimit(`sessions:${user.id}`, 20, 15 * 60);
  if (!limit.ok) return tooMany("Trop de demandes, réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const current = currentSessionId();
  try {
    if (parsed.data.action === "revoke") {
      if (parsed.data.id === current) {
        return NextResponse.json({ error: "Utilise « Se déconnecter » pour cet appareil." }, { status: 400 });
      }
      await db.$executeRaw`
        UPDATE "UserSession" SET "revokedAt" = NOW()
        WHERE "id" = ${parsed.data.id} AND "userId" = ${user.id}`;
    } else {
      await db.$executeRaw`
        UPDATE "UserSession" SET "revokedAt" = NOW()
        WHERE "userId" = ${user.id} AND "id" <> ${current} AND "revokedAt" IS NULL`;
    }
  } catch {
    return NextResponse.json({ error: "Fonction pas encore disponible." }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
