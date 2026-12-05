"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SchemaResult } from "@/lib/ai/schema-generator";

type Props = {
  schema: SchemaResult;
  onSchemaChange?: (schema: SchemaResult) => void;
  // Si présent : chat authentifié, isolé sur CE projet précis (isolation 
  // stricte gérée côté serveur dans /api/chat). 
  ideaId?: string;
  // Sinon : chat gratuit, sans sauvegarde.
  freeMode?: boolean;
  onVoirPlus?: () => void;
  // Y a-t-il déjà du revenu réel déclaré (CheckIn) sur ce projet ? Sert à
  // redéclencher UNE FOIS la question d'ouverture du panneau quand ce
  // palier est franchi (avant : la question ne se posait qu'une seule
  // fois pour toujours, jamais réévaluée après un vrai changement de
  // stade du projet).
  hasRevenue?: boolean;
};

type NodePos = { id: string; x: number; y: number; w: number; h: number };

// Schéma rangé EN ÉTAPES (décidé avec Raphaël le 05/12) : le titre en haut,
// les étapes ("todo") numérotées dans l'ordre réel et reliées entre elles, et
// à côté de chaque étape ses pièges ("risk", à droite) et ses opportunités
// ("win", à gauche). Sur téléphone : une seule colonne, chaque étape suivie de
// ses pièges et opportunités. Les positions sont celles du CENTRE des cartes.
const STEP_W = 250;
const SIDE_W = 230;
const CARD_H = 118;
const SIDE_X = STEP_W / 2 + 60 + SIDE_W / 2;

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
  const todos = schema.nodes.filter((n) => n.type === "todo");
  const sides = schema.nodes.filter((n) => n.type !== "todo");
  const attached = sideAttachments(schema);
  const positions: NodePos[] = [];

  if (narrow) {
    const w = Math.max(240, Math.min(340, width - 32));
    let y = 0;
    positions.push({ id: "center", x: 0, y: 0, w, h: 96 });
    y = 96 / 2 + 36;
    const placeSides = (s: number) => {
      sides.forEach((n) => {
        if (attached.get(n.id) !== s) return;
        positions.push({ id: n.id, x: 14, y: y + CARD_H / 2, w: w - 28, h: CARD_H });
        y += CARD_H + 16;
      });
    };
    placeSides(-1);
    todos.forEach((t, i) => {
      positions.push({ id: t.id, x: 0, y: y + CARD_H / 2, w, h: CARD_H });
      y += CARD_H + 20;
      placeSides(i);
    });
    return positions;
  }

  positions.push({ id: "center", x: 0, y: 0, w: 320, h: 100 });
  let y = 100 / 2 + 70;
  const rows: { step: SchemaNode | null; s: number }[] =
    todos.length > 0 ? todos.map((t, i) => ({ step: t, s: i })) : [{ step: null, s: -1 }];
  for (const row of rows) {
    const right = sides.filter((n) => n.type === "risk" && attached.get(n.id) === row.s);
    const left = sides.filter((n) => n.type !== "risk" && attached.get(n.id) === row.s);
    const lines = Math.max(1, right.length, left.length);
    if (row.step) positions.push({ id: row.step.id, x: 0, y: y + CARD_H / 2, w: STEP_W, h: CARD_H });
    right.forEach((n, k) => positions.push({ id: n.id, x: SIDE_X, y: y + CARD_H / 2 + k * (CARD_H + 16), w: SIDE_W, h: CARD_H }));
    left.forEach((n, k) => positions.push({ id: n.id, x: -SIDE_X, y: y + CARD_H / 2 + k * (CARD_H + 16), w: SIDE_W, h: CARD_H }));
    y += lines * (CARD_H + 16) - 16 + 56;
  }
  return positions;
}

type Edge = { to: string; x1: number; y1: number; x2: number; y2: number; kind: "step" | "risk" | "win" };

