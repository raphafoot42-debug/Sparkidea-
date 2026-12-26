"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { DetailSteps, LockedLinksNote, OfficialLinksList, RichText } from "@/components/PlanDetail";
import { useSiteLang } from "@/components/LangProvider";
import { exportSchemaPdf } from "@/components/ExportPdfButton";
import { exportSchemaPng } from "@/components/ExportPngButton";
import { allowedSparkModes, defaultSparkMode, type SparkMode, type TierLevel } from "@/lib/plan-rights";

// ---------------------------------------------------------------------------
// Carte du projet (23/12, validée avec Raphaël sur la démo).
// - Le projet au centre, les étapes À FAIRE autour, les points de vigilance
//   et opportunités accrochés à leur étape. Une étape finie quitte la carte
//   (« Voir ce qui est fait ») et Spark prépare la suivante : la carte suit
//   le projet dans le temps, même une fois l'entreprise lancée.
// - Toucher une carte ouvre une fiche complète (photos, chiffres, comment
//   faire, coût, exemple, erreurs, liens, actions de l'étape). Rien de caché.
// - Spark pose des questions à choix ; le client répond.
// - Barre de conversation : « + » (photo, connecteurs, conversation,
//   partager, PDF, image), choix du modèle, micro, envoi.
// - Fond : la grille de la page d'accueil, qui suit la carte. Thème sombre et
//   clair par les variables CSS ; français ou anglais selon le compte.
// ---------------------------------------------------------------------------

type StepAction = { title: string; done: boolean };

type Props = {
  schema: SchemaResult;
  onSchemaChange?: (schema: SchemaResult) => void;
  // Si présent : chat authentifié, isolé sur CE projet précis.
  ideaId?: string;
  // Sinon : résultat gratuit (/result), sans chat.
  freeMode?: boolean;
  onVoirPlus?: () => void;
  // Place réservée à droite (panneau « Affine ton plan » sur ordinateur).
  rightInset?: number;
  hasRevenue?: boolean;
  tier?: TierLevel;
  canPdf?: boolean;
  language?: string | null;
  actionsByStep?: Record<string, StepAction[]>;
  // Essai gratuit (23/12) : 3 étapes ouvertes, les autres fiches verrouillées
  // (lib/trial-map.ts) ; pas d'« autres versions » (appel IA).
  trial?: boolean;
};

type NodePos = { id: string; x: number; y: number; w: number; h: number };
type SchemaNode = SchemaResult["nodes"][number];

const STEP_W = 214;
const STEP_H = 150;
const SIDE_W = 196;
const SIDE_H = 104;

const TXT = {
  fr: {
    map: "Carte du projet",
    stepsDone: (d: number, t: number) => `${d} étape${d > 1 ? "s" : ""} faite${d > 1 ? "s" : ""} sur ${t}`,
    stepsCount: (t: number) => `${t} étape${t > 1 ? "s" : ""}`,
    seeDone: "Voir ce qui est fait",
    step: "Étape",
    now: "En cours",
    risk: "Point de vigilance",
    win: "Opportunité",
    actions: (d: number, t: number) => `${d}/${t} actions`,
    more: "Voir plus",
    askTitle: "Spark te pose une question",
    other: "Autre réponse",
    later: "Plus tard",
    noted: "Noté. Spark en tient compte.",
    askAgain: "Question de Spark",
    answer: (q: string, a: string) => `Ta question : « ${q} ». Ma réponse : ${a}`,
    placeholder: "Parle de ton projet à Spark…",
    listening: "Je t'écoute…",
    answerPh: "Écris ta réponse à Spark…",
    add: "Ajouter",
    photo: "Photo ou capture",
    photoSub: "Spark la regarde et t'en parle",
    connectors: "Connecteurs",
    connectorsSub: "Gmail, Agenda, Drive · bientôt",
    convo: "Conversation",
    newConvo: "Nouvelle conversation",
    yourMap: "Ta carte",
    share: "Partager",
    pdf: "Télécharger en PDF",
    png: "Enregistrer en image",
    linkCopied: "Lien de partage copié",
    linkReady: "Lien de partage prêt",
    modelTitle: "Modèle de Spark",
    modes: {
      rapide: ["Rapide", "Réponses courtes, consomme peu"],
      standard: ["Standard", "Le bon équilibre"],
      puissant: ["Puissant", "Le plus précis, consomme plus"],
    } as Record<SparkMode, [string, string]>,
    photoReady: "Photo prête à envoyer",
    remove: "Retirer",
    proposal: "Proposition de Spark",
    apply: "Ajouter à ma carte",
    ignore: "Ignorer",
    applied: "Ajouté à ta carte. Tes prochaines actions vont en tenir compte.",
    ignored: "D'accord, je n'ai rien changé.",
    noVoice: "La dictée vocale n'est pas disponible sur ce navigateur.",
    credits: "Photos d'illustration",
    know: "Ce qu'il faut savoir",
    figures: "En chiffres",
    how: "Comment faire",
    cost: "Ce que ça coûte",
    example: "Exemple",
    mistakes: "Les erreurs à éviter",
    stepActions: (d: number, t: number) => `Tes actions pour cette étape · ${d}/${t}`,
    finish: "J'ai fini cette étape",
    talk: "En parler avec Spark",
    versions: "Autres versions",
    talkMsg: (l: string) => `Parlons de cette partie de ma carte : « ${l} ». Par quoi je commence concrètement ?`,
    finished: "Étape terminée",
    nextReady: "Étape terminée. Spark a préparé la suivante.",
    doneTitle: (n: number) => `${n} étape${n > 1 ? "s" : ""} terminée${n > 1 ? "s" : ""}`,
    doneSub: "Elles quittent la carte pour laisser la place à ce qu'il faut faire maintenant.",
    undo: "Remettre à faire",
    altLoading: "Spark prépare 3 autres versions…",
    altPick: "Choisis la version qui te convient",
    advised: "Conseillé",
    keep: "Garder la version actuelle",
    updating: "Mise à jour de ta carte…",
    lockedEx: "Un exemple concret, adapté à ton projet, t'attend dans ton plan complet.",
    trialTag: "Étapes prêtes · Starter",
    trialLockTitle: "Les étapes de cette fiche sont prêtes",
    trialLockText: "Avec un forfait, tu ouvres toutes les fiches : leurs étapes dans l'ordre, leurs chiffres, un exemple et les liens officiels.",
    trialLockCta: "Voir les forfaits",
    lockedTitle: "La suite de cette fiche est déjà prête pour ton projet",
    lockedText: "Débloque ton plan complet avec 4 jours d'essai gratuit, sans carte bancaire.",
    unlock: "Débloquer mon plan complet",
    error: "Ça n'a pas marché, réessaie.",
    zoomIn: "Zoomer",
    zoomOut: "Dézoomer",
    fit: "Recentrer",
    send: "Envoyer",
    mic: "Dicter un message",
    stop: "Arrêter la dictée",
  },
  en: {
    map: "Project map",
    stepsDone: (d: number, t: number) => `${d} of ${t} steps done`,
    stepsCount: (t: number) => `${t} step${t > 1 ? "s" : ""}`,
    seeDone: "See what's done",
    step: "Step",
    now: "Now",
    risk: "Watch out",
    win: "Opportunity",
    actions: (d: number, t: number) => `${d}/${t} actions`,
    more: "See more",
    askTitle: "Spark has a question",
    other: "Other answer",
    later: "Later",
    noted: "Got it. Spark takes it into account.",
    askAgain: "Spark's question",
    answer: (q: string, a: string) => `Your question: "${q}". My answer: ${a}`,
    placeholder: "Talk to Spark about your project…",
    listening: "Listening…",
    answerPh: "Type your answer to Spark…",
    add: "Add",
    photo: "Photo or screenshot",
    photoSub: "Spark looks at it with you",
    connectors: "Connectors",
    connectorsSub: "Gmail, Calendar, Drive · soon",
    convo: "Conversation",
    newConvo: "New conversation",
    yourMap: "Your map",
    share: "Share",
    pdf: "Download as PDF",
    png: "Save as image",
    linkCopied: "Share link copied",
    linkReady: "Share link ready",
    modelTitle: "Spark model",
    modes: {
      rapide: ["Fast", "Short answers, uses little"],
      standard: ["Standard", "The right balance"],
      puissant: ["Powerful", "Most precise, uses more"],
    } as Record<SparkMode, [string, string]>,
    photoReady: "Photo ready to send",
    remove: "Remove",
    proposal: "Spark's suggestion",
    apply: "Add to my map",
    ignore: "Ignore",
    applied: "Added to your map. Your next actions will take it into account.",
    ignored: "Okay, nothing changed.",
    noVoice: "Voice typing isn't available in this browser.",
    credits: "Illustration photos",
    know: "What to know",
    figures: "Key figures",
    how: "How to do it",
    cost: "What it costs",
    example: "Example",
    mistakes: "Mistakes to avoid",
    stepActions: (d: number, t: number) => `Your actions for this step · ${d}/${t}`,
    finish: "I finished this step",
    talk: "Talk with Spark",
    versions: "Other versions",
    talkMsg: (l: string) => `Let's talk about this part of my map: "${l}". Where do I start?`,
    finished: "Step done",
    nextReady: "Step done. Spark prepared the next one.",
    doneTitle: (n: number) => `${n} step${n > 1 ? "s" : ""} done`,
    doneSub: "They leave the map to make room for what to do now.",
    undo: "Mark as not done",
    altLoading: "Spark is preparing 3 other versions…",
    altPick: "Pick the version you prefer",
    advised: "Recommended",
    keep: "Keep the current version",
    updating: "Updating your map…",
    lockedEx: "A concrete example for your project is waiting in your full plan.",
    trialTag: "Steps ready · Starter",
    trialLockTitle: "The steps of this card are ready",
    trialLockText: "With a plan, you open every card: its steps in order, its figures, an example and the official links.",
    trialLockCta: "See plans",
    lockedTitle: "The rest of this card is ready for your project",
    lockedText: "Unlock your full plan with a 4-day free trial, no card needed.",
    unlock: "Unlock my full plan",
    error: "That didn't work, try again.",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Recenter",
    send: "Send",
    mic: "Dictate a message",
    stop: "Stop dictation",
  },
};

