// « Ajouter un lien » dans Spark (dès Pro) : le site ouvre une page web
// PUBLIQUE et en garde le texte, pour que Spark puisse s'en servir.
//
// Sécurité : seules les adresses publiques en http(s) sont lues (pas
// d'adresse IP, pas de réseau interne), chaque redirection est revérifiée,
// la lecture est limitée en temps et en taille. Le texte lu est traité comme
// une donnée : Spark a pour consigne de ne suivre aucune instruction qu'il
// contient.

import { promises as dns } from "dns";

const MAX_BYTES = 400_000;
const MAX_CHARS = 8000;
const TIMEOUT_MS = 8000;

function isAllowedUrl(u: URL): boolean {
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return false;
  const host = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host.includes(".")) return false; // localhost, noms internes
  if (/^[\d.]+$/.test(host) || host.includes(":") || host.startsWith("[")) return false; // adresses IP
  if (/(\.local|\.internal|\.localhost|\.lan|\.home|\.corp)$/.test(host)) return false;
  return true;
}

// Adresse privée ou réservée (réseau interne, machine elle-même, cloud).
function isPrivateAddress(ip: string): boolean {
  let a = ip.toLowerCase();
  if (a.startsWith("::ffff:")) a = a.slice(7);
  if (a.includes(":")) {
    return a === "::1" || a === "::" || a.startsWith("fc") || a.startsWith("fd") || a.startsWith("fe8") || a.startsWith("fe9") || a.startsWith("fea") || a.startsWith("feb");
  }
  const p = a.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return true;
  const [x, y] = p;
  return (
    x === 0 ||
    x === 10 ||
    x === 127 ||
    (x === 169 && y === 254) ||
    (x === 172 && y >= 16 && y <= 31) ||
    (x === 192 && y === 168) ||
    (x === 100 && y >= 64 && y <= 127) ||
    x >= 224
  );
}

// Le nom doit pointer vers des adresses publiques uniquement.
async function resolvesPublic(host: string): Promise<boolean> {
  try {
    const addrs = await dns.lookup(host.replace(/\.+$/, ""), { all: true });
    return addrs.length > 0 && addrs.every((r) => !isPrivateAddress(r.address));
  } catch {
    return false;
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = parseInt(h, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    });
}

function htmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, " ").trim().slice(0, 160) : "";
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<(nav|footer|header|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const text = decodeEntities(body)
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, MAX_CHARS);
  return { title, text };
}

export type LinkReadResult = { ok: true; url: string; title: string; text: string } | { ok: false; error: string };

export async function readPublicPage(raw: string): Promise<LinkReadResult> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, error: "Ce lien n'est pas valide." };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    for (let hop = 0; hop < 4; hop++) {
      if (!isAllowedUrl(url) || !(await resolvesPublic(url.hostname))) {
        return { ok: false, error: "Spark ne peut lire que des pages web publiques." };
      }
      const res = await fetch(url.toString(), {
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "SparkIdeaBot/1.0 (lecture d'une page partagée par un utilisateur)", Accept: "text/html,text/plain" },
      });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        if (!next) return { ok: false, error: "Cette page n'a pas pu être lue." };
        url = new URL(next, url);
        continue;
      }
      if (!res.ok) return { ok: false, error: "Cette page n'a pas pu être lue (elle est peut-être privée)." };
      const type = res.headers.get("content-type") ?? "";
      if (!/text\/html|text\/plain|application\/xhtml/i.test(type)) {
        return { ok: false, error: "Spark lit les pages web, pas ce type de fichier." };
      }
      // Lecture plafonnée : on n'aspire jamais une page énorme.
      const reader = res.body?.getReader();
      if (!reader) return { ok: false, error: "Cette page n'a pas pu être lue." };
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        size += value.length;
      }
      try {
        await reader.cancel();
      } catch {
        /* déjà fini */
      }
      const all = new Uint8Array(Math.min(size, MAX_BYTES));
      let offset = 0;
      for (const c of chunks) {
        const part = c.subarray(0, Math.max(0, all.length - offset));
        all.set(part, offset);
        offset += part.length;
        if (offset >= all.length) break;
      }
      const html = new TextDecoder("utf-8", { fatal: false }).decode(all);
      const { title, text } = /text\/plain/i.test(type) ? { title: "", text: html.slice(0, MAX_CHARS) } : htmlToText(html);
      // Le texte ne peut pas « fermer » le bloc qui l'entoure dans la consigne.
      const safe = text.replace(/"{3,}/g, '"');
      if (safe.length < 40) return { ok: false, error: "Cette page ne contient presque pas de texte lisible." };
      return { ok: true, url: url.toString(), title: title.replace(/"{3,}/g, '"'), text: safe };
    }
    return { ok: false, error: "Trop de redirections sur ce lien." };
  } catch {
    return { ok: false, error: "Cette page n'a pas répondu à temps." };
  } finally {
    clearTimeout(timer);
  }
}