// Liens : titre → étape 1 → étape 2 → … (trait plein), et chaque piège /
// opportunité relié à son étape (pointillés).
function edgesFor(schema: SchemaResult, positions: NodePos[], narrow: boolean): Edge[] {
  const pos = new Map(positions.map((p) => [p.id, p]));
  const edges: Edge[] = [];
  if (narrow) {
    // Une colonne : chaque carte reliée à la précédente.
    for (let i = 1; i < positions.length; i++) {
      const a = positions[i - 1];
      const b = positions[i];
      const node = schema.nodes.find((n) => n.id === b.id);
      edges.push({ to: b.id, x1: a.x, y1: a.y + a.h / 2, x2: b.x, y2: b.y - b.h / 2, kind: node && node.type !== "todo" ? (node.type === "risk" ? "risk" : "win") : "step" });
    }
    return edges;
  }
  const todos = schema.nodes.filter((n) => n.type === "todo");
  let prev = pos.get("center");
  for (const t of todos) {
    const p = pos.get(t.id);
    if (prev && p) edges.push({ to: t.id, x1: prev.x, y1: prev.y + prev.h / 2, x2: p.x, y2: p.y - p.h / 2, kind: "step" });
    if (p) prev = p;
  }
  const attached = sideAttachments(schema);
  for (const n of schema.nodes) {
    if (n.type === "todo") continue;
    const p = pos.get(n.id);
    const s = attached.get(n.id) ?? -1;
    const anchor = s >= 0 ? pos.get(todos[s]?.id ?? "") : pos.get("center");
    if (!p || !anchor) continue;
    const toRight = p.x > anchor.x;
    edges.push({
      to: n.id,
      x1: anchor.x + (toRight ? anchor.w / 2 : -anchor.w / 2),
      y1: anchor.y,
      x2: p.x + (toRight ? -p.w / 2 : p.w / 2),
      y2: p.y,
      kind: n.type === "risk" ? "risk" : "win",
    });
  }
  return edges;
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

export function MindMap({ schema, onSchemaChange, ideaId, freeMode, onVoirPlus, hasRevenue }: Props) {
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

  const dragState = useRef<{ lastX: number; lastY: number } | null>(null);

  // Positions recalculées quand le plan change (affinage, nœud ajouté par le
  // chat) ou quand on passe d'un grand écran à un téléphone.
  const positions = useMemo(() => layoutNodes(schema, narrow, viewport.w), [schema, narrow, viewport.w]);
  const edges = useMemo(() => edgesFor(schema, positions, narrow), [schema, positions, narrow]);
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

  // Cadrage au départ : tout le plan tient en largeur, le titre en haut.
  const fitKey = `${narrow}-${positions.length}-${Math.round(viewport.w)}-${Math.round(viewport.h)}`;
  useEffect(() => {
    if (viewport.w === 0) return;
    const b = boundsRef.current;
    const s = Math.min(1, Math.max(0.5, (viewport.w - 48) / Math.max(1, b.maxX - b.minX)));
    const top = freeMode ? (narrow ? 132 : 100) : 90;
    setScale(s);
    setPan(clampPan({ x: -((b.minX + b.maxX) / 2) * s, y: top - viewport.h / 2 - b.minY * s }, s));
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
  // On fait glisser le plan ; les cartes ne se déplacent plus une par une
  // (le plan reste rangé en étapes).
  function onPointerDownBg(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("button")) return;
    dragState.current = { lastX: e.clientX, lastY: e.clientY };
    wrapRef.current?.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const st = dragState.current;
    if (!st) return;
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    dragState.current = { lastX: e.clientX, lastY: e.clientY };
    setPan((p) => clampPan({ x: p.x + dx, y: p.y + dy }, scale));
  }
  function onPointerUp() {
    dragState.current = null;
  }
  // Molette : on fait défiler le plan (plus naturel pour des étapes) ;
  // Ctrl + molette (ou pincer sur un pavé tactile) : zoom.
  function onWheel(e: React.WheelEvent) {
    if (e.ctrlKey) {
      const next = Math.min(1.4, Math.max(0.5, scale + (e.deltaY > 0 ? -0.08 : 0.08)));
      setScale(next);
      setPan((p) => clampPan(p, next));
      return;
    }
    setPan((p) => clampPan({ x: p.x - e.deltaX, y: p.y - e.deltaY }, scale));
  }

  // --- Chat ---
  async function sendMessage() {
    const msg = chatInput.trim();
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
          { role: "assistant", text: "Ajouté au schéma. Tes prochaines quêtes vont en tenir compte." },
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
  const EDGE_COLOR = { step: "rgba(34,211,238,0.55)", risk: "rgba(244,114,182,0.6)", win: "rgba(168,85,247,0.6)" } as const;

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
          {/* Liens entre les cartes, dans le même repère que les cartes */}
          <svg style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, overflow: "visible", pointerEvents: "none" }}>
            {edges.map((e) => (
              <line
                key={`${e.to}-${e.kind}`}
                x1={e.x1}
                y1={e.y1}
                x2={e.x2}
                y2={e.y2}
                stroke={EDGE_COLOR[e.kind]}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray={e.kind === "step" ? undefined : "6 7"}
                style={{ opacity: shownIds.has(e.to) ? 1 : 0, transition: "opacity 0.4s ease" }}
              />
            ))}
          </svg>

          {/* Titre du projet */}
          <div
            data-node
            style={{
              position: "absolute",
              left: centerPos.x,
              top: centerPos.y,
              width: centerPos.w,
              height: centerPos.h,
              transform: `translate(-50%,-50%) scale(${shownIds.has("center") ? 1 : 0})`,
              transition: "transform 0.45s cubic-bezier(.34,1.56,.64,1)",
              borderRadius: 20,
              background: "linear-gradient(135deg, #22d3ee, #a855f7)",
              color: "#05070a",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: "10px 18px",
              boxShadow: "0 0 40px rgba(34,211,238,0.3)",
            }}
          >
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", opacity: 0.75 }}>
              Ton plan en {todoNumber.size} étape{todoNumber.size > 1 ? "s" : ""}
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2, marginTop: 2 }}>{schema.projectTitle}</div>
          </div>

          {schema.nodes.map((n) => {
            const pos = posMap.get(n.id);
            if (!pos) return null;
            const shown = shownIds.has(n.id);
            const theme =
              n.type === "todo"
                ? { tag: `Étape ${todoNumber.get(n.id) ?? ""}`, accent: "#67e8f9", border: "rgba(34,211,238,0.5)", bg: "linear-gradient(135deg, rgba(34,211,238,0.2), rgba(8,12,20,0.92))", color: "#ecfeff" }
                : n.type === "risk"
                  ? { tag: "⚠ À éviter", accent: "#fda4af", border: "rgba(244,63,94,0.5)", bg: "linear-gradient(135deg, rgba(244,63,94,0.18), rgba(8,12,20,0.92))", color: "#fff1f2" }
                  : { tag: "✦ Opportunité", accent: "#d8b4fe", border: "rgba(168,85,247,0.5)", bg: "linear-gradient(135deg, rgba(168,85,247,0.18), rgba(8,12,20,0.92))", color: "#faf5ff" };
            return (
              <div
                key={n.id}
                data-node
                style={{
                  position: "absolute",
                  left: pos.x,
                  top: pos.y,
                  width: pos.w,
                  height: pos.h,
                  transform: `translate(-50%,-50%) scale(${shown ? 1 : 0.6})`,
                  opacity: shown ? 1 : 0,
                  transition: "transform 0.45s cubic-bezier(.34,1.56,.64,1), opacity 0.35s ease",
                  borderRadius: 16,
                  border: `1.5px solid ${theme.border}`,
                  background: theme.bg,
                  color: theme.color,
                  padding: "11px 14px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  boxShadow: "0 10px 28px rgba(0,0,0,0.3)",
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: theme.accent }}>
                  {theme.tag}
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
          Un projet complet = des quêtes qui rapportent vraiment.
        </div>
        <div style={{ fontSize: 13.5, lineHeight: 1.7, color: "#e2e8f0", maxHeight: 140, overflowY: "auto" }}>
          {aiText || "En cours d'analyse de ton projet..."}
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
            maxHeight: 260,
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
                  fontSize: 12.5,
                  lineHeight: 1.5,
                  maxWidth: "85%",
                  background: m.role === "user" ? "rgba(34,211,238,0.15)" : "var(--surface-subtle)",
                }}
              >
                {m.text}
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
          placeholder={recording ? "Je t'écoute..." : freeChatLocked ? "Crée ton compte pour continuer →" : "Parle à l'IA de ton projet..."}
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
              background: recording ? "rgba(244,63,94,0.12)" : "transparent",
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
              boxShadow: freeChatLocked ? "0 0 0 2px rgba(34,211,238,0.5)" : undefined,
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
                    <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 6 }}>Photos d&apos;illustration : Pexels</div>
                  </div>
                );
              })()}
              <p style={{ fontSize: 15, lineHeight: 1.8, color: "#e2e8f0", whiteSpace: "pre-line" }}>
                {n.detail || n.comment}
              </p>

              {/* Fiche verrouillée (résultat gratuit, voir lib/redact.ts) : la
                  suite existe déjà, elle est scellée côté serveur et sera
                  débloquée à l'inscription — on le montre clairement. */}
              {n.locked && (
                <div
                  className="panel"
                  style={{
                    marginTop: 22,
                    padding: "18px 20px",
                    borderColor: "rgba(34,211,238,0.4)",
                    background: "linear-gradient(180deg, rgba(34,211,238,0.06), rgba(168,85,247,0.06))",
                  }}
                >
                  <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 6 }}>
                    🔒 {n.lockedSteps && n.lockedSteps > 0
                      ? `${n.lockedSteps} étape${n.lockedSteps > 1 ? "s" : ""} de plus sont déjà prêtes pour ton projet`
                      : "La suite de cette fiche est déjà prête pour ton projet"}
                  </div>
                  <div style={{ fontSize: 13.5, color: "#cbd5e1", lineHeight: 1.6, marginBottom: 14 }}>
                    Le plan complet, adapté à tes réponses : quoi faire, dans quel ordre et avec qui. Débloque-le avec ton
                    essai gratuit de 7 jours, sans carte bancaire.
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