// Étapes encore à faire, et les points accrochés à ces étapes.
function visibleNodes(schema: SchemaResult): SchemaNode[] {
  const doneIds = new Set(schema.nodes.filter((n) => n.type === "todo" && n.done).map((n) => n.id));
  return schema.nodes.filter((n) => (n.type === "todo" ? !n.done : !doneIds.has(n.step ?? "")));
}

// Étape à laquelle se rattache chaque piège / opportunité ; à défaut, dans l'ordre.
function sideAttachments(nodes: SchemaNode[]): Map<string, number> {
  const todos = nodes.filter((n) => n.type === "todo");
  const stepIndex = new Map(todos.map((t, i) => [t.id, i]));
  const sides = nodes.filter((n) => n.type !== "todo");
  return new Map(
    sides.map((n, j) => [n.id, todos.length === 0 ? -1 : stepIndex.get(n.step ?? "") ?? Math.min(j, todos.length - 1)])
  );
}

function layoutNodes(nodes: SchemaNode[], narrow: boolean, width = 360): NodePos[] {
  const todos = nodes.filter((n) => n.type === "todo");
  const sides = nodes.filter((n) => n.type !== "todo");
  const attached = sideAttachments(nodes);
  const positions: NodePos[] = [];

  if (narrow) {
    const w = Math.min(300, width - 40);
    positions.push({ id: "center", x: 0, y: 0, w, h: 112 });
    let y = 112 / 2 + 54;
    const place = (n: SchemaNode, x: number, isSide: boolean) => {
      const h = isSide ? SIDE_H : STEP_H;
      positions.push({ id: n.id, x, y: y + h / 2, w: isSide ? Math.min(SIDE_W, w - 30) : Math.min(STEP_W, w - 10), h });
      y += h + 40;
    };
    sides.filter((n) => attached.get(n.id) === -1).forEach((n) => place(n, 0, true));
    todos.forEach((t, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      place(t, side * 34, false);
      sides.filter((n) => attached.get(n.id) === i).forEach((n) => place(n, -side * 40, true));
    });
    return positions;
  }

  positions.push({ id: "center", x: 0, y: 0, w: 250, h: 122 });
  const T = Math.max(1, todos.length);
  const R = 270 + T * 14;
  const R2 = R + 250;
  const angleOf = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / T + (T % 2 === 0 ? Math.PI / T : 0);
  todos.forEach((t, i) => {
    const a = angleOf(i);
    positions.push({ id: t.id, x: Math.cos(a) * R * 1.12, y: Math.sin(a) * R * 0.8, w: STEP_W, h: STEP_H });
  });
  const groups = new Map<number, SchemaNode[]>();
  sides.forEach((n) => {
    const s = attached.get(n.id) ?? -1;
    groups.set(s, [...(groups.get(s) ?? []), n]);
  });
  groups.forEach((list, s) => {
    const base = s >= 0 ? angleOf(s) : Math.PI / 2;
    const radius = s >= 0 ? R2 : 230;
    list.forEach((n, k) => {
      const a = base + (k - (list.length - 1) / 2) * 0.42;
      positions.push({ id: n.id, x: Math.cos(a) * radius * 1.1, y: Math.sin(a) * radius * 0.8, w: SIDE_W, h: SIDE_H });
    });
  });
  return positions;
}

type Link = { from: string; to: string; kind: "step" | "risk" | "win" };

function linksFor(nodes: SchemaNode[], narrow: boolean): Link[] {
  const todos = nodes.filter((n) => n.type === "todo");
  const links: Link[] = todos.map((t, i) => ({ from: narrow && i > 0 ? todos[i - 1].id : "center", to: t.id, kind: "step" }));
  const attached = sideAttachments(nodes);
  nodes.forEach((n) => {
    if (n.type === "todo") return;
    const s = attached.get(n.id) ?? -1;
    links.push({ from: s >= 0 ? todos[s].id : "center", to: n.id, kind: n.type === "risk" ? "risk" : "win" });
  });
  return links;
}

// --- Icônes (monochromes) ---
const I = {
  plus: <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  minus: <path d="M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  fit: <path d="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />,
  mic: (
    <>
      <rect x="5.5" y="1.5" width="5" height="8" rx="2.5" stroke="currentColor" strokeWidth="1.4" fill="none" />
      <path d="M3.2 8.2a4.8 4.8 0 0 0 9.6 0M8 13v2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </>
  ),
  stop: <rect x="3.5" y="3.5" width="9" height="9" rx="1.8" fill="currentColor" />,
  send: <path d="M8 13V3M4 7l4-4 4 4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
  spark: <path d="M8 1.5l1.6 4.9 4.9 1.6-4.9 1.6L8 14.5l-1.6-4.9L1.5 8l4.9-1.6z" fill="currentColor" />,
  chevron: <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />,
  photo: (
    <>
      <rect x="1.5" y="3" width="13" height="10" rx="2" stroke="currentColor" strokeWidth="1.3" fill="none" />
      <circle cx="8" cy="8" r="2.4" stroke="currentColor" strokeWidth="1.3" fill="none" />
    </>
  ),
  plug: <path d="M6 1.5v3M10 1.5v3M4 4.5h8v3a4 4 0 0 1-8 0zM8 11.5v3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" fill="none" />,
  chat: <path d="M2.5 3h11v7.5H7L4 13v-2.5H2.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" fill="none" />,
  share: <path d="M8 10V1.5M5 4.5l3-3 3 3M3 8v5.5h10V8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  pdf: <path d="M8 2v8M5 7l3 3 3-3M3 13.5h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  image: (
    <>
      <rect x="1.5" y="2.5" width="13" height="11" rx="2" stroke="currentColor" strokeWidth="1.3" fill="none" />
      <path d="M2 11l3.5-3.5 3 3 2-2 3.5 3.5" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" fill="none" />
    </>
  ),
  check: <path d="M3.5 8.3l3 3 6-6.5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
};
function Icon({ d, size = 15 }: { d: React.ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      {d}
    </svg>
  );
}

