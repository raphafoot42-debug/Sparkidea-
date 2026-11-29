"use client";

import { useEffect, useRef, useState } from "react";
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

// Dispose les points autour du centre en cercle, avec un peu de variation
// pour ne pas avoir un rendu trop mécanique.
function layoutNodes(schema: SchemaResult): NodePos[] {
  const positions: NodePos[] = [
    { id: "center", x: 0, y: 0, w: 140, h: 140 },
  ];
  const count = schema.nodes.length;
  schema.nodes.forEach((n, i) => {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const radius = 260;
    positions.push({
      id: n.id,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      w: n.type === "risk" ? 160 : 130,
      h: n.type === "risk" ? 95 : 120,
    });
  });
  return positions;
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
  const [positions, setPositions] = useState<NodePos[]>(() => layoutNodes(schema));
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

  const dragState = useRef<{ type: "pan" | "node"; id?: string; lastX: number; lastY: number } | null>(null);

  // Reconstruit les positions si le schéma change (nouveau nœud ajouté par le chat).
  useEffect(() => {
    setPositions(layoutNodes(schema));
  }, [schema.nodes.length]);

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

  // --- Pan / drag (souris + tactile via Pointer Events) ---
  function onPointerDownBg(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("[data-node]")) return;
    dragState.current = { type: "pan", lastX: e.clientX, lastY: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerDownNode(e: React.PointerEvent, id: string) {
    e.stopPropagation();
    dragState.current = { type: "node", id, lastX: e.clientX, lastY: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const st = dragState.current;
    if (!st) return;
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    dragState.current = { ...st, lastX: e.clientX, lastY: e.clientY };

    if (st.type === "pan") {
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
    } else if (st.type === "node" && st.id) {
      setPositions((prev) =>
        prev.map((p) => (p.id === st.id ? { ...p, x: p.x + dx / scale, y: p.y + dy / scale } : p))
      );
    }
  }
  function onPointerUp() {
    dragState.current = null;
  }
  function onWheel(e: React.WheelEvent) {
    e.preventDefault();
    setScale((s) => Math.min(2, Math.max(0.4, s + (e.deltaY > 0 ? -0.08 : 0.08))));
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

  const centerPos = positions.find((p) => p.id === "center")!;

  return (
    <div style={{ position: "relative", width: "100%", height: "100vh", overflow: "hidden" }}>
      <div
        ref={wrapRef}
        onPointerDown={onPointerDownBg}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
        style={{ position: "absolute", inset: 0, cursor: "grab", touchAction: "none" }}
      >
        <svg style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", overflow: "visible" }}>
          <defs>
            <linearGradient id="gradOk" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#a855f7" stopOpacity="0.8" />
            </linearGradient>
            <linearGradient id="gradRisk" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f472b6" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#a855f7" stopOpacity="0.8" />
            </linearGradient>
          </defs>
          {viewport.w > 0 && schema.nodes.map((n) => {
            if (!shownIds.has(n.id)) return null;
            const pos = positions.find((p) => p.id === n.id);
            if (!pos) return null;
            const cx = viewport.w / 2 + pan.x + centerPos.x * scale;
            const cy = viewport.h / 2 + pan.y + centerPos.y * scale;
            const nx = viewport.w / 2 + pan.x + pos.x * scale;
            const ny = viewport.h / 2 + pan.y + pos.y * scale;
            return (
              <line
                key={n.id}
                x1={cx}
                y1={cy}
                x2={nx}
                y2={ny}
                stroke={n.type === "risk" ? "url(#gradRisk)" : "url(#gradOk)"}
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        <div
          ref={mapRef}
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: `translate(-50%,-50%) translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
          }}
        >
          <div
            data-node
            style={{
              position: "absolute",
              left: centerPos.x,
              top: centerPos.y,
              transform: `translate(-50%,-50%) scale(${shownIds.has("center") ? 1 : 0})`,
              transition: "transform 0.45s cubic-bezier(.34,1.56,.64,1)",
              width: 140,
              height: 140,
              borderRadius: "50%",
              background: "linear-gradient(135deg, #22d3ee, #a855f7)",
              color: "#05070a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              fontWeight: 700,
              fontSize: 14,
              padding: 16,
              cursor: "grab",
              boxShadow: "0 0 40px rgba(34,211,238,0.3)",
            }}
            onPointerDown={(e) => onPointerDownNode(e, "center")}
          >
            {schema.projectTitle}
          </div>

          {schema.nodes.map((n) => {
            const pos = positions.find((p) => p.id === n.id);
            if (!pos) return null;
            const shown = shownIds.has(n.id);
            const baseStyle: React.CSSProperties = {
              position: "absolute",
              left: pos.x,
              top: pos.y,
              transform: `translate(-50%,-50%) scale(${shown ? 1 : 0})`,
              opacity: shown ? 1 : 0,
              transition: "transform 0.45s cubic-bezier(.34,1.56,.64,1)",
              maxWidth: 160,
              fontSize: 12,
              lineHeight: 1.4,
              padding: "13px 17px",
              borderRadius: 16,
              cursor: "grab",
              border: "1.5px solid transparent",
            };
            if (n.type === "todo") {
              Object.assign(baseStyle, {
                background: "linear-gradient(135deg, rgba(34,211,238,0.22), rgba(34,211,238,0.05))",
                borderColor: "rgba(34,211,238,0.5)",
                color: "#ecfeff",
              });
            } else if (n.type === "risk") {
              Object.assign(baseStyle, {
                background: "linear-gradient(135deg, rgba(244,63,94,0.22), rgba(244,63,94,0.05))",
                borderColor: "rgba(244,63,94,0.5)",
                color: "#fff1f2",
                borderRadius: "50%",
                width: 130,
                height: 130,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
              });
            } else {
              Object.assign(baseStyle, {
                background: "linear-gradient(135deg, rgba(168,85,247,0.22), rgba(168,85,247,0.05))",
                borderColor: "rgba(168,85,247,0.5)",
                color: "#faf5ff",
              });
            }
            return (
              <div key={n.id} data-node style={baseStyle} onPointerDown={(e) => onPointerDownNode(e, n.id)}>
                <i
                  aria-hidden="true"
                  className={
                    n.type === "risk"
                      ? "ti ti-alert-circle"
                      : n.type === "win"
                        ? "ti ti-sparkles"
                        : "ti ti-arrow-big-right-lines"
                  }
                  style={{
                    display: "block",
                    fontSize: 16,
                    marginBottom: 6,
                    color: n.type === "risk" ? "#fda4af" : n.type === "win" ? "#d8b4fe" : "#67e8f9",
                  }}
                />
                <div>{n.label}</div>
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedNodeId(n.id);
                  }}
                  style={{
                    marginTop: 6,
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    font: "inherit",
                    fontSize: 10.5,
                    fontWeight: 600,
                    letterSpacing: "0.02em",
                    color: "inherit",
                    opacity: 0.75,
                    cursor: "pointer",
                    textDecoration: "underline",
                    textUnderlineOffset: 2,
                  }}
                >
                  Voir plus →
                </button>
              </div>
            );
          })}
        </div>
      </div>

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
              {n.imageUrl && (
                <img
                  src={n.imageUrl}
                  alt=""
                  style={{ width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 12, marginBottom: 18 }}
                />
              )}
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
