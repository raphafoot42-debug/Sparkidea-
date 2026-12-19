import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminSession } from "@/lib/auth";
import { clientIp, isLimited, rateLimit, restartLimitWindow, tooMany } from "@/lib/rate-limit";
import { sendSecurityAlert } from "@/lib/security-codes";

// Connexion admin par code (ADMIN_CODE). Protections (19/12) :
//  - 3 codes faux depuis une même connexion internet → bloquée 10 minutes ;
//  - 10 codes faux en 1 h, toutes connexions confondues (attaque répartie)
//    → l'admin entier est bloqué 10 minutes ;
//  - un e-mail d'alerte part à chaque connexion admin réussie et à chaque
//    blocage (adresse ADMIN_ALERT_EMAIL, sinon GMAIL_USER) ;
//  - comparaison à temps constant.
const IP_FAILS = 3;
const IP_WINDOW = 10 * 60;
const GLOBAL_FAILS = 10;
const GLOBAL_WINDOW = 60 * 60;
const BLOCKED = "Trop d'essais. Réessaie dans 10 minutes.";

function adminAlertEmail(): string {
  return process.env.ADMIN_ALERT_EMAIL || process.env.GMAIL_USER || "";
}

async function alertAdmin(subject: string, message: string) {
  const to = adminAlertEmail();
  if (to) await sendSecurityAlert(to, subject, message);
}

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  const ipKey = `admin-fail:${ip}`;
  const globalKey = "admin-fail:all";

  const limit = await rateLimit(`admin-login:${ip}`, 20, 15 * 60);
  if (!limit.ok) return tooMany(BLOCKED, limit.retryAfterSeconds);
  if ((await isLimited(ipKey, IP_FAILS, IP_WINDOW)) || (await isLimited(globalKey, GLOBAL_FAILS, IP_WINDOW))) {
    return NextResponse.json({ error: BLOCKED }, { status: 429 });
  }

  const { code } = await req.json().catch(() => ({}));

  const adminCode = process.env.ADMIN_CODE;
  if (!adminCode) {
    return NextResponse.json({ error: "ADMIN_CODE non configuré." }, { status: 500 });
  }

  const given = crypto.createHash("sha256").update(typeof code === "string" ? code : "").digest();
  const expected = crypto.createHash("sha256").update(adminCode).digest();
  if (typeof code !== "string" || !code || !crypto.timingSafeEqual(given, expected)) {
    await new Promise((r) => setTimeout(r, 600));
    const perIp = await rateLimit(ipKey, IP_FAILS - 1, IP_WINDOW);
    const all = await rateLimit(globalKey, GLOBAL_FAILS - 1, GLOBAL_WINDOW);
    if (!perIp.ok) await restartLimitWindow(ipKey);
    if (!all.ok) await restartLimitWindow(globalKey);
    if (!perIp.ok || !all.ok) {
      const alertOk = await rateLimit("admin-alert-fails", 1, 3600);
      if (alertOk.ok) {
        await alertAdmin(
          "Spark Idea : accès admin bloqué",
          `Plusieurs codes admin faux viennent d'être tapés (connexion ${ip}). L'accès est bloqué 10 minutes. Si ce n'est pas toi, change ADMIN_CODE sur Vercel.`
        );
      }
      return NextResponse.json({ error: BLOCKED }, { status: 429 });
    }
    return NextResponse.json({ error: "Code incorrect." }, { status: 401 });
  }

  await createAdminSession();
  await alertAdmin(
    "Spark Idea : connexion à l'admin",
    `Quelqu'un vient d'entrer dans l'admin (connexion ${ip}). Si ce n'est pas toi, change ADMIN_CODE sur Vercel tout de suite.`
  );
  return NextResponse.json({ ok: true });
}