const CSS = `
.mm-card{transition:transform .45s cubic-bezier(.34,1.56,.64,1),opacity .35s ease,border-color .2s,box-shadow .2s}
.mm-card:hover{box-shadow:0 16px 40px rgba(0,0,0,.28),0 0 0 1px rgba(var(--line-rgb),.25)}
.mm-float{animation:mmFloat 5s ease-in-out infinite}
@keyframes mmFloat{0%,100%{margin-top:0}50%{margin-top:-5px}}
.mm-glass{background:rgba(var(--panel-rgb),.88);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid var(--border);box-shadow:0 18px 50px rgba(0,0,0,.28)}
.mm-ib{width:32px;height:32px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-soft);border:1px solid var(--border);background:transparent;cursor:pointer;flex-shrink:0}
.mm-ib:hover{background:var(--surface-subtle)}
.mm-ib:disabled{opacity:.35;cursor:default}
.mm-chip{height:32px;padding:0 10px;border-radius:10px;display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--text-soft);border:1px solid var(--border);background:transparent;cursor:pointer}
.mm-chip:hover{background:var(--surface-subtle)}
.mm-menu{position:absolute;bottom:44px;left:0;min-width:250px;border-radius:16px;padding:6px;z-index:40}
.mm-it{display:flex;gap:10px;align-items:center;width:100%;padding:9px 10px;border-radius:10px;font-size:14px;text-align:left;background:transparent;border:none;color:var(--text);cursor:pointer}
.mm-it:hover{background:var(--surface-subtle)}
.mm-it:disabled{opacity:.45;cursor:default}
.mm-it small{display:block;font-size:12px;color:var(--muted);margin-top:1px}
.mm-it svg{flex-shrink:0;color:var(--text-soft)}
.mm-lbl{font-size:11.5px;color:var(--muted);padding:6px 10px 3px;font-weight:600}
.mm-sep{border:none;border-top:1px solid var(--border);margin:5px 4px}
.mm-opt{font-size:13.5px;padding:7px 12px;border-radius:999px;border:1px solid var(--border);background:var(--surface-subtle);color:var(--text);cursor:pointer;text-align:left}
.mm-opt:hover{border-color:rgba(var(--line-rgb),.5)}
.mm-veil{position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.4);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px}
.mm-sheet{width:min(620px,100%);max-height:88vh;display:flex;flex-direction:column;overflow:hidden;border-radius:26px;background:var(--panel);border:1px solid var(--border);box-shadow:0 30px 80px rgba(0,0,0,.45);animation:mmPop .26s cubic-bezier(.2,.9,.3,1.15)}
@keyframes mmPop{from{transform:scale(.95);opacity:.4}}
.mm-gal{display:grid;grid-template-columns:2fr 1fr;grid-template-rows:1fr 1fr;gap:3px;height:200px;flex-shrink:0}
.mm-gal img{width:100%;height:100%;object-fit:cover;display:block}
.mm-gal img:first-child{grid-row:1/3}
.mm-blk{padding:15px 0;border-bottom:1px solid var(--border)}
.mm-blk:last-child{border-bottom:none}
.mm-h4{font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);font-weight:600;margin-bottom:9px}
.mm-p{font-size:14.5px;line-height:1.6;color:var(--text-soft)}
.mm-figs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.mm-fig{background:var(--surface-subtle);border:1px solid var(--border);border-radius:12px;padding:10px}
.mm-fig b{font-size:18px;display:block;color:var(--text)}
.mm-fig span{font-size:12px;color:var(--muted)}
.mm-ol{list-style:none;counter-reset:s;padding:0;margin:0}
.mm-ol li{counter-increment:s;display:flex;gap:10px;font-size:14.5px;line-height:1.5;color:var(--text-soft);padding:4px 0}
.mm-ol li::before{content:counter(s);flex-shrink:0;width:20px;height:20px;border-radius:50%;background:var(--surface-subtle);border:1px solid var(--border);font-size:11.5px;font-weight:700;display:flex;align-items:center;justify-content:center;color:var(--text);margin-top:1px}
.mm-act{display:flex;gap:10px;align-items:center;padding:9px 0;font-size:14px;color:var(--text-soft)}
.mm-act+.mm-act{border-top:1px solid var(--border)}
.mm-dot{width:18px;height:18px;border-radius:50%;border:1.6px solid var(--border);flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;color:var(--on-accent)}
.mm-act.ok{color:var(--muted);text-decoration:line-through}
.mm-act.ok .mm-dot{background:var(--success);border-color:var(--success)}
.mm-foot{padding:12px 22px 16px;border-top:1px solid var(--border);display:flex;gap:8px;flex-wrap:wrap}
.mm-b{flex:1;border:1px solid var(--border);background:var(--surface-subtle);color:var(--text);border-radius:12px;padding:11px;font-size:14.5px;font-weight:600;white-space:nowrap;cursor:pointer}
.mm-b.main{background:var(--text);color:var(--bg);border-color:var(--text)}
.mm-b:disabled{opacity:.5;cursor:wait}
.mm-link{background:none;border:none;color:var(--muted);font-size:13px;cursor:pointer;padding:6px 0;text-decoration:underline;text-underline-offset:3px}
@media(max-width:700px){
.mm-veil{align-items:flex-end;padding:0}
.mm-sheet{width:100%;max-height:92vh;border-radius:22px 22px 0 0}
.mm-gal{height:160px}
.mm-figs{grid-template-columns:1fr 1fr}
.mm-chip .mm-cl{display:none}
}
`;

