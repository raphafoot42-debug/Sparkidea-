"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { DetailSteps, LockedLinksNote, OfficialLinksList, RichText } from "@/components/PlanDetail";

type Props = {
  schema: SchemaResult;
  onSchemaChange?: (schema: SchemaResult) => void;
  // Si présent : chat authentifié, isolé sur CE projet précis (isolation 
  // stricte gérée côté serveur dans /api/chat). 
  ideaId?: string;
  // Sinon : chat gratuit, sans sauvegarde.
  freeMode?: boolean;
  onVoirPlus?: () => void;
  // Place réservée à droite (panneau « Affine ton plan » sur ordinateur) :
  // la carte se cadre dans l'espace restant pour que rien ne soit caché.
  rightInset?: number;
  // Y a-t-il déjà du revenu réel déclaré (CheckIn) sur ce projet ? Sert à
  // redéclencher UNE FOIS la question d'ouverture du panneau quand ce
  // palier est franchi (avant : la question ne se posait qu'une seule
  // fois pour toujours, jamais réévaluée après un vrai changement de
  // stade du projet).
  hasRevenue?: boolean;
};

type NodePos = { id: string; x: number; y: number; w: number; h: number };

// Carte mentale LIBRE et rangée (retour de Raphaël le 05/12 : « comme avant,
// où on peut tout bouger, mais plus pro et plus propre ») : le projet au
// centre, les étapes numérotées autour dans le sens des aiguilles d'une
// montre, et chaque piège ("risk") ou opportunité ("win") juste au-delà de
// son étape. Toutes les cartes se déplacent librement, les liens suivent.
// Sur téléphone : les étapes en zigzag, chacune suivie de ses pièges.
const STEP_W = 210;
const STEP_H = 108;
const SIDE_W = 196;
const SIDE_H = 100;

type SchemaNode = SchemaResult["nodes"][number];

// Étape à laquelle se rattache chaque piège / opportunité (champ "step" écrit
// par l'IA) ; à défaut, réparti dans l'ordre. -1 = aucune étape dans le plan.
function sideAttachments(schema: SchemaResult): Map<string, number> {
  const todos = schema.nodes.filter((n) => n.type === "todo");
  const stepIndex = new Map(todos.map((t, i) => [t.id, i]));
  const sides = schema.nodes.filter((n) => n.type !== "todo");
  return new Map(
    sides.map((n, j) => [
      n.id,
      todos.length === 0 ? -1 : stepIndex.get(n.step ?? "") ?? Math.min(j, todos.length - 1),
    ])
  );
}

function layoutNodes(schema: SchemaResult, narrow: boolean, width = 360): NodePos[] {
  const todos: SchemaNode[] = schema.nodes.filter((n) => n.type === "todo");
  const sides = schema.nodes.filter((n) => n.type !== "todo");
  const attached = sideAttachments(schema);
  const positions: NodePos[] = [];

  if (narrow) {
    const w = Math.min(300, width - 40);
    positions.push({ id: "center", x: 0, y: 0, w, h: 88 });
    let y = 88 / 2 + 50;
    const place = (n: SchemaNode, x: number, isSide: boolean) => {
      const h = isSide ? SIDE_H : STEP_H;
      positions.push({ id: n.id, x, y: y + h / 2, w: isSide ? Math.min(SIDE_W, w - 30) : Math.min(STEP_W, w - 10), h });
      y += h + 34;
    };
    sides.filter((n) => attached.get(n.id) === -1).forEach((n) => place(n, 0, true));
    todos.forEach((t, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      place(t, side * 38, false);
      sides.filter((n) => attached.get(n.id) === i).forEach((n) => place(n, -side * 44, true));
    });
    return positions;
  }

  positions.push({ id: "center", x: 0, y: 0, w: 240, h: 96 });
  const T = Math.max(1, todos.length);
  const R = 250 + T * 14; // les étapes
  const R2 = R + 245; // leurs pièges et opportunités
  const angleOf = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / T + (T % 2 === 0 ? Math.PI / T : 0);
  todos.forEach((t, i) => {
    const a = angleOf(i);
    positions.push({ id: t.id, x: Math.cos(a) * R, y: Math.sin(a) * R * 0.78, w: STEP_W, h: STEP_H });
  });
  const groups = new Map<number, SchemaNode[]>();
  sides.forEach((n) => {
    const s = attached.get(n.id) ?? -1;
    groups.set(s, [...(groups.get(s) ?? []), n]);
  });
  groups.forEach((list, s) => {
    const base = s >= 0 ? angleOf(s) : Math.PI / 2;
    const radius = s >= 0 ? R2 : 220;
    list.forEach((n, k) => {
      const a = base + (k - (list.length - 1) / 2) * 0.42;
      positions.push({ id: n.id, x: Math.cos(a) * radius, y: Math.sin(a) * radius * 0.78, w: SIDE_W, h: SIDE_H });
    });
  });
  return positions;
}

type Link = { from: string; to: string; kind: "step" | "risk" | "win" };

