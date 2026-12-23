import crypto from "crypto";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import type { MarketScan } from "@/lib/market-types";

// Clé réservée dans l'enveloppe pour la liste complète de la concurrence
// réelle (lib/competitors.ts). Les ids de fiches sont du type « n1 », pas de
// collision possible.
const MARKET_KEY = "__market";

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

// Version gratuite de la concurrence : les totaux réels de chaque groupe,
// mais UN seul exemple (le dernier de la première liste, donc pas forcément
// le plus proche ni le plus pertinent). Le reste part dans l'enveloppe.
// Concurrence gratuite (23/12, Raphaël) : les NOMBRES réels de chaque groupe
// et 3 vraies entreprises du premier groupe, pour qu'il voie que c'est réel.
// Le reste (noms, adresses, carte) est réservé aux inscrits.
function freeMarket(market: MarketScan): MarketScan {
  return {
    ...market,
    locked: true,
    groups: market.groups.map((g, i) => ({ ...g, items: i === 0 ? g.items.slice(0, 3) : [] })),
  };
}

const COMMENT_SUFFIX = "::comment";
const EXAMPLE_SUFFIX = "::example";
const LINKS_SUFFIX = "::links";

// Accroche du gratuit. Si l'IA n'en a pas écrit (ou en a écrit une qui
// ressemble au détail : étapes numérotées, « Comment… : »), on met une
// phrase fixe : JAMAIS le début du détail (fuite vue au test du 07/12).
const FALLBACK_TEASER: Record<string, string> = {
  todo: "On a détaillé comment faire cette étape, dans le bon ordre, pour ta situation — c'est dans ton plan complet.",
  risk: "On a repéré pourquoi ce point peut te coûter cher, et comment l'éviter — c'est dans ton plan complet.",
  win: "On a trouvé comment tirer parti de cet atout dans ton projet — c'est dans ton plan complet.",
};

function safeTeaser(teaser: string | undefined, type: string): string {
  const t = (teaser || "").trim();
  const looksLikeDetail = /(^|\s)\d{1,2}[).]\s/.test(t) || /^comment\b[^.]*:/i.test(t);
  if (t.length >= 20 && !looksLikeDetail) return t;
  return FALLBACK_TEASER[type] ?? FALLBACK_TEASER.todo;
}

// Plan gratuit (décidé avec Raphaël le 05/12 : « donner envie, pas donner les
// infos »). Chaque fiche ne montre que son titre et une ACCROCHE écrite par
// l'IA, qui dit ce que le plan contient sans rien de directement utilisable.
// Le résumé, le détail (toutes les étapes) et l'exemple concret sont scellés,
// et rendus à l'inscription ou au paiement.
export function redactFreeSchema(
  schema: SchemaResult,
  market: MarketScan | null = null
): { schema: SchemaResult & { market?: MarketScan }; sealed: string | null } {
  const full: SealedDetails = {};
  const nodes = schema.nodes.map((node) => {
    const detail = node.detail || "";
    const stepCount = (detail.match(/(^|\s)\d{1,2}\)\s/g) ?? []).length;
    const teaser = safeTeaser(node.teaser, node.type);
    full[node.id] = detail;
    full[node.id + COMMENT_SUFFIX] = node.comment;
    if (node.example) full[node.id + EXAMPLE_SUFFIX] = node.example;
    const links = node.links ?? [];
    if (links.length > 0) full[node.id + LINKS_SUFFIX] = JSON.stringify(links);
    const { example: _example, links: _links, ...rest } = node;
    return {
      ...rest,
      comment: teaser,
      detail: "",
      locked: true,
      lockedSteps: Math.max(stepCount, 1),
      ...(node.example ? { lockedExample: true } : {}),
      ...(links.length > 0 ? { lockedLinks: links.length } : {}),
    };
  });
  if (market) full[MARKET_KEY] = JSON.stringify(market);
  const sealed = seal(full);
  // Sans clé de chiffrement (SESSION_SECRET absent), on ne verrouille pas :
  // mieux vaut un gratuit trop généreux qu'un client qui perd son plan.
  if (!sealed) {
    return { schema: market ? { ...schema, market } : schema, sealed: null };
  }
  return { schema: { ...schema, nodes, ...(market ? { market: freeMarket(market) } : {}) }, sealed };
}

// À l'inscription ou au paiement : remet le résumé, le détail complet et
// l'exemple de chaque fiche verrouillée. Si l'enveloppe est absente ou
// invalide, on garde les aperçus (et le marquage « verrouillé » est retiré
// pour ne pas bloquer un abonné).
export function restoreFullSchema(schemaData: unknown, sealed: unknown): unknown {
  if (!schemaData || typeof schemaData !== "object") return schemaData;
  const schema = schemaData as SchemaResult;
  if (!Array.isArray(schema.nodes)) return schemaData;
  const details = typeof sealed === "string" && sealed ? unseal(sealed) : null;
  // Concurrence : liste complète si l'enveloppe la contient, sinon on garde la
  // version reçue en retirant le marquage « verrouillé ».
  let market = (schemaData as { market?: MarketScan }).market;
  const sealedMarket = details?.[MARKET_KEY];
  if (typeof sealedMarket === "string") {
    try {
      market = JSON.parse(sealedMarket) as MarketScan;
    } catch {
      // Enveloppe abîmée : on garde la version reçue.
    }
  }
  if (market) market = { ...market, locked: false };
  return {
    ...schema,
    ...(market ? { market } : {}),
    nodes: schema.nodes.map((node) => {
      const {
        locked: _locked,
        lockedSteps: _lockedSteps,
        lockedExample: _lockedExample,
        lockedLinks: _lockedLinks,
        ...rest
      } = node as typeof node & { locked?: boolean; lockedSteps?: number; lockedExample?: boolean; lockedLinks?: number };
      const fullDetail = details?.[node.id];
      const fullComment = details?.[node.id + COMMENT_SUFFIX];
      const fullExample = details?.[node.id + EXAMPLE_SUFFIX];
      let fullLinks: string[] | null = null;
      const sealedLinks = details?.[node.id + LINKS_SUFFIX];
      if (typeof sealedLinks === "string") {
        try {
          const parsed = JSON.parse(sealedLinks);
          if (Array.isArray(parsed)) fullLinks = parsed.filter((l): l is string => typeof l === "string").slice(0, 3);
        } catch {
          // Enveloppe abîmée : la fiche reste sans liens.
        }
      }
      return {
        ...rest,
        ...(typeof fullDetail === "string" && fullDetail ? { detail: fullDetail } : {}),
        ...(typeof fullComment === "string" && fullComment ? { comment: fullComment } : {}),
        ...(typeof fullExample === "string" && fullExample ? { example: fullExample } : {}),
        ...(fullLinks && fullLinks.length > 0 ? { links: fullLinks } : {}),
      };
    }),
  };
}
