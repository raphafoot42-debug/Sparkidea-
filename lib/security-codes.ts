import crypto from "crypto";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email/send";
import { rateLimit } from "@/lib/rate-limit";

// Codes de vérification à 6 chiffres envoyés par e-mail (19/12) : pour les
// actions sensibles (changer l'e-mail ou le mot de passe du compte, résilier,
// créer ou récupérer un code PIN de projet). Seule la personne qui a accès à
// la boîte mail peut les faire, même si quelqu'un connaît le mot de passe.
//
// - Le code est haché (jamais stocké en clair), valable 10 minutes.
// - 5 essais maximum par code, ensuite il est détruit.
// - 3 envois maximum toutes les 15 minutes par compte et par action.
// - Un nouveau code remplace l'ancien.
// Table ajoutée à la main dans Supabase (SQL-a-coller-dans-Supabase.txt).

// "email-new" (26/12) : code envoyé à la NOUVELLE adresse quand on change d'e-mail.
export type CodePurpose = "account" | "email-new" | "cancel" | "pin-setup" | "pin-email" | "pin-reset";

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_TRIES = 5;

function hashCode(code: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET manquant dans .env");
  return crypto.createHmac("sha256", secret).update(`code|${code}`).digest("hex");
}

/** r•••@gmail.com */
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  if (!domain) return "•••";
  return `${name.slice(0, 1)}•••@${domain}`;
}

const SUBJECTS: Record<CodePurpose, string> = {
  account: "Ton code de vérification Spark Idea",
  "email-new": "Confirme ta nouvelle adresse e-mail",
  cancel: "Confirme la résiliation de ton abonnement",
  "pin-setup": "Active le code PIN de ton projet",
  "pin-email": "Confirme ton e-mail de récupération",
  "pin-reset": "Réinitialise le code PIN de ton projet",
};

const INTROS: Record<CodePurpose, string> = {
  account: "Voici ton code pour confirmer la modification de ton compte",
  "email-new": "Voici ton code pour confirmer ta nouvelle adresse e-mail sur Spark Idea",
  cancel: "Voici ton code pour confirmer la résiliation de ton abonnement",
  "pin-setup": "Voici ton code pour activer le code PIN",
  "pin-email": "Voici ton code pour confirmer cet e-mail de récupération",
  "pin-reset": "Voici ton code pour choisir un nouveau code PIN",
};

type SendResult = { ok: true } | { ok: false; error: string; status: number };

/**
 * Crée et envoie un code. `payload` garde ce qui sera appliqué une fois le
 * code validé (ex. le hash du futur PIN), jamais rien en clair de sensible.
 */
export async function sendSecurityCode(opts: {
  userId: string;
  purpose: CodePurpose;
  email: string;
  ideaId?: string | null;
  projectTitle?: string;
  payload?: Record<string, unknown>;
}): Promise<SendResult> {
  const limit = await rateLimit(`code:${opts.purpose}:${opts.userId}:${opts.ideaId ?? "-"}`, 3, 900);
  if (!limit.ok) {
    return { ok: false, status: 429, error: `Trop de codes demandés. Réessaie dans ${Math.ceil(limit.retryAfterSeconds / 60)} min.` };
  }

  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
  const id = crypto.randomUUID();
  const ideaId = opts.ideaId ?? null;
  try {
    await db.$executeRaw`DELETE FROM "SecurityCode" WHERE "userId" = ${opts.userId} AND "purpose" = ${opts.purpose} AND "ideaId" IS NOT DISTINCT FROM ${ideaId}::text`;
    await db.$executeRaw`
      INSERT INTO "SecurityCode" ("id", "userId", "ideaId", "purpose", "email", "codeHash", "payload", "expiresAt")
      VALUES (${id}, ${opts.userId}, ${ideaId}, ${opts.purpose}, ${opts.email}, ${hashCode(code)},
              ${JSON.stringify(opts.payload ?? {})}, ${new Date(Date.now() + CODE_TTL_MS)})`;
  } catch (err) {
    console.error("[security-codes] Table absente ou base indisponible :", err);
    return { ok: false, status: 503, error: "Cette fonction arrive bientôt." };
  }

  const project = opts.projectTitle ? ` (projet « ${escapeHtml(opts.projectTitle)} »)` : "";
  try {
    await sendEmail({
      to: opts.email,
      subject: SUBJECTS[opts.purpose],
      html: `<p>${INTROS[opts.purpose]}${project} :</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:18px 0">${code}</p>
<p>Il est valable 10 minutes. Ne le donne à personne : l'équipe Spark Idea ne te le demandera jamais.</p>
<p>Ce n'est pas toi ? Ignore cet e-mail, rien ne sera modifié. Si ça se répète, change ton mot de passe.</p>`,
    });
  } catch (err) {
    console.error("[security-codes] E-mail non envoyé :", err);
    return { ok: false, status: 500, error: "L'e-mail n'a pas pu partir, réessaie dans un instant." };
  }
  return { ok: true };
}