export function MindMap({
  schema,
  onSchemaChange,
  ideaId,
  freeMode,
  onVoirPlus,
  hasRevenue,
  rightInset = 0,
  tier = 0,
  canPdf = false,
  language,
  actionsByStep = {},
  trial = false,
}: Props) {
  const siteLang = useSiteLang();
  const lang: "fr" | "en" = (language ?? siteLang) === "fr" ? "fr" : "en";
  const t = TXT[lang];

  const wrapRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [shownIds, setShownIds] = useState<Set<string>>(new Set());
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [attachment, setAttachment] = useState<{ base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; previewUrl: string } | null>(null);
  const [recording, setRecording] = useState(false);
  const [menu, setMenu] = useState<"plus" | "model" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingProposal, setPendingProposal] = useState<{ label: string; comment: string; type: "todo" | "risk" | "opportunity" } | null>(null);
  const [applyingProposal, setApplyingProposal] = useState(false);
  const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [stepBusy, setStepBusy] = useState(false);

  // Modèle choisi (mémorisé sur l'appareil), limité à ce que permet le forfait.
  const allowedModes = allowedSparkModes(tier);
  const [mode, setMode] = useState<SparkMode>(defaultSparkMode(tier));
  useEffect(() => {
    const m = localStorage.getItem("spark_map_mode") as SparkMode | null;
    if (m && allowedModes.includes(m)) setMode(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function flash(text: string) {
    setToast(text);
    window.setTimeout(() => setToast(null), 2200);
  }

  // --- Question de Spark (QCM) ---
  const [question, setQuestion] = useState<{ question: string; options: string[] } | null>(null);
  const [qState, setQState] = useState<"open" | "answered" | "min">("open");

  useEffect(() => {
    if (freeMode || !ideaId) return;
    // Une question par visite au maximum (le serveur limite aussi à 3 par jour).
    const visitKey = `spark_map_q_${ideaId}`;
    const cached = sessionStorage.getItem(visitKey);
    if (cached) {
      try {
        const c = JSON.parse(cached);
        if (c?.question) setQuestion(c.question);
        if (c?.state) setQState(c.state);
      } catch {}
      return;
    }
    sessionStorage.setItem(visitKey, JSON.stringify({ question: null }));
    const askedKey = `spark_map_asked_${ideaId}`;
    let asked: string[] = [];
    try {
      asked = JSON.parse(localStorage.getItem(askedKey) ?? "[]");
    } catch {}
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/carte/question", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ideaId, asked: asked.slice(-10) }),
        });
        const data = await res.json().catch(() => ({}));
        if (data?.question?.question) {
          setQuestion(data.question);
          sessionStorage.setItem(visitKey, JSON.stringify({ question: data.question, state: "open" }));
          localStorage.setItem(askedKey, JSON.stringify([...asked, data.question.question].slice(-10)));
        }
      } catch {
        // Une question manquée ne bloque rien.
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [ideaId, freeMode]);

  function setQ(state: "open" | "answered" | "min") {
    setQState(state);
    if (ideaId) sessionStorage.setItem(`spark_map_q_${ideaId}`, JSON.stringify({ question, state }));
  }

  function answerQuestion(option: string) {
    if (!question) return;
    setQ("answered");
    sendMessage(t.answer(question.question, option));
  }

  // --- Dictée vocale : un appui démarre, un second arrête ---
  function toggleVoice() {
    if (recording) {
      recognitionRef.current?.stop();
      return;
    }
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) {
      setChatError(t.noVoice);
      return;
    }
    const recognition = new Ctor();
    recognition.lang = lang === "en" ? "en-US" : "fr-FR";
    recognition.interimResults = false;
    recognition.continuous = true;
    recognition.onresult = (e: any) => {
      let transcript = "";
      for (let i = e.resultIndex; i < e.results.length; i++) transcript += e.results[i][0].transcript;
      setChatInput((prev) => (prev ? prev + " " + transcript : transcript));
    };
    recognition.onend = () => setRecording(false);
    recognition.onerror = () => setRecording(false);
    recognitionRef.current = recognition;
    setRecording(true);
    recognition.start();
  }

  function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const accepted = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!accepted.includes(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setAttachment({ base64: dataUrl.split(",")[1], mediaType: file.type as any, previewUrl: dataUrl });
    };
    reader.readAsDataURL(file);
  }

  // --- Autres versions d'un point (voir /api/plan/node) ---
  type Alternative = { title: string; label: string; comment: string; detail: string; links?: string[] };
  const [alt, setAlt] = useState<{ nodeId: string; loading: boolean; applying: boolean; error: string | null; options: Alternative[] } | null>(null);

  async function loadAlternatives(nodeId: string) {
    if (!ideaId) return;
    setAlt({ nodeId, loading: true, applying: false, error: null, options: [] });
    try {
      const res = await fetch("/api/plan/node", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "alternatives", ideaId, nodeId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.error);
      setAlt({ nodeId, loading: false, applying: false, error: null, options: data.options ?? [] });
    } catch (err) {
      setAlt({ nodeId, loading: false, applying: false, error: err instanceof Error ? err.message : t.error, options: [] });
    }
  }

  async function applyAlternative(nodeId: string, option: Alternative) {
    if (!ideaId || !alt) return;
    setAlt({ ...alt, applying: true, error: null });
    try {
      const res = await fetch("/api/plan/node", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "replace", ideaId, nodeId, option: { label: option.label, comment: option.comment, detail: option.detail, links: option.links } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.schema) throw new Error(data.error ?? t.error);
      onSchemaChange?.(data.schema);
      setAlt(null);
      setExpandedNodeId(null);
    } catch (err) {
      setAlt({ ...alt, applying: false, error: err instanceof Error ? err.message : t.error });
    }
  }

  // --- Étape finie / remise à faire ---
  async function setStepDone(nodeId: string, done: boolean) {
    if (!ideaId || stepBusy) return;
    setStepBusy(true);
    try {
      const res = await fetch("/api/carte/step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ideaId, nodeId, action: done ? "done" : "undo" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.schema) throw new Error(data.error ?? t.error);
      onSchemaChange?.(data.schema);
      setExpandedNodeId(null);
      if (done) flash(data.added ? t.nextReady : t.finished);
    } catch (err) {
      flash(err instanceof Error ? err.message : t.error);
    } finally {
      setStepBusy(false);
    }
  }

  // --- Menu « + » ---
  async function share() {
    setMenu(null);
    try {
      const res = await fetch("/api/ideas/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ideaId ? { ideaId } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error();
      const url = `${window.location.origin}/share/${data.shareToken}`;
      try {
        await navigator.clipboard.writeText(url);
        flash(t.linkCopied);
      } catch {
        // Safari refuse parfois la copie après un appel réseau : on affiche le lien.
        setChatMessages((m) => [...m, { role: "assistant", text: `${t.linkReady} : ${url}` }]);
      }
    } catch {
      flash(t.error);
    }
  }

  // --- Taille réelle du conteneur ---
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const narrow = viewport.w > 0 && viewport.w < 700;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    function update() {
      const rect = el!.getBoundingClientRect();
      setViewport({ w: rect.width, h: rect.height });
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const dragState = useRef<{ type: "pan" | "node"; id?: string; lastX: number; lastY: number; dist: number } | null>(null);

  const visible = useMemo(() => visibleNodes(schema), [schema]);
  const todosAll = schema.nodes.filter((n) => n.type === "todo");
  const doneTodos = todosAll.filter((n) => n.done);
  const openTodos = visible.filter((n) => n.type === "todo");

  const basePositions = useMemo(() => layoutNodes(visible, narrow, viewport.w), [visible, narrow, viewport.w]);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  useEffect(() => {
    setMoved({});
  }, [schema, narrow]);
  const positions = useMemo(() => basePositions.map((p) => (moved[p.id] ? { ...p, ...moved[p.id] } : p)), [basePositions, moved]);
  const links = useMemo(() => linksFor(visible, narrow), [visible, narrow]);
  const bounds = useMemo(() => {
    const xs = positions.flatMap((p) => [p.x - p.w / 2, p.x + p.w / 2]);
    const ys = positions.flatMap((p) => [p.y - p.h / 2, p.y + p.h / 2]);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys) - 40, maxY: Math.max(...ys) };
  }, [positions]);
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  // On peut bouger la carte, mais jamais la perdre dans le vide.
  const clampPan = useCallback((p: { x: number; y: number }, s: number) => {
    const b = boundsRef.current;
    const m = 160;
    return {
      x: Math.min(-(b.minX - m) * s, Math.max(-(b.maxX + m) * s, p.x)),
      y: Math.min(-(b.minY - m) * s, Math.max(-(b.maxY + m) * s, p.y)),
    };
  }, []);

  const inset = !narrow && viewport.w >= 1000 ? rightInset : 0;
  const fitView = useCallback(() => {
    if (viewport.w === 0) return;
    const b = boundsRef.current;
    const availH = viewport.h - (freeMode ? 190 : 170);
    const s = Math.min(1, Math.max(0.42, Math.min((viewport.w - 40 - inset) / Math.max(1, b.maxX - b.minX), narrow ? 1 : availH / Math.max(1, b.maxY - b.minY))));
    setScale(s);
    if (narrow) {
      setPan(clampPan({ x: -((b.minX + b.maxX) / 2) * s, y: (freeMode ? 80 : 150) - viewport.h / 2 - b.minY * s }, s));
    } else {
      setPan(clampPan({ x: -((b.minX + b.maxX) / 2) * s - inset / 2, y: (freeMode ? 0 : -20) - ((b.minY + b.maxY) / 2) * s }, s));
    }
  }, [viewport.w, viewport.h, inset, narrow, freeMode, clampPan]);
  const fitKey = `${narrow}-${basePositions.length}-${Math.round(viewport.w)}-${Math.round(viewport.h)}-${inset}`;
  useEffect(() => {
    fitView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  function zoomBy(f: number) {
    const next = Math.min(1.4, Math.max(0.42, scale * f));
    setScale(next);
    setPan((p) => clampPan(p, next));
  }

  // Les cartes apparaissent une par une à l'ouverture (une seule fois).
  const revealed = useRef(false);
  useEffect(() => {
    if (revealed.current) {
      setShownIds(new Set(["center", ...schema.nodes.map((n) => n.id)]));
      return;
    }
    revealed.current = true;
    let cancelled = false;
    (async () => {
      setShownIds(new Set(["center"]));
      for (const n of schema.nodes) {
        if (cancelled) return;
        await new Promise((r) => setTimeout(r, 160));
        setShownIds((prev) => new Set(prev).add(n.id));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [schema]);

  // --- Déplacement : glisser le fond déplace la carte, glisser une carte la
  // déplace ; un appui sans glisser ouvre la fiche. ---
  function onPointerDownBg(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("button")) return;
    setMenu(null);
    const card = (e.target as HTMLElement).closest("[data-node]") as HTMLElement | null;
    const id = card?.dataset.id;
    dragState.current = id
      ? { type: "node", id, lastX: e.clientX, lastY: e.clientY, dist: 0 }
      : { type: "pan", lastX: e.clientX, lastY: e.clientY, dist: 0 };
    wrapRef.current?.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const st = dragState.current;
    if (!st) return;
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    dragState.current = { ...st, lastX: e.clientX, lastY: e.clientY, dist: st.dist + Math.abs(dx) + Math.abs(dy) };
    if (st.type === "node" && st.id) {
      const id = st.id;
      setMoved((prev) => {
        const current = prev[id] ?? basePositions.find((p) => p.id === id);
        if (!current) return prev;
        return { ...prev, [id]: { x: current.x + dx / scale, y: current.y + dy / scale } };
      });
      return;
    }
    setPan((p) => clampPan({ x: p.x + dx, y: p.y + dy }, scale));
  }
  function onPointerUp() {
    const st = dragState.current;
    dragState.current = null;
    if (st?.type === "node" && st.id && st.dist < 6) {
      if (st.id === "center") {
        if (doneTodos.length > 0) setShowDone(true);
      } else {
        setExpandedNodeId(st.id);
      }
    }
  }
  function onWheel(e: React.WheelEvent) {
    if (e.ctrlKey) {
      zoomBy(e.deltaY > 0 ? 1 / 1.08 : 1.08);
      return;
    }
    setPan((p) => clampPan({ x: p.x - e.deltaX, y: p.y - e.deltaY }, scale));
  }

  // --- Conversation ---
  async function sendMessage(override?: unknown) {
    const msg = (typeof override === "string" ? override : chatInput).trim();
    if ((!msg && !attachment) || chatBusy || !ideaId) return;
    setChatBusy(true);
    setChatError(null);
    setChatInput("");
    const sentAttachment = attachment;
    setAttachment(null);
    setChatMessages((m) => [...m, { role: "user", text: msg || "(photo)" }]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ideaId,
          message: msg || (lang === "en" ? "Look at this image and help me." : "Regarde cette image et aide-moi."),
          history: chatMessages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
          image: sentAttachment ? { base64: sentAttachment.base64, mediaType: sentAttachment.mediaType } : undefined,
          mode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setChatError(data.error ?? t.error);
      } else {
        if (data.reply) setChatMessages((m) => [...m, { role: "assistant", text: data.reply }]);
        if (data.proposedNode) setPendingProposal(data.proposedNode);
      }
    } catch {
      setChatError(t.error);
    } finally {
      setChatBusy(false);
    }
  }

  async function confirmProposal() {
    if (!pendingProposal || !ideaId) return;
    setApplyingProposal(true);
    try {
      const res = await fetch("/api/chat/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ideaId, node: pendingProposal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setChatError(data.error ?? t.error);
      } else {
        onSchemaChange?.(data.schema);
        setChatMessages((m) => [...m, { role: "assistant", text: t.applied }]);
        setPendingProposal(null);
      }
    } finally {
      setApplyingProposal(false);
    }
  }

  function dismissProposal() {
    setPendingProposal(null);
    setChatMessages((m) => [...m, { role: "assistant", text: t.ignored }]);
  }

  function talkAbout(n: SchemaNode) {
    setExpandedNodeId(null);
    setChatInput(t.talkMsg(n.label));
    window.setTimeout(() => chatInputRef.current?.focus(), 50);
  }

  // Champ qui grandit avec le texte.
  useEffect(() => {
    const el = chatInputRef.current;
    if (!el) return;
    el.style.height = "24px";
    el.style.height = Math.min(120, el.scrollHeight) + "px";
  }, [chatInput]);

  const posMap = new Map(positions.map((p) => [p.id, p]));
  const centerPos = posMap.get("center")!;
  const todoNumber = new Map(openTodos.map((n, i) => [n.id, i + 1]));
  const LINK_COLOR = { step: "rgba(var(--line-rgb), 0.55)", risk: "rgba(var(--warning-rgb), 0.55)", win: "rgba(var(--line2-rgb), 0.55)" } as const;

  function curve(a: NodePos, b: NodePos): string {
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return `M ${a.x} ${a.y} Q ${mx - dy * 0.12} ${my + dx * 0.12} ${b.x} ${b.y}`;
  }

  // Fond : la grille de la page d'accueil, qui suit la carte un peu moins
  // vite qu'elle (effet de profondeur).
  const grid = 50 * (0.7 + scale * 0.3);
  const gridX = viewport.w / 2 + pan.x * 0.6;
  const gridY = viewport.h / 2 + pan.y * 0.6;

  const totalSteps = todosAll.length;
  const pct = totalSteps ? Math.round((doneTodos.length / totalSteps) * 100) : 0;
  const expanded = expandedNodeId ? schema.nodes.find((n) => n.id === expandedNodeId) ?? null : null;
  const showChat = !freeMode && !!ideaId;

  return (
    <div style={{ position: "relative", width: "100%", height: "100vh", overflow: "hidden" }}>
      <style>{CSS}</style>
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          backgroundImage:
            "linear-gradient(rgba(var(--line-rgb), 0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--line2-rgb), 0.07) 1px, transparent 1px)",
          backgroundSize: `${grid}px ${grid}px`,
          backgroundPosition: `${gridX}px ${gridY}px`,
        }}
      />
      <div
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background: "radial-gradient(900px 600px at 50% 45%, rgba(var(--line-rgb), 0.10), rgba(var(--line2-rgb), 0.05) 45%, transparent 70%)",
        }}
      />
      <div
        ref={wrapRef}
        onPointerDown={onPointerDownBg}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (dragState.current = null)}
        onWheel={onWheel}
        style={{ position: "absolute", inset: 0, cursor: "grab", touchAction: "none" }}
      >
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: 0,
            height: 0,
            transformOrigin: "0 0",
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
          }}
        >
          <svg style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, overflow: "visible", pointerEvents: "none" }}>
            {links.map((l) => {
              const a = posMap.get(l.from);
              const b = posMap.get(l.to);
              if (!a || !b) return null;
              return (
                <path
                  key={`${l.from}-${l.to}`}
                  d={curve(a, b)}
                  fill="none"
                  strokeWidth={l.kind === "step" ? 2.4 : 1.8}
                  strokeLinecap="round"
                  strokeDasharray={l.kind === "step" ? undefined : "5 7"}
                  style={{ stroke: LINK_COLOR[l.kind], opacity: shownIds.has(l.to) ? 1 : 0, transition: "opacity 0.45s ease" }}
                />
              );
            })}
          </svg>

          {/* Le projet, au centre */}
          <div
            data-node
            data-id="center"
            style={{
              position: "absolute",
              left: centerPos.x,
              top: centerPos.y,
              width: centerPos.w,
              minHeight: centerPos.h,
              transform: `translate(-50%,-50%) scale(${shownIds.has("center") ? 1 : 0})`,
              transition: "transform 0.45s cubic-bezier(.34,1.56,.64,1)",
              borderRadius: 26,
              background: "linear-gradient(135deg, var(--line), var(--line2))",
              color: "var(--on-accent)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: "14px 18px",
              cursor: doneTodos.length > 0 ? "pointer" : "grab",
              boxShadow: "0 0 50px rgba(var(--line-rgb), 0.3), 0 12px 30px rgba(0,0,0,0.3)",
              userSelect: "none",
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", opacity: 0.75 }}>{t.map}</div>
            <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.2, marginTop: 3 }}>{schema.projectTitle}</div>
            {totalSteps > 0 && (
              <>
                <div style={{ width: "100%", height: 5, borderRadius: 3, background: "rgba(0,0,0,0.18)", overflow: "hidden", marginTop: 10 }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: "var(--on-accent)", borderRadius: 3, transition: "width .6s ease" }} />
                </div>
                <div style={{ fontSize: 11.5, opacity: 0.8, marginTop: 6 }}>
                  {doneTodos.length > 0 ? t.stepsDone(doneTodos.length, totalSteps) : t.stepsCount(totalSteps)}
                </div>
                {doneTodos.length > 0 && (
                  <span style={{ marginTop: 7, fontSize: 11.5, fontWeight: 600, padding: "3px 10px", borderRadius: 999, background: "rgba(255,255,255,0.3)" }}>
                    {t.seeDone}
                  </span>
                )}
              </>
            )}
          </div>

          {visible.map((n) => {
            const pos = posMap.get(n.id);
            if (!pos) return null;
            const shown = shownIds.has(n.id);
            const isTodo = n.type === "todo";
            const num = todoNumber.get(n.id);
            const accent = isTodo ? "var(--line)" : n.type === "risk" ? "var(--warning)" : "var(--line2)";
            const accentRgb = isTodo ? "var(--line-rgb)" : n.type === "risk" ? "var(--warning-rgb)" : "var(--line2-rgb)";
            const acts = actionsByStep[n.id] ?? [];
            const actsDone = acts.filter((a) => a.done).length;
            const photo = n.imageUrl || n.images?.[0];
            const tags = (n.figures ?? []).slice(0, 2);
            return (
              <div key={n.id}>
                {isTodo && tags.length > 0 && shown && (
                  <div
                    className="mm-float"
                    style={{
                      position: "absolute",
                      left: pos.x,
                      top: pos.y - pos.h / 2 - 12,
                      transform: "translate(-50%,-100%)",
                      display: "flex",
                      gap: 5,
                      pointerEvents: "none",
                      animationDelay: `${(num ?? 1) * 0.7}s`,
                    }}
                  >
                    {tags.map((f, i) => (
                      <span
                        key={i}
                        className="mm-glass"
                        style={{ fontSize: 10.5, fontWeight: 600, color: "var(--text-soft)", padding: "2px 8px", borderRadius: 999, whiteSpace: "nowrap", boxShadow: "none" }}
                      >
                        {f.v} {i === 0 ? f.l : ""}
                      </span>
                    ))}
                  </div>
                )}
                <div
                  data-node
                  data-id={n.id}
                  className="mm-card"
                  style={{
                    position: "absolute",
                    left: pos.x,
                    top: pos.y,
                    width: pos.w,
                    height: pos.h,
                    transform: `translate(-50%,-50%) scale(${shown ? 1 : 0.6})`,
                    opacity: shown ? 1 : 0,
                    transition: dragState.current?.id === n.id ? "none" : undefined,
                    borderRadius: 16,
                    border: `1px solid rgba(${accentRgb}, 0.3)`,
                    borderLeft: `3px solid ${accent}`,
                    borderStyle: isTodo ? "solid" : "dashed dashed dashed solid",
                    background: `linear-gradient(160deg, rgba(${accentRgb}, 0.1), rgba(var(--panel-rgb), 0.95) 65%)`,
                    backdropFilter: "blur(6px)",
                    color: "var(--text)",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    cursor: "pointer",
                    userSelect: "none",
                    boxShadow: num === 1 ? `0 12px 30px rgba(0,0,0,0.3), 0 0 0 4px rgba(${accentRgb}, 0.1)` : "0 12px 30px rgba(0,0,0,0.25)",
                  }}
                >
                  {isTodo && (
                    <div
                      style={{
                        height: 54,
                        flexShrink: 0,
                        position: "relative",
                        background: photo
                          ? `url("${photo.replace(/"/g, "%22")}") center/cover`
                          : `linear-gradient(135deg, rgba(var(--line-rgb), 0.25), rgba(var(--line2-rgb), 0.2))`,
                      }}
                    >
                      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 20%, rgba(var(--panel-rgb), 0.95))" }} />
                    </div>
                  )}
                  <div style={{ padding: isTodo ? "0 13px 11px" : "11px 13px", display: "flex", flexDirection: "column", flex: 1, justifyContent: "space-between", minHeight: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      {isTodo && (
                        <span
                          style={{
                            width: 19,
                            height: 19,
                            borderRadius: "50%",
                            background: accent,
                            color: "var(--on-accent)",
                            fontSize: 10.5,
                            fontWeight: 800,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {num}
                        </span>
                      )}
                      <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: accent }}>
                        {isTodo ? t.step : n.type === "risk" ? t.risk : t.win}
                      </span>
                      {num === 1 && (
                        <span style={{ marginLeft: "auto", fontSize: 10, fontWeight: 700, color: "var(--bg)", background: "var(--text)", padding: "1px 7px", borderRadius: 999 }}>
                          {t.now}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 600,
                        lineHeight: 1.35,
                        overflow: "hidden",
                        display: "-webkit-box",
                        WebkitLineClamp: isTodo ? 2 : 3,
                        WebkitBoxOrient: "vertical",
                      }}
                    >
                      {n.label}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "var(--muted)" }}>
                      {isTodo && acts.length > 0 ? (
                        <>
                          <span>{t.actions(actsDone, acts.length)}</span>
                          <span style={{ flex: 1, maxWidth: 70, height: 4, borderRadius: 2, background: "rgba(var(--tint-rgb), 0.1)", overflow: "hidden" }}>
                            <span style={{ display: "block", height: "100%", width: `${(actsDone / acts.length) * 100}%`, background: "var(--text)", borderRadius: 2 }} />
                          </span>
                        </>
                      ) : trial && n.locked ? (
                        <span style={{ fontWeight: 600, border: "1px solid var(--border)", borderRadius: 7, padding: "1px 7px", fontSize: 10.5 }}>{t.trialTag}</span>
                      ) : (
                        <span style={{ color: accent, fontWeight: 600 }}>{t.more}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Zoom */}
      <div className="mm-glass" style={{ position: "absolute", left: 14, bottom: showChat ? 110 : 20, zIndex: 15, display: "flex", flexDirection: "column", borderRadius: 12, overflow: "hidden", boxShadow: "none" }}>
        {[
          { d: I.plus, a: t.zoomIn, f: () => zoomBy(1.2) },
          { d: I.minus, a: t.zoomOut, f: () => zoomBy(1 / 1.2) },
          { d: I.fit, a: t.fit, f: fitView },
        ].map((b, i) => (
          <button
            key={i}
            type="button"
            aria-label={b.a}
            onClick={b.f}
            style={{ width: 34, height: 34, border: "none", borderTop: i ? "1px solid var(--border)" : "none", background: "transparent", color: "var(--text-soft)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <Icon d={b.d} size={14} />
          </button>
        ))}
      </div>

      {/* Question de Spark */}
      {showChat && question && (
        <div
          className="mm-glass"
          onClick={() => qState === "min" && setQ("open")}
          style={{
            position: "absolute",
            top: 16,
            right: narrow ? 12 : 16,
            left: narrow ? 12 : undefined,
            zIndex: 16,
            width: narrow || qState === "min" ? undefined : 330,
            borderRadius: 20,
            padding: qState === "min" ? "9px 13px" : "14px 15px 13px",
            cursor: qState === "min" ? "pointer" : "default",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>
            <span style={{ width: 18, height: 18, borderRadius: "50%", background: "linear-gradient(135deg, var(--line), var(--line2))", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              <Icon d={I.spark} size={9} />
            </span>
            {qState === "min" ? t.askAgain : t.askTitle}
          </div>
          {qState !== "min" && (
            <>
              <div style={{ fontSize: 14.5, lineHeight: 1.45, marginTop: 8, fontWeight: 500 }}>{question.question}</div>
              {qState === "open" ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 11 }}>
                  {question.options.map((o) => (
                    <button key={o} type="button" className="mm-opt" disabled={chatBusy} onClick={() => answerQuestion(o)}>
                      {o}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="mm-opt"
                    style={{ color: "var(--muted)" }}
                    onClick={() => {
                      setQ("min");
                      setChatInput("");
                      chatInputRef.current?.focus();
                    }}
                  >
                    {t.other}
                  </button>
                  <button type="button" className="mm-link" onClick={(e) => { e.stopPropagation(); setQ("min"); }}>
                    {t.later}
                  </button>
                </div>
              ) : (
                <div style={{ fontSize: 13.5, color: "var(--text-soft)", marginTop: 8 }}>
                  {t.noted}{" "}
                  <button type="button" className="mm-link" onClick={(e) => { e.stopPropagation(); setQ("min"); }}>
                    {t.later}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {showChat && (
        <div style={{ position: "absolute", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 30, width: "min(680px, calc(100% - 24px))" }}>
          {/* Messages, juste au-dessus de la barre */}
          {(chatMessages.length > 0 || pendingProposal) && (
            <div className="mm-glass" style={{ marginBottom: 8, borderRadius: 16, maxHeight: "min(360px, 42vh)", overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              {chatMessages.map((m, i) => (
                <div key={i} style={{ textAlign: m.role === "user" ? "right" : "left" }}>
                  <span
                    style={{
                      display: "inline-block",
                      padding: "7px 11px",
                      borderRadius: 12,
                      fontSize: 13.5,
                      lineHeight: 1.6,
                      maxWidth: m.role === "user" ? "85%" : "96%",
                      textAlign: "left",
                      background: m.role === "user" ? "rgba(var(--line-rgb), 0.14)" : "var(--surface-subtle)",
                    }}
                  >
                    {m.role === "assistant" ? <RichText text={m.text} /> : m.text}
                  </span>
                </div>
              ))}
              {chatBusy && <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Spark…</div>}
              {pendingProposal && (
                <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 11, background: "var(--surface-subtle)" }}>
                  <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", marginBottom: 4 }}>{t.proposal}</div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 3 }}>{pendingProposal.label}</div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 10 }}>{pendingProposal.comment}</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={confirmProposal} disabled={applyingProposal} className="btn-primary" style={{ fontSize: 12.5, padding: "6px 12px" }}>
                      {applyingProposal ? "…" : t.apply}
                    </button>
                    <button onClick={dismissProposal} disabled={applyingProposal} className="btn-secondary" style={{ fontSize: 12.5, padding: "6px 12px" }}>
                      {t.ignore}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {attachment && (
            <div className="mm-glass" style={{ marginBottom: 8, borderRadius: 12, padding: 8, display: "inline-flex", alignItems: "center", gap: 8 }}>
              <img src={attachment.previewUrl} alt="" style={{ width: 36, height: 36, objectFit: "cover", borderRadius: 6 }} />
              <span style={{ fontSize: 12, color: "var(--muted)" }}>{t.photoReady}</span>
              <button type="button" className="mm-link" onClick={() => setAttachment(null)}>
                {t.remove}
              </button>
            </div>
          )}
          {chatError && <div style={{ fontSize: 12.5, color: "var(--danger-text)", margin: "0 0 6px 6px" }}>{chatError}</div>}

          <div className="mm-glass" style={{ borderRadius: 22, padding: "10px 10px 8px 14px" }}>
            <textarea
              ref={chatInputRef}
              rows={1}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={recording ? t.listening : qState === "min" && question ? t.answerPh : t.placeholder}
              style={{ width: "100%", resize: "none", background: "none", border: "none", outline: "none", color: "var(--text)", fontFamily: "inherit", fontSize: 15, lineHeight: 1.45, height: 24, maxHeight: 120 }}
            />
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
              <div style={{ position: "relative" }}>
                <button type="button" className="mm-ib" aria-label={t.add} onClick={() => setMenu(menu === "plus" ? null : "plus")}>
                  <Icon d={I.plus} />
                </button>
                {menu === "plus" && (
                  <div className="mm-menu mm-glass">
                    <div className="mm-lbl">{t.add}</div>
                    <button type="button" className="mm-it" onClick={() => { setMenu(null); fileInputRef.current?.click(); }}>
                      <Icon d={I.photo} size={16} />
                      <span>{t.photo}<small>{t.photoSub}</small></span>
                    </button>
                    <button type="button" className="mm-it" disabled>
                      <Icon d={I.plug} size={16} />
                      <span>{t.connectors}<small>{t.connectorsSub}</small></span>
                    </button>
                    <hr className="mm-sep" />
                    <div className="mm-lbl">{t.convo}</div>
                    <button type="button" className="mm-it" onClick={() => { setMenu(null); setChatMessages([]); setPendingProposal(null); setChatError(null); }}>
                      <Icon d={I.chat} size={16} />
                      <span>{t.newConvo}</span>
                    </button>
                    <hr className="mm-sep" />
                    <div className="mm-lbl">{t.yourMap}</div>
                    <button type="button" className="mm-it" onClick={share}>
                      <Icon d={I.share} size={16} />
                      <span>{t.share}</span>
                    </button>
                    {canPdf && (
                      <button type="button" className="mm-it" onClick={() => { setMenu(null); exportSchemaPdf(schema, lang === "en"); }}>
                        <Icon d={I.pdf} size={16} />
                        <span>{t.pdf}</span>
                      </button>
                    )}
                    <button type="button" className="mm-it" onClick={() => { setMenu(null); exportSchemaPng(schema); }}>
                      <Icon d={I.image} size={16} />
                      <span>{t.png}</span>
                    </button>
                  </div>
                )}
                <input ref={fileInputRef} type="file" accept="image/*" onChange={onFileChosen} style={{ display: "none" }} />
              </div>
              {allowedModes.length > 1 && (
                <div style={{ position: "relative" }}>
                  <button type="button" className="mm-chip" onClick={() => setMenu(menu === "model" ? null : "model")}>
                    <Icon d={I.spark} size={13} />
                    <span className="mm-cl">{t.modes[mode][0]}</span>
                    <Icon d={I.chevron} size={10} />
                  </button>
                  {menu === "model" && (
                    <div className="mm-menu mm-glass">
                      <div className="mm-lbl">{t.modelTitle}</div>
                      {allowedModes.map((m) => (
                        <button
                          key={m}
                          type="button"
                          className="mm-it"
                          onClick={() => {
                            setMode(m);
                            localStorage.setItem("spark_map_mode", m);
                            setMenu(null);
                          }}
                        >
                          <span style={{ flex: 1 }}>
                            {t.modes[m][0]}
                            <small>{t.modes[m][1]}</small>
                          </span>
                          {m === mode && <Icon d={I.check} size={14} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <span style={{ flex: 1 }} />
              <button
                type="button"
                className="mm-ib"
                aria-label={recording ? t.stop : t.mic}
                onClick={toggleVoice}
                style={recording ? { background: "var(--text)", color: "var(--bg)", borderColor: "var(--text)" } : undefined}
              >
                <Icon d={recording ? I.stop : I.mic} size={14} />
              </button>
              <button
                type="button"
                className="mm-ib"
                aria-label={t.send}
                onClick={() => sendMessage()}
                disabled={chatBusy || (!chatInput.trim() && !attachment)}
                style={{ background: "var(--text)", color: "var(--bg)", borderColor: "var(--text)" }}
              >
                <Icon d={I.send} size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position: "fixed", top: 20, left: "50%", transform: "translateX(-50%)", zIndex: 90, background: "var(--text)", color: "var(--bg)", padding: "9px 16px", borderRadius: 12, fontSize: 13.5, fontWeight: 500 }}>
          {toast}
        </div>
      )}

      {/* Ce qui est fait */}
      {showDone && (
        <div className="mm-veil" onClick={(e) => e.target === e.currentTarget && setShowDone(false)}>
          <div className="mm-sheet">
            <div style={{ padding: "22px 22px 4px" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>{t.map}</div>
              <h3 style={{ fontSize: 22, lineHeight: 1.3, marginTop: 6 }}>{t.doneTitle(doneTodos.length)}</h3>
              <p className="mm-p" style={{ marginTop: 6 }}>{t.doneSub}</p>
            </div>
            <div style={{ overflowY: "auto", padding: "8px 22px 20px" }}>
              {doneTodos.map((n) => (
                <div key={n.id} className="mm-act ok" style={{ textDecoration: "none" }}>
                  <span className="mm-dot">
                    <Icon d={I.check} size={11} />
                  </span>
                  <span style={{ flex: 1, textDecoration: "line-through" }}>{n.label}</span>
                  {ideaId && (
                    <button type="button" className="mm-link" disabled={stepBusy} onClick={() => setStepDone(n.id, false).then(() => setShowDone(false))}>
                      {t.undo}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* La fiche d'une carte — se ferme en touchant à côté */}
      {expanded && (() => {
        const n = expanded;
        const isTodo = n.type === "todo";
        const photos = n.images && n.images.length > 0 ? n.images : n.imageUrl ? [n.imageUrl] : [];
        const acts = actionsByStep[n.id] ?? [];
        const actsDone = acts.filter((a) => a.done).length;
        const kind = isTodo ? t.step : n.type === "risk" ? t.risk : t.win;
        return (
          <div className="mm-veil" onClick={(e) => e.target === e.currentTarget && (setExpandedNodeId(null), setAlt(null))}>
            <div className="mm-sheet">
              <div style={{ overflowY: "auto", flex: 1 }}>
                {photos.length > 0 && (
                  <>
                    <div className="mm-gal" style={photos.length < 3 ? { gridTemplateColumns: "1fr", gridTemplateRows: "1fr" } : undefined}>
                      {photos.slice(0, photos.length < 3 ? 1 : 3).map((src) => (
                        <img key={src} src={src} alt="" loading="lazy" />
                      ))}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--muted)", padding: "6px 22px 0" }}>
                      {(n.imageCredits && n.imageCredits.length > 0 ? n.imageCredits.slice(0, 3) : [t.credits]).join(" · ")}
                    </div>
                  </>
                )}
                <div style={{ padding: photos.length ? "12px 22px 4px" : "22px 22px 4px" }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>
                    {isTodo && todoNumber.get(n.id) && (
                      <span style={{ width: 19, height: 19, borderRadius: "50%", background: "var(--line)", color: "var(--on-accent)", fontSize: 10.5, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                        {todoNumber.get(n.id)}
                      </span>
                    )}
                    {kind}
                  </div>
                  <h3 style={{ fontSize: 22, lineHeight: 1.3, marginTop: 6 }}>{n.label}</h3>
                  <p className="mm-p" style={{ marginTop: 6, fontSize: 15 }}>{n.comment}</p>
                </div>
                <div style={{ padding: "4px 22px 20px" }}>
                  {n.figures && n.figures.length > 0 && (
                    <div className="mm-blk">
                      <div className="mm-h4">{t.figures}</div>
                      <div className="mm-figs">
                        {n.figures.map((f, i) => (
                          <div key={i} className="mm-fig">
                            <b>{f.v}</b>
                            <span>{f.l}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {n.detail && (
                    <div className="mm-blk">
                      <div className="mm-h4">{t.how}</div>
                      <DetailSteps detail={n.detail} />
                    </div>
                  )}
                  {n.cost && (
                    <div className="mm-blk">
                      <div className="mm-h4">{t.cost}</div>
                      <p className="mm-p">{n.cost}</p>
                    </div>
                  )}
                  {n.example && (
                    <div className="mm-blk">
                      <div className="mm-h4">{t.example}</div>
                      <p className="mm-p" style={{ borderLeft: "2px solid rgba(var(--line-rgb), 0.5)", paddingLeft: 12 }}>{n.example}</p>
                    </div>
                  )}
                  {!n.example && n.lockedExample && (
                    <div className="mm-blk">
                      <div className="mm-h4">{t.example}</div>
                      <p className="mm-p" style={{ color: "var(--muted)" }}>{t.lockedEx}</p>
                    </div>
                  )}
                  {n.mistakes && n.mistakes.length > 0 && (
                    <div className="mm-blk">
                      <div className="mm-h4">{t.mistakes}</div>
                      <ol className="mm-ol">
                        {n.mistakes.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {(!!n.links?.length || !!n.lockedLinks) && (
                    <div className="mm-blk" style={{ paddingTop: 0 }}>
                      <OfficialLinksList ids={n.links} />
                      {!n.links && <LockedLinksNote count={n.lockedLinks} />}
                    </div>
                  )}
                  {acts.length > 0 && (
                    <div className="mm-blk">
                      <div className="mm-h4">{t.stepActions(actsDone, acts.length)}</div>
                      {acts.slice(0, 8).map((a, i) => (
                        <div key={i} className={`mm-act${a.done ? " ok" : ""}`}>
                          <span className="mm-dot">{a.done && <Icon d={I.check} size={11} />}</span>
                          {a.title}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Autres versions de ce point */}
                  {!freeMode && alt && alt.nodeId === n.id && (
                    <div className="mm-blk">
                      <div className="mm-h4">{alt.loading ? t.altLoading : t.altPick}</div>
                      {!alt.loading && alt.options.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                          {alt.options.map((o, i) => (
                            <button
                              key={o.title + i}
                              type="button"
                              disabled={alt.applying}
                              onClick={() => applyAlternative(n.id, o)}
                              style={{
                                all: "unset",
                                cursor: alt.applying ? "wait" : "pointer",
                                padding: "12px 14px",
                                borderRadius: 12,
                                border: i === 0 ? "1px solid rgba(var(--line-rgb), 0.55)" : "1px solid var(--border)",
                                background: i === 0 ? "rgba(var(--line-rgb), 0.07)" : "var(--surface-subtle)",
                              }}
                            >
                              <div style={{ fontSize: 14, fontWeight: 600 }}>
                                {o.title}
                                {i === 0 && (
                                  <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, color: "var(--on-accent)", background: "var(--line)", borderRadius: 999, padding: "1px 7px" }}>
                                    {t.advised}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4, lineHeight: 1.5 }}>{o.comment}</div>
                            </button>
                          ))}
                          <button type="button" className="mm-link" onClick={() => setAlt(null)} style={{ alignSelf: "flex-start" }}>
                            {t.keep}
                          </button>
                        </div>
                      )}
                      {alt.applying && <div className="mm-p" style={{ marginTop: 8 }}>{t.updating}</div>}
                      {alt.error && <div style={{ fontSize: 12.5, color: "var(--danger-text)", marginTop: 8 }}>{alt.error}</div>}
                    </div>
                  )}

                  {/* Résultat gratuit : la suite est réservée (voir lib/redact.ts) */}
                  {trial && n.locked && (
                    <div className="mm-blk">
                      <div className="mm-h4">{t.how}</div>
                      <ol className="mm-ol" aria-hidden style={{ filter: "blur(5px)", userSelect: "none" }}>
                        {(lang === "en"
                          ? ["A first concrete step, tailored to your project", "A second step, with the figures to know", "A third step, with the useful official link"]
                          : ["Première étape concrète, adaptée à ton projet", "Deuxième étape, avec les chiffres à connaître", "Troisième étape, avec le lien officiel utile"]
                        ).map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ol>
                      <div style={{ marginTop: 14, padding: "14px 16px", border: "1px solid var(--border)", borderRadius: 14, background: "var(--surface-subtle)" }}>
                        <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 4 }}>{t.trialLockTitle}</div>
                        <p className="mm-p" style={{ marginBottom: 12 }}>{t.trialLockText}</p>
                        <a href="/pricing" className="btn-primary" style={{ display: "inline-block", textDecoration: "none" }}>
                          {t.trialLockCta}
                        </a>
                      </div>
                    </div>
                  )}
                  {!trial && n.locked && (
                    <div className="mm-blk">
                      <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 6 }}>{t.lockedTitle}</div>
                      <p className="mm-p" style={{ marginBottom: 12 }}>{t.lockedText}</p>
                      {onVoirPlus && (
                        <button type="button" onClick={onVoirPlus} className="btn-primary">
                          {t.unlock}
                        </button>
                      )}
                    </div>
                  )}
                  {!freeMode && !trial && ideaId && !(alt && alt.nodeId === n.id) && (
                    <button type="button" className="mm-link" onClick={() => loadAlternatives(n.id)}>
                      {t.versions}
                    </button>
                  )}
                </div>
              </div>
              {!freeMode && ideaId && (
                <div className="mm-foot">
                  {isTodo && !(trial && n.locked) && (
                    <button type="button" className="mm-b main" disabled={stepBusy} onClick={() => setStepDone(n.id, true)}>
                      {stepBusy ? "…" : t.finish}
                    </button>
                  )}
                  <button type="button" className="mm-b" onClick={() => talkAbout(n)}>
                    {t.talk}
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
