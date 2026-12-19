import { db } from "./db";

// Liste des appareils connectés à un compte (Paramètres → Appareils).

export type Device = {
  id: string;
  label: string; // ex. « Safari sur iPhone »
  lastSeenAt: string; // ISO
  current: boolean;
};

export function deviceLabel(ua: string): string {
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "";
  if (browser && os) return `${browser} sur ${os}`;
  return browser || os || "Appareil inconnu";
}

/**
 * Détails d'un appareil pour l'e-mail d'alerte : type, modèle quand le
 * navigateur le donne (Android le donne ; un iPhone ne dit jamais si c'est
 * un 12 ou un 15, Apple le cache), système et version, navigateur et version.
 */
export function deviceDetails(ua: string): { kind: string; model: string; system: string; browser: string } {
  const mobile = /Mobile|iPhone|Android.*Mobile/.test(ua);
  const tablet = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua));
  const kind = tablet ? "Tablette" : mobile ? "Téléphone" : "Ordinateur";

  let model = "";
  let system = "";
  const ios = ua.match(/(?:iPhone|CPU) OS (\d+)[_.](\d+)/);
  const android = ua.match(/Android (\d+(?:\.\d+)?)/);
  const mac = ua.match(/Mac OS X (\d+)[_.](\d+)/);
  const win = ua.match(/Windows NT (\d+\.\d+)/);
  if (/iPhone/.test(ua)) {
    model = "iPhone";
    system = ios ? `iOS ${ios[1]}.${ios[2]}` : "iOS";
  } else if (/iPad/.test(ua)) {
    model = "iPad";
    system = ios ? `iPadOS ${ios[1]}.${ios[2]}` : "iPadOS";
  } else if (android) {
    const m = ua.match(/Android [^;)]*;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?\)/);
    model = m && m[1] !== "K" ? m[1].trim() : "";
    system = `Android ${android[1]}`;
  } else if (mac) {
    model = "Mac";
    system = "macOS";
  } else if (win) {
    model = "PC";
    system = "Windows";
  } else if (/CrOS/.test(ua)) {
    model = "Chromebook";
    system = "ChromeOS";
  } else if (/Linux/.test(ua)) {
    system = "Linux";
  }

  const b =
    ua.match(/(Edg)\/(\d+)/) ||
    ua.match(/(OPR)\/(\d+)/) ||
    ua.match(/(SamsungBrowser)\/(\d+)/) ||
    ua.match(/(Firefox|FxiOS)\/(\d+)/) ||
    ua.match(/(Chrome|CriOS)\/(\d+)/) ||
    ua.match(/Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?(Safari)/);
  const names: Record<string, string> = {
    Edg: "Edge",
    OPR: "Opera",
    SamsungBrowser: "Samsung Internet",
    Firefox: "Firefox",
    FxiOS: "Firefox",
    Chrome: "Chrome",
    CriOS: "Chrome",
  };
  let browser = "";
  if (b) browser = b[2] === "Safari" ? `Safari ${b[1]}` : `${names[b[1]] ?? b[1]} ${b[2]}`;
  return { kind, model, system, browser };
}

/** Appareils encore connectés (30 derniers jours), du plus récent au plus ancien. null si la table manque. */
export async function listDevices(userId: string, currentSid: string): Promise<Device[] | null> {
  try {
    const rows = await db.$queryRaw<{ id: string; userAgent: string | null; lastSeenAt: Date }[]>`
      SELECT "id", "userAgent", "lastSeenAt" FROM "UserSession"
      WHERE "userId" = ${userId} AND "revokedAt" IS NULL
        AND "createdAt" > NOW() - INTERVAL '30 days'
      ORDER BY "lastSeenAt" DESC LIMIT 20`;
    return rows.map((r) => ({
      id: r.id,
      label: deviceLabel(r.userAgent ?? ""),
      lastSeenAt: new Date(r.lastSeenAt).toISOString(),
      current: r.id === currentSid,
    }));
  } catch {
    return null;
  }
}
