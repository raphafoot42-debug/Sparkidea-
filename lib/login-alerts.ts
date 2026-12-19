import { headers } from "next/headers";
import { db } from "./db";
import { sendEmail } from "./email/send";
import { deviceDetails } from "./devices";
import { passwordFingerprintOf, signValue, unsignValue } from "./auth";
import { rateLimit } from "./rate-limit";

// E-mails de sécurité de la connexion (19/12, demandé par Raphaël) :
//  - connexion réussie depuis un appareil inconnu → « Est-ce toi ? »
//  - plusieurs mots de passe faux d'affilée (compte bloqué 10 min) → alerte
// Chaque e-mail a deux boutons : « Oui, c'est moi » (rien à faire) et
// « Sécuriser mon compte » → page /securiser : déconnecte tous les
// appareils, bloque l'ancien mot de passe et fait choisir un nouveau.
// Tant que l'envoi d'e-mails n'est pas configuré (lib/email/send.ts), rien
// ne part et rien ne casse : l'erreur est juste notée dans les logs.

const LINK_VALID_MS = 7 * 24 * 60 * 60 * 1000;

function siteUrl(): string {
  return process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_SITE_URL || "";
}

/** Lien signé « Sécuriser mon compte », invalide dès que le mot de passe change. */
function secureToken(userId: string, passwordHash: string): string {
  const signed = signValue(`secure|${userId}|${Date.now()}|${passwordFingerprintOf(passwordHash)}`);
  return Buffer.from(signed).toString("base64url");
}

/** Vérifie un lien « Sécuriser mon compte ». Renvoie l'id du compte, ou null. */
export async function readSecureToken(token: string): Promise<{ userId: string } | null> {
  let decoded = "";
  try {
    decoded = Buffer.from(token, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const payload = unsignValue(decoded);
  if (!payload) return null;
  const [kind, userId, issuedAt, fingerprint] = payload.split("|");
  const issued = Number(issuedAt);
  if (kind !== "secure" || !userId || !Number.isFinite(issued) || Date.now() - issued > LINK_VALID_MS) return null;
  const user = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user || passwordFingerprintOf(user.passwordHash) !== fingerprint) return null;
  return { userId };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function when(): string {
  return new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long", timeStyle: "short" });
}

function button(href: string, label: string, primary: boolean): string {
  const style = primary
    ? "background:#22d3ee;color:#05070a;"
    : "background:#ffffff;color:#111827;border:1px solid #d1d5db;";
  return `<a href="${href}" style="${style}display:inline-block;padding:11px 18px;border-radius:9px;font-weight:600;font-size:14px;text-decoration:none;margin:4px 6px 4px 0">${label}</a>`;
}

async function sendAlert(user: { id: string; email: string; passwordHash: string }, subject: string, intro: string) {
  const base = siteUrl();
  if (!base) {
    console.error("[login-alert] NEXT_PUBLIC_BASE_URL manquant : alerte non envoyée.");
    return;
  }
  const token = secureToken(user.id, user.passwordHash);
  const h = headers();
  const d = deviceDetails(h.get("user-agent") ?? "");
  // Lieu approximatif et adresse IP : fournis par Vercel à chaque requête.
  let city = "";
  try {
    city = decodeURIComponent(h.get("x-vercel-ip-city") ?? "");
  } catch {
    city = "";
  }
  const country = h.get("x-vercel-ip-country") ?? "";
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const rows: [string, string][] = [
    ["Appareil", [d.kind, d.model].filter(Boolean).join(" · ") || "Inconnu"],
    ["Système", d.system || "Inconnu"],
    ["Navigateur", d.browser || "Inconnu"],
    ["Lieu approximatif", [city, country].filter(Boolean).join(", ") || "Inconnu"],
    ["Adresse IP", ip || "Inconnue"],
    ["Date", when()],
  ];
  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 14px 4px 0;color:#6b7280">${k}</td><td style="padding:4px 0;font-weight:500">${escapeHtml(v)}</td></tr>`
    )
    .join("");
  const html = `
<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;color:#111827;line-height:1.6">
  <h2 style="font-size:18px;margin:0 0 12px">${subject}</h2>
  <p style="margin:0 0 6px">${intro}</p>
  <table style="font-size:14px;border-collapse:collapse;margin:0 0 18px">${table}</table>
  <p style="margin:0 0 10px;font-weight:600">Est-ce que c'est toi ?</p>
  ${button(`${base}/securiser?ok=1`, "Oui, c'est moi", false)}
  ${button(`${base}/securiser?t=${token}`, "Non, sécuriser mon compte", true)}
  <p style="margin:18px 0 0;color:#6b7280;font-size:13px">Si ce n'est pas toi, « Sécuriser mon compte » déconnecte tous les appareils et te fait choisir un nouveau mot de passe. Ce lien est valable 7 jours.</p>
</div>`;
  try {
    await sendEmail({ to: user.email, subject, html });
  } catch (err) {
    console.error("[login-alert] E-mail non envoyé :", err);
  }
}

// Plafonds d'envoi : un inconnu ne peut pas inonder la boîte du client (ni
// épuiser le quota d'e-mails du site, dont dépendent les codes PIN).
async function allowed(key: string, max: number): Promise<boolean> {
  const r = await rateLimit(key, max, 3600);
  return r.ok;
}

/** Connexion réussie depuis un appareil inconnu (5 alertes par heure au plus). */
export async function alertNewDevice(user: { id: string; email: string; passwordHash: string }) {
  if (!(await allowed(`alert-device:${user.id}`, 5))) return;
  return sendAlert(user, "Nouvelle connexion à ton compte Spark Idea", "Quelqu'un vient de se connecter à ton compte depuis un nouvel appareil.");
}

/** Plusieurs mots de passe faux d'affilée : le compte vient d'être bloqué 10 minutes. */
export async function alertFailedLogins(user: { id: string; email: string; passwordHash: string }) {
  if (!(await allowed(`alert-fails:${user.id}`, 1))) return;
  return sendAlert(
    user,
    "Tentatives de connexion à ton compte Spark Idea",
    "Quelqu'un a essayé plusieurs fois de se connecter à ton compte avec un mauvais mot de passe. Par sécurité, cet appareil est bloqué 10 minutes."
  );
}
