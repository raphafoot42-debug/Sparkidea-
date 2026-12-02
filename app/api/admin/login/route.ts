import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminSession } from "@/lib/auth";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";

// Connexion admin par code (ADMIN_CODE). Protections : 5 essais par 15 min et
// par connexion internet (comptés côté serveur), et comparaison à temps
// constant (on ne peut pas deviner le code en mesurant le temps de réponse).
export async function POST(req: NextRequest) {
  const limit = await rateLimit(`admin-login:${clientIp(req)}`, 5, 15 * 60);
  if (!limit.ok) return tooMany("Trop d'essais. Réessaie dans quelques minutes.", limit.retryAfterSeconds);

  const { code } = await req.json().catch(() => ({}));

  const adminCode = process.env.ADMIN_CODE;
  if (!adminCode) {
    return NextResponse.json({ error: "ADMIN_CODE non configuré." }, { status: 500 });
  }

  const given = crypto.createHash("sha256").update(typeof code === "string" ? code : "").digest();
  const expected = crypto.createHash("sha256").update(adminCode).digest();
  if (typeof code !== "string" || !code || !crypto.timingSafeEqual(given, expected)) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: "Code incorrect." }, { status: 401 });
  }

  await createAdminSession();
  return NextResponse.json({ ok: true });
}