type VerifyResult = { ok: true; email: string; payload: Record<string, unknown> } | { ok: false; error: string };

/** Vérifie un code. Bon code : détruit et renvoyé avec son payload. */
export async function verifySecurityCode(opts: {
  userId: string;
  purpose: CodePurpose;
  code: string;
  ideaId?: string | null;
}): Promise<VerifyResult> {
  const ideaId = opts.ideaId ?? null;
  let rows: { id: string; email: string; codeHash: string; payload: string | null; expiresAt: Date; attempts: number }[];
  try {
    rows = await db.$queryRaw`
      SELECT "id", "email", "codeHash", "payload", "expiresAt", "attempts" FROM "SecurityCode"
      WHERE "userId" = ${opts.userId} AND "purpose" = ${opts.purpose} AND "ideaId" IS NOT DISTINCT FROM ${ideaId}::text
      ORDER BY "createdAt" DESC LIMIT 1`;
  } catch {
    return { ok: false, error: "Cette fonction arrive bientôt." };
  }
  const row = rows[0];
  if (!row || new Date(row.expiresAt).getTime() < Date.now()) {
    return { ok: false, error: "Code expiré. Demande un nouveau code." };
  }
  if (row.attempts >= MAX_TRIES) {
    await db.$executeRaw`DELETE FROM "SecurityCode" WHERE "id" = ${row.id}`;
    return { ok: false, error: "Trop d'essais. Demande un nouveau code." };
  }

  const given = hashCode(opts.code.replace(/\s/g, ""));
  const a = Buffer.from(given);
  const b = Buffer.from(row.codeHash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await db.$executeRaw`UPDATE "SecurityCode" SET "attempts" = "attempts" + 1 WHERE "id" = ${row.id}`;
    const left = MAX_TRIES - row.attempts - 1;
    return { ok: false, error: left > 0 ? `Code incorrect. ${left} essai${left > 1 ? "s" : ""} restant${left > 1 ? "s" : ""}.` : "Trop d'essais. Demande un nouveau code." };
  }

  await db.$executeRaw`DELETE FROM "SecurityCode" WHERE "id" = ${row.id}`;
  let payload: Record<string, unknown> = {};
  try {
    payload = row.payload ? (JSON.parse(row.payload) as Record<string, unknown>) : {};
  } catch {
    payload = {};
  }
  return { ok: true, email: row.email, payload };
}

/** E-mail d'information au titulaire du compte (sans code). N'échoue jamais. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Renvoie true si l'e-mail est bien parti (pour ne l'annoncer que s'il est parti).
export async function sendSecurityAlert(to: string, subject: string, message: string): Promise<boolean> {
  try {
    await sendEmail({
      to,
      subject,
      html: `<p>${escapeHtml(message)}</p>
<p>C'est toi ? Tu n'as rien à faire.</p>
<p>Ce n'est pas toi ? Change tout de suite le mot de passe de ton compte (Paramètres), ou utilise « Mot de passe oublié » sur la page de connexion.</p>`,
    });
    return true;
  } catch (err) {
    console.error("[security-alert] E-mail non envoyé :", err);
    return false;
  }
}

/** La table des codes existe-t-elle ? Sinon (SQL pas encore lancé) on garde l'ancien fonctionnement. */
export async function securityCodesReady(): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1 FROM "SecurityCode" LIMIT 1`;
    return true;
  } catch {
    return false;
  }
}
