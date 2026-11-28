import crypto from "crypto";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// Verrouillage du résultat GRATUIT, côté serveur uniquement.
//
// Le visiteur gratuit reçoit pour chaque fiche : le titre, le « pourquoi »
// (comment) et la PREMIÈRE étape du détail. Le reste du détail n'est jamais
// envoyé en clair : il part dans une « enveloppe scellée » (chiffrée en
// AES-256-GCM avec une clé dérivée de SESSION_SECRET), illisible et
// infalsifiable côté navigateur. À l'inscription (essai) ou au paiement, le
// serveur ouvre l'enveloppe et enregistre le projet COMPLET : le client ne
// perd rien et aucun appel IA supplémentaire n'est nécessaire.

type SealedDetails = Record<string, string>; // id de fiche → détail complet

function key(): Buffer | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return null;
  return crypto.createHash("sha256").update(`spark-redact:${secret}`).digest();
}

function seal(details: SealedDetails): string | null {
  const k = key();
  if (!k) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", k, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(details), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

function unseal(sealed: string): SealedDetails | null {
  const k = key();
  if (!k) return null;
  try {
    const buf = Buffer.from(sealed, "base64url");
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const data = buf.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", k, iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as SealedDetails;
  } catch {
    return null;
  }
}

// Coupe le détail juste avant l'étape « 2) » : on garde l'introduction et la
// première étape. Sans étapes numérotées, on garde ~40 % du texte (180 à 320
// caractères), coupé de préférence à la fin d'une phrase, sinon à la fin
// d'un mot avec « … ».
function teaserOf(detail: string): { teaser: string; hiddenSteps: number } {
  const stepMatches = detail.match(/\s\d{1,2}\)\s/g) ?? [];
  const second = detail.search(/\s2\)\s/);
  if (second > 0) {
    return { teaser: detail.slice(0, second).trim(), hiddenSteps: Math.max(1, stepMatches.length - 1) };
  }
  const target = Math.min(320, Math.max(180, Math.floor(detail.length * 0.4)));
  if (detail.length <= target + 40) return { teaser: detail, hiddenSteps: 0 };
  const sentenceEnd = Math.max(
    detail.lastIndexOf(". ", target + 60),
    detail.lastIndexOf("! ", target + 60),
    detail.lastIndexOf("? ", target + 60)
  );
  if (sentenceEnd >= 100) return { teaser: detail.slice(0, sentenceEnd + 1).trim(), hiddenSteps: 0 };
  const cut = detail.lastIndexOf(" ", target);
  return { teaser: detail.slice(0, cut > 0 ? cut : target).trim() + "…", hiddenSteps: 0 };
}

export function redactFreeSchema(schema: SchemaResult): { schema: SchemaResult; sealed: string | null } {
  const full: SealedDetails = {};
  const nodes = schema.nodes.map((node) => {
    const { teaser, hiddenSteps } = teaserOf(node.detail || "");
    if (teaser === node.detail) return node;
    full[node.id] = node.detail;
    return { ...node, detail: teaser, locked: true, lockedSteps: hiddenSteps };
  });
  const sealed = Object.keys(full).length > 0 ? seal(full) : null;
  // Sans clé de chiffrement (SESSION_SECRET absent), on ne verrouille pas :
  // mieux vaut un gratuit trop généreux qu'un client qui perd son plan.
  if (Object.keys(full).length > 0 && !sealed) return { schema, sealed: null };
  return { schema: { ...schema, nodes }, sealed };
}

// À l'inscription ou au paiement : remet le détail complet dans chaque fiche
// verrouillée. Si l'enveloppe est absente ou invalide, on garde les aperçus
// (et le marquage « verrouillé » est retiré pour ne pas bloquer un abonné).
export function restoreFullSchema(schemaData: unknown, sealed: unknown): unknown {
  if (!schemaData || typeof schemaData !== "object") return schemaData;
  const schema = schemaData as SchemaResult;
  if (!Array.isArray(schema.nodes)) return schemaData;
  const details = typeof sealed === "string" && sealed ? unseal(sealed) : null;
  return {
    ...schema,
    nodes: schema.nodes.map((node) => {
      const { locked: _locked, lockedSteps: _lockedSteps, ...rest } = node as typeof node & {
        locked?: boolean;
        lockedSteps?: number;
      };
      const fullDetail = details?.[node.id];
      return typeof fullDetail === "string" ? { ...rest, detail: fullDetail } : rest;
    }),
  };
}