// Liens : le projet relié à chaque étape (sur téléphone : étape après étape),
// et chaque piège / opportunité relié à son étape.
function linksFor(schema: SchemaResult, narrow: boolean): Link[] {
  const todos = schema.nodes.filter((n) => n.type === "todo");
  const links: Link[] = todos.map((t, i) => ({ from: narrow && i > 0 ? todos[i - 1].id : "center", to: t.id, kind: "step" }));
  const attached = sideAttachments(schema);
  schema.nodes.forEach((n) => {
    if (n.type === "todo") return;
    const s = attached.get(n.id) ?? -1;
    links.push({ from: s >= 0 ? todos[s].id : "center", to: n.id, kind: n.type === "risk" ? "risk" : "win" });
  });
  return links;
}
function MicIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
      <rect x="5.5" y="1.5" width="5" height="8" rx="2.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3.2 8.2a4.8 4.8 0 0 0 9.6 0M8 13v2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
function StopIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 13 13" fill="none">
      <rect x="2" y="2" width="9" height="9" rx="1.5" fill="currentColor" />
    </svg>
  );
}

export function MindMap({ schema, onSchemaChange, ideaId, freeMode, onVoirPlus, hasRevenue, rightInset = 0 }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [shownIds, setShownIds] = useState<Set<string>>(new Set());
  const [aiText, setAiText] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [attachment, setAttachment] = useState<{ base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; previewUrl: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recording, setRecording] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Même mécanisme que l'assistant personnel (QuestChatClient.tsx) — les
  // deux chats doivent se comporter pareil, sinon ça surprend selon celui
  // qu'on utilise. Un appui démarre l'écoute, un second appui sur le même
  // bouton l'arrête explicitement (pas seulement le silence détecté par le
  // navigateur). Le texte reconnu atterrit dans le champ, prêt à envoyer.
  function toggleVoice() {
    if (recording) {
      recognitionRef.current?.stop();
      return;
    }
    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setChatError("La dictée vocale n'est pas disponible sur ce navigateur.");
      return;
    }
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = "fr-FR";
    recognition.interimResults = false;
    recognition.continuous = true;
    recognition.onresult = (e: any) => {
      let transcript = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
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
  const [pendingProposal, setPendingProposal] = useState<{ label: string; comment: string; type: "todo" | "risk" | "opportunity" } | null>(null);
  const [applyingProposal, setApplyingProposal] = useState(false);
  // Verrou de l'essai gratuit (avant compte) : les questions de clarification
  // ont déjà eu lieu AVANT le schéma (voir app/page.tsx + askClarifyingQuestion).
  // Une fois le schéma affiché, le chat est complètement verrouillé — seul
  // "Voir plus" reste possible, comme décidé avec Raphaël.
  const FREE_CHAT_LIMIT = 0;
  const [freeMessageCount, setFreeMessageCount] = useState(0);
  const freeChatLocked = freeMode && freeMessageCount >= FREE_CHAT_LIMIT;
  // Panneau "Voir plus" : détail d'un nœud précis, ouvert sur la même page
  // (pas de changement de route), refermé pour revenir au schéma propre.
  const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null);

  // Tableau de bord : « M'expliquer ce point » (dans le chat) et « Changer ce
  // point » (l'IA propose 3 versions, le client choisit, voir /api/plan/node).
  type Alternative = { title: string; label: string; comment: string; detail: string; links?: string[] };
  const [alt, setAlt] = useState<{ nodeId: string; loading: boolean; applying: boolean; error: string | null; options: Alternative[] } | null>(null);

  function explainNode(n: SchemaResult["nodes"][number]) {
    setExpandedNodeId(null);
    sendMessage(
      `Explique-moi simplement ce point de mon plan : « ${n.label} ». Qu'est-ce que ça veut dire pour mon projet, et par quoi je commence concrètement ?`
    );
  }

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
      if (!res.ok) throw new Error(data.error ?? "Spark n'a pas pu proposer d'options, réessaie.");
      setAlt({ nodeId, loading: false, applying: false, error: null, options: data.options ?? [] });
    } catch (err) {
      setAlt({ nodeId, loading: false, applying: false, error: err instanceof Error ? err.message : "Erreur.", options: [] });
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
      if (!res.ok || !data.schema) throw new Error(data.error ?? "La modification a échoué, réessaie.");
      if (onSchemaChange) onSchemaChange(data.schema);
      setAlt(null);
      setExpandedNodeId(null);
    } catch (err) {
      setAlt({ ...alt, applying: false, error: err instanceof Error ? err.message : "Erreur." });
    }
  }

  // FIX : window n'existe pas côté serveur. Next.js rend les composants
  // "use client" une première fois côté serveur pour le HTML initial, donc
  // toute lecture directe de window.innerWidth/innerHeight dans le JSX
  // (au lieu d'un useEffect) provoque un crash SSR ("window is not defined").
  // On mesure la taille RÉELLE du conteneur de la carte (pas
  // window.innerWidth/innerHeight, qui varie sur mobile à chaque
  // apparition/disparition de la barre d'adresse au scroll, sans que ça
  // corresponde à l'espace réellement occupé par la carte — c'était la
  // cause du bug où les lignes de connexion sautaient ou se
  // désalignaient des nœuds sur téléphone).
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  // Écran étroit (téléphone) : les panneaux flottants se rangent autrement.
  const narrow = viewport.w > 0 && viewport.w < 700;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    function updateViewport() {
      const rect = el!.getBoundingClientRect();
      setViewport({ w: rect.width, h: rect.height });
    }
    updateViewport();
    const observer = new ResizeObserver(updateViewport);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const dragState = useRef<{ type: "pan" | "node"; id?: string; lastX: number; lastY: number } | null>(null);

  // Disposition de base (recalculée quand le plan change ou qu'on passe sur
  // téléphone), plus les cartes que le visiteur a déplacées à la main.
  const basePositions = useMemo(() => layoutNodes(schema, narrow, viewport.w), [schema, narrow, viewport.w]);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  useEffect(() => {
    setMoved({});
  }, [schema, narrow]);
  const positions = useMemo(
    () => basePositions.map((p) => (moved[p.id] ? { ...p, ...moved[p.id] } : p)),
    [basePositions, moved]
  );
  const links = useMemo(() => linksFor(schema, narrow), [schema, narrow]);
  const bounds = useMemo(() => {
    const xs = positions.flatMap((p) => [p.x - p.w / 2, p.x + p.w / 2]);
    const ys = positions.flatMap((p) => [p.y - p.h / 2, p.y + p.h / 2]);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  }, [positions]);
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  // Limites de déplacement : on peut bouger la carte tranquillement, mais
  // jamais la perdre dans le vide (le centre de l'écran reste sur le plan).
  const clampPan = useCallback((p: { x: number; y: number }, s: number) => {
    const b = boundsRef.current;
    const m = 160;
    return {
      x: Math.min(-(b.minX - m) * s, Math.max(-(b.maxX + m) * s, p.x)),
      y: Math.min(-(b.minY - m) * s, Math.max(-(b.maxY + m) * s, p.y)),
    };
  }, []);

  // Cadrage au départ : tout le plan visible, centré (en haut sur téléphone).
  // Sur ordinateur, le panneau d'affinage (à droite) ne doit pas cacher une
  // étape (vu au test du 07/12) : on cadre la carte à sa gauche.
  const inset = !narrow && viewport.w >= 1000 ? rightInset : 0;
  const fitKey = `${narrow}-${basePositions.length}-${Math.round(viewport.w)}-${Math.round(viewport.h)}-${inset}`;
  useEffect(() => {
    if (viewport.w === 0) return;
    const b = boundsRef.current;
    const availH = viewport.h - (freeMode ? 190 : 120);
    const s = Math.min(1, Math.max(0.45, Math.min((viewport.w - 40 - inset) / Math.max(1, b.maxX - b.minX), narrow ? 1 : availH / Math.max(1, b.maxY - b.minY))));
    setScale(s);
    if (narrow) {
      setPan(clampPan({ x: -((b.minX + b.maxX) / 2) * s, y: (freeMode ? 80 : 90) - viewport.h / 2 - b.minY * s }, s));
    } else {
      setPan(clampPan({ x: -((b.minX + b.maxX) / 2) * s - inset / 2, y: (freeMode ? 0 : 10) - ((b.minY + b.maxY) / 2) * s }, s));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  // Construction progressive à l'ouverture (les nœuds apparaissent un par
  // un), puis une VRAIE question de l'IA — avant, ce panneau ne faisait
  // que rejouer les commentaires déjà écrits dans le schéma en effet
  // machine à écrire ("écriture inutile" à raison : ce n'était jamais une
  // vraie question, juste du texte statique déjà visible ailleurs).
  useEffect(() => {
    let cancelled = false;
    async function run() {
      setShownIds(new Set(["center"]));
      await typeText(`J'analyse ${schema.projectTitle}. On commence par le cœur du projet.`, cancelled);
      for (const n of schema.nodes) {
        if (cancelled) return;
        await new Promise((r) => setTimeout(r, 350));
        setShownIds((prev) => new Set(prev).add(n.id));
      }
      if (cancelled || freeMode || !ideaId) return;

      // Une vraie question posée par palier de progression, pas à chaque
      // visite — sinon ça redéclencherait un appel IA payant à chaque
      // ouverture du dashboard, exactement le genre de boucle qu'on a déjà
      // corrigée ailleurs (voir lib/quests.ts). Le drapeau vit dans le
      // navigateur, pas en base : pas besoin de migration pour un simple
      // confort d'accueil, et ça n'a aucune conséquence si ça se
      // redéclenche une fois sur un autre appareil.
      //
      // Le palier fait partie de la clé : avant, le drapeau était posé
      // "pour toujours" dès la toute première question, donc même une fois
      // du revenu réel déclaré, la question ne redemandait jamais rien de
      // stratégique (automatiser, déléguer) — elle ne se posait qu'une
      // fois, au tout début, point final.
      const milestone = hasRevenue ? "has_revenue" : "start";
      const flagKey = `spark_opening_question_${ideaId}_${milestone}`;
      if (localStorage.getItem(flagKey)) return;
      localStorage.setItem(flagKey, "1");

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ideaId,
            message: hasRevenue
              ? "J'ai maintenant du revenu réel sur ce projet. Pose-moi maintenant UNE seule question ciblée sur le prochain palier stratégique (automatiser, déléguer, augmenter ce qui marche déjà)."
              : "Regarde mon schéma et pose-moi maintenant UNE seule question ciblée sur ce qui est encore le plus vague ou le plus important à préciser dans mon projet.",
            history: [],
          }),
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.reply) {
          setAiText(data.reply);
          setChatMessages((m) => [...m, { role: "assistant", text: data.reply }]);
        }
      } catch {
        // Silencieux : une question d'accueil manquée n'est pas bloquante,
        // l'utilisateur peut toujours lancer la conversation lui-même.
      }
    }
    run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schema.projectTitle, hasRevenue]);

  async function typeText(str: string, cancelled: boolean) {
    setAiText("");
    for (let i = 0; i <= str.length; i += 3) {
      if (cancelled) return;
      setAiText(str.slice(0, i));
      await new Promise((r) => setTimeout(r, 20));
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  // --- Déplacement (souris + tactile via Pointer Events) ---
  // Glisser le fond : on déplace le plan. Glisser une carte : on la déplace
  // librement, ses liens suivent.
  function onPointerDownBg(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("button")) return;
    const card = (e.target as HTMLElement).closest("[data-node]") as HTMLElement | null;
    const id = card?.dataset.id;
    dragState.current = id ? { type: "node", id, lastX: e.clientX, lastY: e.clientY } : { type: "pan", lastX: e.clientX, lastY: e.clientY };
    wrapRef.current?.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const st = dragState.current;
    if (!st) return;
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    dragState.current = { ...st, lastX: e.clientX, lastY: e.clientY };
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
    dragState.current = null;
  }
  // Molette : on fait défiler le plan ; Ctrl + molette (ou pincer sur un pavé
  // tactile) : zoom.
  function onWheel(e: React.WheelEvent) {
    if (e.ctrlKey) {
      const next = Math.min(1.4, Math.max(0.45, scale + (e.deltaY > 0 ? -0.08 : 0.08)));
      setScale(next);
      setPan((p) => clampPan(p, next));
      return;
    }
    setPan((p) => clampPan({ x: p.x - e.deltaX, y: p.y - e.deltaY }, scale));
  }

  // --- Chat ---
  // override : texte envoyé directement (ex. « M'expliquer ce point »).
  // Quand la fonction sert de onClick, on reçoit l'événement : on l'ignore.
  async function sendMessage(override?: unknown) {
    const msg = (typeof override === "string" ? override : chatInput).trim();
    if ((!msg && !attachment) || chatBusy) return;
    if (freeChatLocked) {
      setChatError("Ton schéma est prêt. Crée ton compte pour continuer la conversation et le suivi de ton projet.");
      return;
    }
    setChatBusy(true);
    setChatError(null);
    setChatInput("");
    const sentAttachment = attachment;
    setAttachment(null);
    setChatMessages((m) => [...m, { role: "user", text: msg || "(photo jointe)" }]);

    try {
      if (freeMode) {
        const res = await fetch("/api/chat-free", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ schema, message: msg }),
        });
        const data = await res.json();
        if (!res.ok) {
          setChatError(data.error ?? "Erreur.");
        } else {
          setFreeMessageCount((n) => n + 1);
          if (data.reply) {
            setChatMessages((m) => [...m, { role: "assistant", text: data.reply }]);
            setAiText(data.reply);
          }
          if (data.newNode && onSchemaChange) {
            onSchemaChange({ ...schema, nodes: [...schema.nodes, data.newNode] });
          }
        }
      } else if (ideaId) {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ideaId,
            message: msg || "Regarde cette image et aide-moi.",
            // Les 10 derniers messages déjà affichés — sans ça, l'IA ne se
            // souvient de rien d'un message à l'autre, même si elle vient
            // de proposer plusieurs options juste avant.
            history: chatMessages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
            image: sentAttachment ? { base64: sentAttachment.base64, mediaType: sentAttachment.mediaType } : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setChatError(data.error ?? "Erreur.");
        } else {
          if (data.reply) {
            setChatMessages((m) => [...m, { role: "assistant", text: data.reply }]);
            setAiText(data.reply);
          }
          if (data.proposedNode) setPendingProposal(data.proposedNode);
        }
      }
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
      const data = await res.json();
      if (!res.ok) {
        setChatError(data.error ?? "Erreur lors de l'application.");
      } else {
        if (onSchemaChange) onSchemaChange(data.schema);
        setChatMessages((m) => [
          ...m,
          { role: "assistant", text: "Ajouté au schéma. Tes prochaines actions vont en tenir compte." },
        ]);
        setPendingProposal(null);
      }
    } finally {
      setApplyingProposal(false);
    }
  }

  function dismissProposal() {
    setPendingProposal(null);
    setChatMessages((m) => [...m, { role: "assistant", text: "Ok, je n'ai rien changé." }]);
  }

  const posMap = new Map(positions.map((p) => [p.id, p]));
  const centerPos = posMap.get("center")!;
  const todoNumber = new Map(schema.nodes.filter((n) => n.type === "todo").map((n, i) => [n.id, i + 1]));
  const LINK_COLOR = { step: "rgba(var(--line-rgb), 0.6)", risk: "rgba(var(--danger-rgb), 0.55)", win: "rgba(var(--line2-rgb), 0.55)" } as const;

  // Courbe douce entre deux cartes (légèrement arquée, comme une carte mentale).
  function curve(a: NodePos, b: NodePos): string {
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const bend = 0.12;
    return `M ${a.x} ${a.y} Q ${mx - dy * bend} ${my + dx * bend} ${b.x} ${b.y}`;
  }

  return (
    <div style={{ position: "relative", width: "100%", height: "100vh", overflow: "hidden" }}>
      <div
        ref={wrapRef}
        onPointerDown={onPointerDownBg}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        style={{ position: "absolute", inset: 0, cursor: "grab", touchAction: "none" }}
      >
        <div
          ref={mapRef}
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
          {/* Liens courbes, sous les cartes, dans le même repère qu'elles */}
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
                  strokeWidth={l.kind === "step" ? 2.5 : 2}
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
              height: centerPos.h,
              transform: `translate(-50%,-50%) scale(${shownIds.has("center") ? 1 : 0})`,
              transition: dragState.current?.id === "center" ? "none" : "transform 0.45s cubic-bezier(.34,1.56,.64,1)",
              borderRadius: 26,
              background: "linear-gradient(135deg, var(--line), var(--line2))",
              color: "var(--on-accent)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: "10px 18px",
              cursor: "grab",
              boxShadow: "0 0 50px rgba(var(--line-rgb), 0.35), 0 12px 30px rgba(0,0,0,0.35)",
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", opacity: 0.7 }}>
              Ton plan · {todoNumber.size} étape{todoNumber.size > 1 ? "s" : ""}
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.2, marginTop: 3 }}>{schema.projectTitle}</div>
          </div>

          {schema.nodes.map((n) => {
            const pos = posMap.get(n.id);
            if (!pos) return null;
            const shown = shownIds.has(n.id);
            const isTodo = n.type === "todo";
            const theme =
              n.type === "todo"
                ? { tag: "Étape", accent: "var(--line)", soft: "rgba(var(--line-rgb), 0.14)", text: "var(--text)" }
                : n.type === "risk"
                  ? { tag: "⚠ À éviter", accent: "var(--danger)", soft: "rgba(var(--danger-rgb), 0.13)", text: "var(--text)" }
                  : { tag: "✦ Opportunité", accent: "var(--line2)", soft: "rgba(var(--line2-rgb), 0.13)", text: "var(--text)" };
            return (
              <div
                key={n.id}
                data-node
                data-id={n.id}
                style={{
                  position: "absolute",
                  left: pos.x,
                  top: pos.y,
                  width: pos.w,
                  height: pos.h,
                  transform: `translate(-50%,-50%) scale(${shown ? 1 : 0.6})`,
                  opacity: shown ? 1 : 0,
                  transition: dragState.current?.id === n.id ? "none" : "transform 0.45s cubic-bezier(.34,1.56,.64,1), opacity 0.35s ease",
                  borderRadius: 16,
                  border: `1px solid color-mix(in srgb, ${theme.accent} 33%, transparent)`,
                  borderLeft: `3px solid ${theme.accent}`,
                  background: `linear-gradient(160deg, ${theme.soft}, rgba(var(--panel-rgb), 0.94) 70%)`,
                  backdropFilter: "blur(6px)",
                  color: theme.text,
                  padding: "10px 13px 10px 14px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  cursor: "grab",
                  userSelect: "none",
                  boxShadow: "0 12px 30px rgba(0,0,0,0.35)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  {isTodo && (
                    <span
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: "50%",
                        background: theme.accent,
                        color: "var(--on-accent)",
                        fontSize: 11,
                        fontWeight: 800,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {todoNumber.get(n.id)}
                    </span>
                  )}
                  <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: theme.accent }}>
                    {theme.tag}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 13.5,
                    fontWeight: 600,
                    lineHeight: 1.35,
                    overflow: "hidden",
                    display: "-webkit-box",
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: "vertical",
                  }}
                >
                  {n.label}
                </div>
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedNodeId(n.id);
                  }}
                  style={{
                    alignSelf: "flex-start",
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    font: "inherit",
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: theme.accent,
                    cursor: "pointer",
                  }}
                >
                  Voir plus →
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sur la page du plan gratuit (/result), l'affinage se fait dans le
          panneau « Affine ton plan » (RefinePanel) : pas de chat ni de
          panneau IA ici, pour un écran propre. */}
      {!freeMode && (
        <>
      {/* Panneau IA en direct — devient "Question du projet" quand l'IA
          vient de poser une question ciblée (voir la règle dédiée dans
          answerChatMessage) : plutôt qu'un simple commentaire passif à
          lire, un vrai bouton "Répondre" amène directement au champ de
          saisie, pour que ça ressemble à une vraie interview structurée
          du projet plutôt qu'un chat flou où on ne sait pas quoi taper. */}
      <div
        className="panel"
        style={{
          position: "fixed",
          // Sur téléphone (carte étroite), en mode gratuit : sous la pastille « Avis
          // Spark Idea » de /result au lieu de passer dessus, et jamais plus large
          // que l'écran.
          top: freeMode && narrow ? 66 : 16,
          right: 16,
          zIndex: 15,
          width: narrow ? "calc(100vw - 32px)" : 280,
          padding: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--muted)", marginBottom: 8 }}>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: "var(--line)",
              boxShadow: "0 0 8px var(--line)",
            }}
          />
          {aiText.trim().endsWith("?") ? "Question du projet" : "Analyse en direct"}
        </div>
        <div style={{ fontSize: 11, color: "var(--line)", marginBottom: 6, fontWeight: 600 }}>
          Un projet complet = des actions qui rapportent vraiment.
        </div>
        <div style={{ fontSize: 13.5, lineHeight: 1.7, color: "var(--text-soft)", maxHeight: 140, overflowY: "auto" }}>
          {aiText ? <RichText text={aiText} /> : "En cours d'analyse de ton projet..."}
        </div>
        {aiText.trim().endsWith("?") && (
          <button
            onClick={() => chatInputRef.current?.focus()}
            className="btn-primary"
            style={{ width: "100%", marginTop: 10, fontSize: 12.5, padding: "6px 10px" }}
          >
            Répondre →
          </button>
        )}
      </div>

      {/* Historique des messages, juste au-dessus de la barre de saisie */}
      {chatMessages.length > 0 && (
        <div
          className="panel"
          style={{
            position: "fixed",
            bottom: 76,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 15,
            width: "min(560px, calc(100vw - 24px))",
            maxHeight: "min(380px, 45vh)",
            overflowY: "auto",
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {chatMessages.map((m, i) => (
            <div key={i} style={{ textAlign: m.role === "user" ? "right" : "left" }}>
              <span
                style={{
                  display: "inline-block",
                  padding: "7px 11px",
                  borderRadius: 9,
                  fontSize: 13,
                  lineHeight: 1.6,
                  maxWidth: m.role === "user" ? "85%" : "94%",
                  textAlign: "left",
                  background: m.role === "user" ? "rgba(var(--line-rgb), 0.15)" : "var(--surface-subtle)",
                }}
              >
                {m.role === "assistant" ? <RichText text={m.text} /> : m.text}
              </span>
            </div>
          ))}

          {pendingProposal && (
            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: 10,
                background: "var(--surface-subtle)",
              }}
            >
              <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", marginBottom: 4 }}>
                Proposition — {pendingProposal.type === "todo" ? "à faire" : pendingProposal.type === "risk" ? "vigilance" : "opportunité"}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 3 }}>{pendingProposal.label}</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>{pendingProposal.comment}</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={confirmProposal} disabled={applyingProposal} className="btn-primary" style={{ fontSize: 12, padding: "5px 12px" }}>
                  {applyingProposal ? "..." : "Appliquer"}
                </button>
                <button onClick={dismissProposal} disabled={applyingProposal} className="btn-secondary" style={{ fontSize: 12, padding: "5px 12px" }}>
                  Ignorer
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Aperçu de la photo jointe, juste au-dessus de la barre de chat */}
      {attachment && (
        <div
          className="panel"
          style={{
            position: "fixed",
            bottom: 76,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 15,
            padding: 8,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <img src={attachment.previewUrl} alt="Aperçu" style={{ width: 36, height: 36, objectFit: "cover", borderRadius: 6 }} />
          <span style={{ fontSize: 11.5, color: "var(--muted)" }}>Photo prête à envoyer</span>
          <button onClick={() => setAttachment(null)} style={{ background: "transparent", border: "none", color: "var(--danger)", cursor: "pointer", fontSize: 11.5 }}>
            Retirer
          </button>
        </div>
      )}

      {/* Barre de chat */}
      <div
        className="panel"
        style={{
          position: "fixed",
          bottom: 20,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 15,
          width: "min(560px, calc(100vw - 24px))",
          padding: 6,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        {!freeMode && (
          <>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary"
              aria-label="Joindre une photo"
              style={{ width: 30, height: 30, padding: 0, borderRadius: 8, flexShrink: 0 }}
            >
              +
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" onChange={onFileChosen} style={{ display: "none" }} />
          </>
        )}
        <input
          ref={chatInputRef}
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && sendMessage()}
          disabled={freeChatLocked}
          placeholder={recording ? "Je t'écoute..." : freeChatLocked ? "Crée ton compte pour continuer →" : "Parle à Spark de ton projet..."}
          style={{
            flex: 1,
            minWidth: 0,
            background: "transparent",
            border: "none",
            outline: "none",
            color: freeChatLocked ? "var(--muted)" : "var(--text)",
            fontSize: 13,
            paddingLeft: 10,
          }}
        />
        {!freeMode && (
          <button
            onClick={toggleVoice}
            aria-label={recording ? "Arrêter l'enregistrement" : "Dicter un message"}
            style={{
              width: 30,
              height: 30,
              flexShrink: 0,
              borderRadius: "50%",
              border: recording ? "1px solid var(--danger)" : "1px solid var(--border)",
              background: recording ? "rgba(var(--danger-rgb), 0.12)" : "transparent",
              color: recording ? "var(--danger)" : "var(--muted)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {recording ? <StopIcon /> : <MicIcon />}
          </button>
        )}
        <button onClick={sendMessage} disabled={chatBusy || freeChatLocked} className="btn-secondary" style={{ borderRadius: 11 }}>
          {chatBusy ? "..." : "→"}
        </button>
        {freeMode && onVoirPlus && (
          <button
            onClick={onVoirPlus}
            className="btn-primary"
            style={{
              whiteSpace: "nowrap",
              boxShadow: freeChatLocked ? "0 0 0 2px rgba(var(--line-rgb), 0.5)" : undefined,
            }}
          >
            Voir plus →
          </button>
        )}
      </div>

      {chatError && (
        <div
          className="error-text"
          style={{ position: "fixed", bottom: 80, left: "50%", transform: "translateX(-50%)", zIndex: 15 }}
        >
          {chatError}
        </div>
      )}
        </>
      )}

      {/* Panneau "Voir plus" — reste sur la même page, ne navigue jamais ailleurs */}
      {expandedNodeId && (() => {
        const n = schema.nodes.find((node) => node.id === expandedNodeId);
        if (!n) return null;
        return (
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 60,
              background: "var(--overlay)",
              backdropFilter: "blur(6px)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              overflowY: "auto",
              padding: "24px 20px 60px",
            }}
          >
            <div style={{ width: "100%", maxWidth: 640 }}>
              <button
                onClick={() => setExpandedNodeId(null)}
                className="btn-secondary"
                style={{ marginBottom: 22 }}
              >
                ← Retour au schéma
              </button>

              <div
                style={{
                  display: "block",
                  fontSize: 10.5,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  color: "var(--muted)",
                  marginBottom: 8,
                }}
              >
                {n.type === "todo" ? "À faire" : n.type === "risk" ? "Point de vigilance" : "Opportunité"}
              </div>
              <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 18, lineHeight: 1.3 }}>
                {n.label}
              </h2>

              {/* Tableau de bord : comprendre ou changer ce point avec l'IA. */}
              {!freeMode && ideaId && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
                  <button type="button" className="btn-secondary" onClick={() => explainNode(n)} style={{ fontSize: 13 }}>
                    💬 M&apos;expliquer ce point
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => loadAlternatives(n.id)}
                    disabled={alt?.nodeId === n.id && (alt.loading || alt.applying)}
                    style={{ fontSize: 13 }}
                  >
                    ✏️ Changer ce point
                  </button>
                </div>
              )}

              {!freeMode && alt && alt.nodeId === n.id && (
                <div className="panel" style={{ padding: "16px 18px", marginBottom: 20, borderColor: "rgba(var(--line-rgb), 0.4)" }}>
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 10 }}>
                    {alt.loading ? "Spark prépare 3 autres versions de ce point…" : "Choisis la version qui te convient"}
                  </div>
                  {alt.loading && (
                    <div style={{ height: 4, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.08)", overflow: "hidden", position: "relative" }}>
                      <div style={{ position: "absolute", top: 0, bottom: 0, width: "35%", borderRadius: 999, background: "linear-gradient(90deg, var(--line), var(--line2))", animation: "spark-indeterminate 1.3s ease-in-out infinite" }} />
                      <style>{`@keyframes spark-indeterminate { 0% { left: -35%; } 100% { left: 100%; } }`}</style>
                    </div>
                  )}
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
                            background: i === 0 ? "rgba(var(--line-rgb), 0.07)" : "rgba(var(--tint-rgb), 0.03)",
                          }}
                        >
                          <div style={{ fontSize: 14, fontWeight: 600 }}>
                            {o.title}
                            {i === 0 && (
                              <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, color: "var(--on-accent)", background: "var(--line)", borderRadius: 999, padding: "1px 7px" }}>
                                Conseillé
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4, lineHeight: 1.5 }}>{o.comment}</div>
                        </button>
                      ))}
                      <button type="button" className="btn-secondary" onClick={() => setAlt(null)} style={{ alignSelf: "flex-start", fontSize: 12.5 }}>
                        Garder la version actuelle
                      </button>
                    </div>
                  )}
                  {alt.applying && <div style={{ fontSize: 12.5, color: "var(--text-soft)", marginTop: 10 }}>Mise à jour de ton plan…</div>}
                  {alt.error && <div style={{ fontSize: 12.5, color: "var(--danger-text)", marginTop: 10 }}>{alt.error}</div>}
                </div>
              )}
              {/* Photos d'exemple (banque d'images Pexels) : pour se projeter,
                  sans rien dévoiler du « comment faire » ni des prix. */}
              {(() => {
                const photos = n.images && n.images.length > 0 ? n.images : n.imageUrl ? [n.imageUrl] : [];
                if (photos.length === 0) return null;
                return (
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
                      Exemples en photo
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(photos.length, 3)}, 1fr)`, gap: 8 }}>
                      {photos.slice(0, 3).map((src) => (
                        <img
                          key={src}
                          src={src}
                          alt={`Exemple : ${n.label}`}
                          loading="lazy"
                          style={{ width: "100%", height: photos.length === 1 ? 240 : 130, objectFit: "cover", borderRadius: 10 }}
                        />
                      ))}
                    </div>
                    <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 6, lineHeight: 1.5 }}>
                      {(n.imageCredits && n.imageCredits.length > 0 ? n.imageCredits.slice(0, 3) : ["Photos d'illustration"]).join(" · ")}
                    </div>
                  </div>
                );
              })()}
              {n.detail ? (
                <DetailSteps detail={n.detail} />
              ) : (
                <p style={{ fontSize: 15, lineHeight: 1.8, color: "var(--text-soft)", whiteSpace: "pre-line" }}>{n.comment}</p>
              )}

              {/* Exemple concret (illustratif, sans nom ni chiffre inventé). */}
              {n.example && (
                <div
                  style={{
                    marginTop: 16,
                    padding: "12px 14px",
                    borderRadius: 12,
                    background: "rgba(var(--tint-rgb), 0.04)",
                    borderLeft: "3px solid var(--line)",
                  }}
                >
                  <div style={{ fontSize: 11, color: "var(--line)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>
                    Exemple concret
                  </div>
                  <div style={{ fontSize: 14, lineHeight: 1.6, color: "var(--text-soft)" }}>{n.example}</div>
                </div>
              )}
              {/* Plan gratuit : l'exemple existe mais reste verrouillé. */}
              {!n.example && n.lockedExample && (
                <div
                  style={{
                    marginTop: 16,
                    padding: "12px 14px",
                    borderRadius: 12,
                    background: "rgba(var(--tint-rgb), 0.03)",
                    borderLeft: "3px solid var(--line)",
                  }}
                >
                  <div style={{ fontSize: 11, color: "var(--line)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>
                    🔒 Exemple concret
                  </div>
                  <div style={{ fontSize: 14, lineHeight: 1.6, color: "var(--muted)" }}>
                    Un exemple concret, adapté à ton projet, t&apos;attend dans ton plan complet.
                  </div>
                </div>
              )}

              {/* Liens officiels (liste vérifiée) ; verrouillés dans le gratuit. */}
              <OfficialLinksList ids={n.links} />
              {!n.links && <LockedLinksNote count={n.lockedLinks} />}

              {/* Fiche verrouillée (résultat gratuit, voir lib/redact.ts) : la
                  suite existe déjà, elle est scellée côté serveur et sera
                  débloquée à l'inscription — on le montre clairement. */}
              {n.locked && (
                <div
                  className="panel"
                  style={{
                    marginTop: 22,
                    padding: "18px 20px",
                    borderColor: "rgba(var(--line-rgb), 0.4)",
                    background: "linear-gradient(180deg, rgba(var(--line-rgb), 0.06), rgba(var(--line2-rgb), 0.06))",
                  }}
                >
                  <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 6 }}>
                    🔒 {n.lockedSteps && n.lockedSteps > 0
                      ? `${n.lockedSteps} étape${n.lockedSteps > 1 ? "s" : ""} concrète${n.lockedSteps > 1 ? "s" : ""} déjà prête${n.lockedSteps > 1 ? "s" : ""} pour ton projet`
                      : "La suite de cette fiche est déjà prête pour ton projet"}
                  </div>
                  <div style={{ fontSize: 13.5, color: "var(--text-soft)", lineHeight: 1.6, marginBottom: 14 }}>
                    {n.type === "risk"
                      ? "Le détail de ce piège pour ton projet, et comment l'éviter pas à pas, est déjà prêt."
                      : n.type === "win"
                        ? "Comment saisir cette opportunité, concrètement et dans l'ordre, est déjà prêt pour toi."
                        : "Quoi faire exactement, dans quel ordre et comment : tout est déjà prêt pour cette étape."}{" "}
                    Débloque ton plan complet avec 4 jours d&apos;essai gratuit, sans carte bancaire.
                  </div>
                  {onVoirPlus && (
                    <button type="button" onClick={onVoirPlus} className="btn-primary">
                      Débloquer mon plan complet →
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
