"use client";

import { formatTokensShort } from "@/lib/plan-limits";
import { useRef, useState, useEffect } from "react";
import Link from "next/link";
import { SparkMarkdown, plainText } from "@/components/SparkMarkdown";
import {
  SPARK_MODES,
  TIER_NAMES,
  allowedSparkModes,
  defaultSparkMode,
  type SparkMode,
  type TierLevel,
} from "@/lib/plan-rights";

type Attachment = { base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; previewUrl: string };
type Msg = { role: "user" | "assistant"; text: string; imagePreview?: string; mode?: SparkMode };

const SPEECH_LANG: Record<string, string> = { fr: "fr-FR", en: "en-GB", ja: "ja-JP", ru: "ru-RU" };
const MODE_STORAGE_KEY = "spark_mode";

// Jauge sur 3 (puissance / vitesse du modèle).
function PowerMeter({ value }: { value: 1 | 2 | 3 }) {
  return (
    <span aria-label={`${value} sur 3`} style={{ display: "inline-flex", alignItems: "flex-end", gap: 2, height: 10 }}>
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          style={{
            width: 3,
            height: 4 + n * 2,
            borderRadius: 1,
            background: n <= value ? "var(--line)" : "rgba(var(--tint-rgb), 0.18)",
          }}
        />
      ))}
    </span>
  );
}

function ShareIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
      <path d="M8 10V2.5m0 0L5 5.5m3-3 3 3M3.5 8.5v4a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function SpeakerIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
      <path d="M2.5 6.2h2.2L8 3.5v9L4.7 9.8H2.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M10.5 5.8a3 3 0 0 1 0 4.4M12.3 4a5.5 5.5 0 0 1 0 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// ---------------------------------------------------------------------------
// Icônes — le strict minimum fonctionnel (joindre / micro / envoyer / fermer),
// traits fins, monochrome, sans décoration. Pas de menu, pas d'icône pour 
// des choses qui n'en ont pas besoin (le bandeau du haut se glisse tout seul,
// pas besoin d'une icône de poignée dessus).
// ---------------------------------------------------------------------------
function CopyIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
      <rect x="5.5" y="5.5" width="8.5" height="8.5" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3.5 10V3.5a1 1 0 0 1 1-1H10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
function DownloadIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
      <path d="M8 2v8m0 0 3-3m-3 3-3-3M3 12.5h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Repère un bloc de code ``` ... ``` dans une réponse de l'IA et le
// sépare du reste du texte — pour l'afficher dans le panneau externe
// plutôt que noyé dans la bulle de discussion.
function extractCodeBlock(text: string): { prose: string; language: string; code: string } | null {
  const match = text.match(/```(\w*)\n([\s\S]*?)```/);
  if (!match) return null;
  const [full, language, code] = match;
  const prose = text.replace(full, "").trim();
  return { prose, language: language || "text", code: code.trim() };
}

const EXTENSION_BY_LANGUAGE: Record<string, string> = {
  javascript: "js", typescript: "ts", tsx: "tsx", jsx: "jsx", python: "py",
  html: "html", css: "css", json: "json", bash: "sh", sql: "sql", text: "txt",
};

function ChevronIcon({ direction }: { direction: "up" | "down" }) {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
      <path
        d={direction === "up" ? "M3 8.5 6.5 5 10 8.5" : "M3 4.5 6.5 8 10 4.5"}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
function HistoryIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
      <path d="M2 8a6 6 0 1 0 1.8-4.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M2 2.5V5h2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 5v3.2l2.2 1.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function MicIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
      <rect x="5.5" y="1.5" width="5" height="8" rx="2.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3.2 8.2a4.8 4.8 0 0 0 9.6 0M8 13v2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
function StopIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
      <rect x="2" y="2" width="9" height="9" rx="1.5" fill="currentColor" />
    </svg>
  );
}
function SendIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
      <path d="M2 8.4 13.5 3l-4 11-2.2-4.6L2 8.4Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
function CloseIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
function ChatBubbleIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
      <path
        d="M4 5.5h14a1 1 0 0 1 1 1V14a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Bulle "l'IA réfléchit" — trois points qui pulsent, dans une bulle assistant
// normale, à gauche comme le reste des réponses. Remplace le simple "..."
// sur le bouton, qui ne se voyait pas dans la conversation elle-même.
function ThinkingBubble() {
  return (
    <div style={{ marginBottom: 10, textAlign: "left" }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          padding: "10px 14px",
          borderRadius: 10,
          background: "var(--surface-subtle)",
        }}
      >
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: "var(--muted)",
              animation: `spark-think 1.1s ${i * 0.15}s infinite ease-in-out`,
            }}
          />
        ))}
      </span>
      <style>{`
        @keyframes spark-think {
          0%, 60%, 100% { opacity: 0.25; transform: translateY(0); }
          30% { opacity: 1; transform: translateY(-2px); }
        }
      `}</style>
    </div>
  );
}

export function QuestChatClient({
  ideaId,
  projectTitle,
  quota,
  firstName,
  tier,
  language,
}: {
  ideaId: string;
  projectTitle: string;
  quota: { used: number; limit: number; trial?: boolean };
  firstName?: string;
  tier?: TierLevel;
  language?: string;
}) {
  const en = language === "en";
  const tierLevel: TierLevel = tier ?? 0;
  const allowedModes = allowedSparkModes(tierLevel);
  const [mode, setMode] = useState<SparkMode>(defaultSparkMode(tierLevel));
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const [actionNote, setActionNote] = useState<{ index: number; text: string } | null>(null);
  // Mode choisi gardé sur l'appareil (s'il est toujours inclus dans le forfait).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY) as SparkMode | null;
      if (saved && allowedModes.includes(saved)) setMode(saved);
    } catch {
      /* stockage indisponible : mode par défaut */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function chooseMode(m: SparkMode) {
    setMode(m);
    setModeMenuOpen(false);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, m);
    } catch {
      /* rien */
    }
  }
  // Coupe la lecture à voix haute si on quitte la page.
  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  function flashNote(index: number, text: string) {
    setActionNote({ index, text });
    setTimeout(() => setActionNote((cur) => (cur && cur.index === index ? null : cur)), 1600);
  }
  function copyMessage(i: number, text: string) {
    if (!navigator.clipboard) {
      flashNote(i, en ? "Can't copy" : "Copie impossible");
      return;
    }
    navigator.clipboard.writeText(plainText(text)).then(
      () => flashNote(i, en ? "Copied" : "Copié"),
      () => flashNote(i, en ? "Can't copy" : "Copie impossible")
    );
  }
  function downloadMessage(text: string) {
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spark-${projectTitle.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "reponse"}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function shareMessage(i: number, text: string) {
    const body = plainText(text);
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string }) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: `Spark · ${projectTitle}`, text: body });
        return;
      } catch (err) {
        // Annulé par l'utilisateur : rien à faire ; autre échec : on copie.
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    }
    copyMessage(i, text);
  }
  function speakMessage(i: number, text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      flashNote(i, en ? "Playback unavailable on this browser" : "Lecture indisponible sur ce navigateur");
      return;
    }
    const synth = window.speechSynthesis;
    if (speakingIndex === i) {
      synth.cancel();
      setSpeakingIndex(null);
      return;
    }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(plainText(text));
    u.lang = SPEECH_LANG[language ?? "fr"] ?? "fr-FR";
    u.rate = 1.02;
    u.onend = () => setSpeakingIndex((cur) => (cur === i ? null : cur));
    u.onerror = () => setSpeakingIndex((cur) => (cur === i ? null : cur));
    setSpeakingIndex(i);
    synth.speak(u);
  }
  const [messages, setMessages] = useState<Msg[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [conversations, setConversations] = useState<{ id: string; title: string; updatedAt: string }[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [convListOpen, setConvListOpen] = useState(false);

  // Charge la liste des conversations de ce projet au montage, et ouvre la
  // plus récente automatiquement (comme Claude.ai qui rouvre ta dernière
  // conversation) — sauf s'il n'y en a encore aucune, auquel cas le chat
  // reste vide, prêt pour un premier message.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/quests/conversations?ideaId=${ideaId}`)
      .then((res) => (res.ok ? res.json() : { conversations: [] }))
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data.conversations) ? data.conversations : [];
        setConversations(list);
        if (list.length > 0) {
          setActiveConversationId(list[0].id);
        } else {
          setHistoryLoaded(true);
        }
      })
      .catch(() => setHistoryLoaded(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideaId]);

  // Recharge les messages de la conversation active — avant, le chat
  // repartait toujours à vide (perdu au rafraîchissement, en changeant de
  // page, ou en revenant le lendemain), ce qui agaçait à raison un client
  // qui avait déjà expliqué son problème à l'IA juste avant.
  useEffect(() => {
    if (!activeConversationId) return;
    let cancelled = false;
    setHistoryLoaded(false);
    fetch(`/api/quests/chat?conversationId=${activeConversationId}`)
      .then((res) => (res.ok ? res.json() : { messages: [] }))
      .then((data) => {
        if (cancelled) return;
        setMessages(
          Array.isArray(data.messages)
            ? data.messages.map((m: { role: "user" | "assistant"; text: string }) => ({ role: m.role, text: m.text }))
            : []
        );
        setHistoryLoaded(true);
      })
      .catch(() => setHistoryLoaded(true));
    return () => {
      cancelled = true;
    };
    // Avant : dépendance sur [ideaId] au lieu de [activeConversationId] —
    // donc changer de conversation dans la liste ne rechargeait jamais les
    // messages, seul le premier montage du composant le faisait.
  }, [activeConversationId]);

  // Reçoit une demande venant du bouton "Demander à l'IA" d'une action
  // (ActionsClient) — ouvre l'assistant et envoie le prompt tout de
  // suite, sans navigation ni copier-coller manuel. Avant, ce bouton
  // renvoyait vers une page séparée (/dashboard/ai) qui ignorait
  // complètement l'action concernée — un assistant vide, sans rapport
  // avec ce qui venait d'être cliqué.
  //
  // sendRef : la fonction send() dépend de plusieurs états qui changent
  // (conversation active, saisie en cours...) — sans cette référence
  // toujours à jour, l'écouteur figerait send() sur son tout premier
  // rendu et enverrait le prompt vers une conversation obsolète.
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    function onAskAI(e: Event) {
      const prompt = (e as CustomEvent<string>).detail;
      if (!prompt) return;
      setMinimized(false);
      sendRef.current(prompt);
    }
    window.addEventListener("spark:ask-ai", onAskAI);
    return () => window.removeEventListener("spark:ask-ai", onAskAI);
  }, []);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [recording, setRecording] = useState(false);
  const [attachWarning, setAttachWarning] = useState<string | null>(null);
  const [artifact, setArtifact] = useState<{ language: string; code: string } | null>(null);
  const [artifactCopied, setArtifactCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);

  const [minimized, setMinimized] = useState(true);
  const cardRef = useRef<HTMLDivElement>(null);
  const CARD_WIDTH = 400;

  // Ancré en bas à droite, comme un chat professionnel standard
  // (Intercom, Crisp) — plus de glisser-déposer. Avant, la fenêtre pouvait
  // être traînée n'importe où et démarrait près du panneau "Analyse en
  // direct" de MindMap.tsx (aussi fixé en haut à droite), ce qui créait
  // un chevauchement confus entre deux widgets IA différents. Fixer
  // l'assistant en bas à droite règle ça sans toucher à l'autre panneau,
  // et simplifie beaucoup le code (plus d'état de position, de calcul de
  // limites d'écran, ni d'écouteurs pointermove/pointerup).
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    function checkMobile() {
      setIsMobile(window.innerWidth < 720);
    }
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAttachWarning(null);

    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setAttachWarning(en ? "Spark can only analyze photos for now." : "Seules les photos sont analysées par Spark pour l'instant.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(",")[1];
      setAttachment({ base64, mediaType: file.type as Attachment["mediaType"], previewUrl: dataUrl });
    };
    reader.readAsDataURL(file);
  }

  // Micro à bascule, façon Gemini/Claude : un appui démarre l'écoute, un
  // second appui sur le MÊME bouton l'arrête explicitement (au lieu de
  // dépendre uniquement du silence détecté par le navigateur). Le texte
  // reconnu atterrit dans le champ, prêt à être complété ou envoyé.
  function toggleVoice() {
    if (recording) {
      recognitionRef.current?.stop();
      return;
    }
    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setAttachWarning(en ? "Voice dictation isn't available on this browser." : "La dictée vocale n'est pas disponible sur ce navigateur.");
      return;
    }
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = SPEECH_LANG[language ?? "fr"] ?? "fr-FR";
    recognition.interimResults = false;
    recognition.continuous = true;
    recognition.onresult = (e: any) => {
      let transcript = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      setInput((prev) => (prev ? prev + " " + transcript : transcript));
    };
    recognition.onend = () => setRecording(false);
    recognition.onerror = () => setRecording(false);
    recognitionRef.current = recognition;
    setRecording(true);
    recognition.start();
  }

  async function send(overrideText?: string) {
    const msg = (overrideText ?? input).trim();
    if ((!msg && !attachment) || busy) return;
    setBusy(true);
    setError(null);
    if (overrideText === undefined) setInput("");
    const sentAttachment = attachment;
    setAttachment(null);
    setMessages((m) => [...m, { role: "user", text: msg || (en ? "(attached photo)" : "(photo jointe)"), imagePreview: sentAttachment?.previewUrl }]);

    const res = await fetch("/api/quests/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ideaId,
        conversationId: activeConversationId ?? undefined,
        message: msg || (en ? "Look at this image and help me." : "Regarde cette image et aide-moi."),
        mode,
        image: sentAttachment ? { base64: sentAttachment.base64, mediaType: sentAttachment.mediaType } : undefined,
      }),
    });
    const data = await res.json();
    setBusy(false);

    if (!res.ok) {
      setError(data.error ?? (en ? "Error." : "Erreur."));
      return;
    }
    // Première fois qu'on parle dans un chat flambant neuf : le serveur
    // vient de créer la conversation, on la reprend ici et on la fait
    // apparaître dans la liste (avec son titre auto-généré).
    if (!activeConversationId && data.conversationId) {
      setActiveConversationId(data.conversationId);
      setConversations((c) => [
        { id: data.conversationId, title: data.conversationTitle ?? (en ? "New conversation" : "Nouvelle conversation"), updatedAt: new Date().toISOString() },
        ...c,
      ]);
    }
    const extracted = extractCodeBlock(data.reply);
    if (extracted) {
      setArtifact({ language: extracted.language, code: extracted.code });
      setMessages((m) => [...m, { role: "assistant", text: extracted.prose || (en ? "There, it's in the panel on the side →" : "Voilà, c'est dans le panneau à côté →"), mode: data.mode }]);
    } else {
      setMessages((m) => [...m, { role: "assistant", text: data.reply, mode: data.mode }]);
    }
  }

  // Bouton "+" façon Claude.ai : ferme la conversation active, repart sur
  // un écran vide. Rien n'est créé en base tant qu'aucun message n'est
  // envoyé — pas de conversation vide qui traînerait dans la liste.
  function stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeakingIndex(null);
  }

  function startNewConversation() {
    stopSpeaking();
    setActiveConversationId(null);
    setMessages([]);
    setHistoryLoaded(true);
    setConvListOpen(false);
    setArtifact(null);
  }

  function openConversation(id: string) {
    stopSpeaking();
    setActiveConversationId(id);
    setConvListOpen(false);
  }

  const canSend = !busy && (input.trim().length > 0 || !!attachment);

  // Réduit : juste une bulle ronde, ancrée en bas à droite, jamais
  // draggable — clique pour rouvrir. Standard des chats professionnels
  // (Intercom, Crisp), et ça ne peut plus jamais chevaucher un autre
  // panneau de la page puisque la position est toujours la même.
  if (minimized) {
    return (
      <button
        // Ouvre Spark en pleine page (conversations, dossiers…). La petite
        // fenêtre reste utilisée pour « Demander à l'IA » depuis une action.
        onClick={() => {
          window.location.href = `/dashboard/ai?idea=${encodeURIComponent(ideaId)}`;
        }}
        aria-label={en ? "Open Spark" : "Ouvrir Spark"}
        className="panel"
        style={{
          position: "fixed",
          right: 20,
          bottom: 20,
          width: 52,
          height: 52,
          borderRadius: "50%",
          zIndex: 20,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          color: "var(--line)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
        }}
      >
        <ChatBubbleIcon />
      </button>
    );
  }

  return (
    <>
    <div
      ref={cardRef}
      className="panel"
      style={
        isMobile
          ? {
              position: "fixed",
              left: 0,
              right: 0,
              bottom: 0,
              width: "100%",
              maxWidth: "100%",
              zIndex: 20,
              padding: 0,
              borderRadius: "16px 16px 0 0",
              boxShadow: "0 -8px 30px rgba(0,0,0,0.5)",
              maxHeight: "75vh",
              display: "flex",
              flexDirection: "column",
            }
          : {
              position: "fixed",
              right: 20,
              bottom: 20,
              width: CARD_WIDTH,
              maxWidth: "calc(100vw - 32px)",
              maxHeight: "min(640px, calc(100vh - 40px))",
              zIndex: 20,
              padding: 0,
              boxShadow: "0 20px 60px rgba(0,0,0,0.5)",
              display: "flex",
              flexDirection: "column",
            }
      }
    >
      <div
        style={{
          padding: "10px 14px",
          borderBottom: "1px solid rgba(var(--tint-rgb), 0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: 11, color: "var(--muted)", letterSpacing: "0.04em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          Spark · {projectTitle}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0, position: "relative" }}>
          <span style={{ fontSize: 10, color: "var(--muted)" }}>
            {quota.trial
              ? en
                ? `${formatTokensShort(Math.max(0, quota.limit - quota.used))} tokens left out of ${formatTokensShort(quota.limit)}`
                : `${formatTokensShort(Math.max(0, quota.limit - quota.used))} tokens restants sur ${formatTokensShort(quota.limit)}`
              : `${formatTokensShort(quota.used)} / ${formatTokensShort(quota.limit)} tokens`}
          </span>
          <>
            <button
              onClick={() => setConvListOpen((v) => !v)}
              aria-label={en ? "Conversation history" : "Historique des conversations"}
              style={{
                background: "transparent",
                border: "1px solid rgba(var(--tint-rgb), 0.15)",
                borderRadius: 6,
                color: "var(--muted)",
                width: 22,
                height: 22,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <HistoryIcon />
            </button>
            <button
              onClick={startNewConversation}
              aria-label={en ? "New conversation" : "Nouvelle conversation"}
              style={{
                background: "transparent",
                border: "1px solid rgba(var(--tint-rgb), 0.15)",
                borderRadius: 6,
                color: "var(--muted)",
                width: 22,
                height: 22,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PlusIcon />
            </button>
            {convListOpen && (
              <div
                className="panel"
                style={{
                  position: "absolute",
                  top: "calc(100% + 6px)",
                  right: 0,
                  zIndex: 30,
                  padding: 6,
                  minWidth: 220,
                  maxHeight: 260,
                  overflowY: "auto",
                }}
              >
                {conversations.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--muted)", padding: "8px 10px" }}>
                    {en ? "No conversation yet." : "Aucune conversation pour l'instant."}
                  </div>
                ) : (
                  conversations.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => openConversation(c.id)}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        background: c.id === activeConversationId ? "var(--surface-subtle)" : "transparent",
                        border: "none",
                        borderRadius: 6,
                        color: "var(--text)",
                        padding: "8px 10px",
                        fontSize: 12.5,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {c.title}
                    </button>
                  ))
                )}
              </div>
            )}
          </>
          <button
            onClick={() => setMinimized(true)}
            aria-label={en ? "Minimize" : "Réduire"}
            style={{
              background: "transparent",
              border: "1px solid rgba(var(--tint-rgb), 0.15)",
              borderRadius: 6,
              color: "var(--muted)",
              width: 22,
              height: 22,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ChevronIcon direction="down" />
          </button>
        </div>
      </div>

      {!minimized && <div style={{ padding: 20 }}>
        <div className="panel" style={{ padding: 16, marginBottom: 14, minHeight: 160, maxHeight: 300, overflowY: "auto" }}>
          {historyLoaded && messages.length === 0 && !busy && (
            <p style={{ fontSize: 12.5, color: "var(--muted)" }}>
              {en
                ? `${firstName ? `Hey ${firstName} — ` : ""}Ask me anything about your project, I already know your map and your current actions.`
                : `${firstName ? `Salut ${firstName} — pose` : "Pose"}-moi n'importe quelle question sur ton projet, je connais déjà ton schéma et tes actions en cours.`}
            </p>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className="spark-msg"
              style={{
                marginBottom: 12,
                textAlign: m.role === "user" ? "right" : "left",
              }}
            >
              <div
                style={{
                  display: "inline-block",
                  textAlign: "left",
                  padding: m.role === "user" ? "8px 12px" : "10px 13px",
                  borderRadius: 12,
                  fontSize: 13,
                  lineHeight: 1.55,
                  maxWidth: m.role === "user" ? "85%" : "100%",
                  background: m.role === "user" ? "rgba(var(--line-rgb), 0.15)" : "var(--surface-subtle)",
                  whiteSpace: m.role === "user" ? "pre-wrap" : undefined,
                  overflowWrap: "anywhere",
                }}
              >
                {m.imagePreview && (
                  <img
                    src={m.imagePreview}
                    alt={en ? "Attachment" : "Pièce jointe"}
                    style={{ maxWidth: "100%", borderRadius: 8, marginBottom: m.text ? 6 : 0, display: "block" }}
                  />
                )}
                {m.role === "assistant" ? <SparkMarkdown text={m.text} /> : m.text}
              </div>
              {m.text && (
                <div
                  className="spark-actions"
                  style={{ display: "flex", gap: 2, marginTop: 3, justifyContent: m.role === "user" ? "flex-end" : "flex-start", alignItems: "center", flexWrap: "wrap" }}
                >
                  <button type="button" className="spark-action" onClick={() => copyMessage(i, m.text)} title={en ? "Copy" : "Copier"}>
                    <CopyIcon /> {en ? "Copy" : "Copier"}
                  </button>
                  {m.role === "assistant" && (
                    <>
                      <button type="button" className="spark-action" onClick={() => speakMessage(i, m.text)} title={en ? "Listen to the reply" : "Écouter la réponse"}>
                        <SpeakerIcon /> {speakingIndex === i ? (en ? "Stop" : "Arrêter") : en ? "Listen" : "Écouter"}
                      </button>
                      <button type="button" className="spark-action" onClick={() => downloadMessage(m.text)} title={en ? "Download the reply" : "Télécharger la réponse"}>
                        <DownloadIcon /> {en ? "Download" : "Télécharger"}
                      </button>
                      <button type="button" className="spark-action" onClick={() => shareMessage(i, m.text)} title={en ? "Share the reply" : "Partager la réponse"}>
                        <ShareIcon /> {en ? "Share" : "Partager"}
                      </button>
                      {m.mode && (
                        <span style={{ fontSize: 10, color: "var(--muted)", marginLeft: 6 }}>
                          {SPARK_MODES.find((x) => x.id === m.mode)?.name}
                        </span>
                      )}
                    </>
                  )}
                  {actionNote && actionNote.index === i && (
                    <span style={{ fontSize: 10.5, color: "var(--success-text)", marginLeft: 6 }}>{actionNote.text}</span>
                  )}
                </div>
              )}
            </div>
          ))}
          {busy && <ThinkingBubble />}
        </div>

        {error && <div className="error-text" style={{ marginBottom: 10 }}>{error}</div>}
        {attachWarning && (
          <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 10 }}>{attachWarning}</div>
        )}

        {attachment && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <img src={attachment.previewUrl} alt={en ? "Preview" : "Aperçu"} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 6 }} />
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{en ? "Photo ready to send" : "Photo prête à envoyer"}</span>
            <button
              onClick={() => setAttachment(null)}
              aria-label={en ? "Remove the attachment" : "Retirer la pièce jointe"}
              style={{ background: "transparent", border: "none", color: "var(--danger)", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}
            >
              <CloseIcon /> {en ? "Remove" : "Retirer"}
            </button>
          </div>
        )}

        {/* Choix du modèle de Spark : plus le forfait est grand, plus il y a
            de choix (vérifié aussi côté serveur). */}
        <div style={{ position: "relative", marginBottom: 8 }}>
          {(() => {
            const cur = SPARK_MODES.find((x) => x.id === mode) ?? SPARK_MODES[1];
            return (
              <button
                type="button"
                onClick={() => setModeMenuOpen((o) => !o)}
                aria-expanded={modeMenuOpen}
                aria-label={en ? "Choose Spark's model" : "Choisir le modèle de Spark"}
                className="spark-model-trigger"
              >
                <span style={{ fontWeight: 600 }}>{cur.name}</span>
                <PowerMeter value={cur.power} />
                <svg width="9" height="9" viewBox="0 0 10 10" fill="none" style={{ transform: modeMenuOpen ? "rotate(180deg)" : "none", transition: "transform 0.15s" }}>
                  <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            );
          })()}
          {modeMenuOpen && (
            <>
              <div onClick={() => setModeMenuOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 4 }} aria-hidden />
              <div className="panel spark-model-menu">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "6px 10px 8px" }}>
                  <span style={{ fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted)" }}>{en ? "Spark's model" : "Modèle de Spark"}</span>
                  <span style={{ fontSize: 10.5, color: "var(--muted)" }}>{en ? `${TIER_NAMES[tierLevel]} plan` : `Forfait ${TIER_NAMES[tierLevel]}`}</span>
                </div>
                {SPARK_MODES.map((opt) => {
                  const allowed = allowedModes.includes(opt.id);
                  const selected = opt.id === mode;
                  const body = (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{opt.name}</span>
                        <span className="spark-model-tag">{opt.tag}</span>
                        <span style={{ marginLeft: "auto", fontSize: 12, color: selected ? "var(--line)" : "var(--muted)" }}>
                          {selected ? "●" : !allowed ? (en ? `From ${TIER_NAMES[opt.minTier]}` : `Dès ${TIER_NAMES[opt.minTier]}`) : ""}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.45, marginBottom: 6 }}>{opt.description}</div>
                      <div style={{ display: "flex", gap: 14, fontSize: 10.5, color: "var(--text-soft)" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>{en ? "Power" : "Puissance"} <PowerMeter value={opt.power} /></span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>{en ? "Speed" : "Vitesse"} <PowerMeter value={opt.speed} /></span>
                      </div>
                    </>
                  );
                  return allowed ? (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => chooseMode(opt.id)}
                      className={`spark-model-option${selected ? " is-selected" : ""}`}
                    >
                      {body}
                    </button>
                  ) : (
                    <Link key={opt.id} href="/pricing" className="spark-model-option is-locked">
                      {body}
                    </Link>
                  );
                })}
                <div style={{ fontSize: 10.5, color: "var(--muted)", padding: "8px 10px 4px", borderTop: "1px solid var(--border)", marginTop: 4 }}>
                  {en ? "Each reply uses tokens from your plan, depending on its length and the chosen model." : "Chaque réponse utilise des tokens de ton forfait, selon sa longueur et le modèle choisi."}
                </div>
              </div>
            </>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="btn-secondary"
            aria-label={en ? "Attach a photo" : "Joindre une photo"}
            style={{ width: 34, height: 34, padding: 0, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <PlusIcon />
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={onFileChosen} style={{ display: "none" }} />

          <textarea
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
            }}
            onKeyDown={(e) => {
              // Entrée envoie, Maj+Entrée passe à la ligne — comme Claude,
              // pour pouvoir écrire un vrai paragraphe sans envoyer à
              // chaque retour à la ligne.
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (canSend) send();
              }
            }}
            rows={1}
            className="field-input"
            placeholder={en ? (recording ? "Listening..." : "Ask your question...") : recording ? "Je t'écoute..." : "Pose ta question..."}
            style={{ flex: 1, resize: "none", lineHeight: 1.4, paddingTop: 8, paddingBottom: 8, maxHeight: 120, overflowY: "auto" }}
          />

          <button
            onClick={toggleVoice}
            aria-label={en ? (recording ? "Stop recording" : "Dictate a message") : recording ? "Arrêter l'enregistrement" : "Dicter un message"}
            style={{
              width: 34,
              height: 34,
              flexShrink: 0,
              borderRadius: "50%",
              border: recording ? "1px solid var(--danger)" : "1px solid var(--border)",
              background: recording ? "rgba(var(--danger-rgb), 0.12)" : "transparent",
              color: recording ? "var(--danger)" : "var(--muted)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            {recording && (
              <span
                style={{
                  position: "absolute",
                  inset: -3,
                  borderRadius: "50%",
                  border: "1px solid var(--danger)",
                  animation: "spark-pulse 1.4s infinite ease-out",
                }}
              />
            )}
            {recording ? <StopIcon /> : <MicIcon />}
          </button>

          <button
            onClick={() => send()}
            disabled={!canSend}
            aria-label={en ? "Send" : "Envoyer"}
            className="btn-primary"
            style={{ width: 34, height: 34, padding: 0, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <SendIcon />
          </button>
        </div>
      </div>}
      <style>{`
        .spark-model-trigger {
          display: inline-flex; align-items: center; gap: 8px;
          background: rgba(var(--tint-rgb), 0.04); border: 1px solid var(--border);
          border-radius: 8px; padding: 4px 10px; font-size: 11.5px; color: var(--text-soft); cursor: pointer;
        }
        .spark-model-trigger:hover { border-color: rgba(var(--line-rgb), 0.5); color: var(--text); }
        .spark-model-menu {
          position: absolute; bottom: calc(100% + 8px); left: 0; z-index: 5;
          width: min(330px, calc(100vw - 48px)); padding: 6px;
          display: flex; flex-direction: column; gap: 2px;
          box-shadow: 0 16px 48px rgba(0,0,0,0.35);
        }
        .spark-model-option {
          display: block; width: 100%; text-align: left; background: transparent;
          border: 1px solid transparent; border-radius: 10px; padding: 9px 10px;
          cursor: pointer; color: inherit; text-decoration: none;
        }
        .spark-model-option:hover { background: rgba(var(--tint-rgb), 0.05); }
        .spark-model-option.is-selected { border-color: rgba(var(--line-rgb), 0.45); background: rgba(var(--line-rgb), 0.08); }
        .spark-model-option.is-locked { opacity: 0.6; }
        .spark-model-option.is-locked:hover { opacity: 0.85; }
        .spark-model-tag {
          font-size: 10px; padding: 1px 7px; border-radius: 999px;
          border: 1px solid rgba(var(--line-rgb), 0.4); color: var(--line);
        }
        .spark-action {
          display: inline-flex; align-items: center; gap: 4px;
          background: transparent; border: none; color: var(--muted);
          font-size: 10.5px; cursor: pointer; padding: 3px 5px; border-radius: 6px;
        }
        .spark-action:hover { color: var(--text); background: rgba(var(--tint-rgb), 0.06); }
        @media (hover: hover) {
          .spark-msg .spark-actions { opacity: 0; transition: opacity 0.15s; }
          .spark-msg:hover .spark-actions, .spark-msg:focus-within .spark-actions { opacity: 1; }
        }
        @keyframes spark-pulse {
          0% { opacity: 0.6; transform: scale(1); }
          100% { opacity: 0; transform: scale(1.35); }
        }
      `}</style>
    </div>

    {/* Panneau externe — reste ouvert à côté de la fenêtre de chat quand
        l'IA génère du code, comme les "artifacts" de Claude. Sur mobile,
        pas assez de place à côté : il s'affiche empilé sous le chat. */}
    {artifact && (
      <div
        className="panel"
        style={
          isMobile
            ? { position: "fixed", left: 12, right: 12, bottom: "78vh", maxHeight: "20vh", zIndex: 21, padding: 0, display: "flex", flexDirection: "column", overflow: "hidden" }
            : { position: "fixed", right: 20 + CARD_WIDTH + 12, bottom: 20, width: 320, maxHeight: "min(640px, calc(100vh - 40px))", zIndex: 21, padding: 0, display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.5)", overflow: "hidden" }
        }
      >
        <div style={{ padding: "10px 12px", borderBottom: "1px solid rgba(var(--tint-rgb), 0.08)", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
          <span style={{ fontSize: 11, color: "var(--muted)", letterSpacing: "0.04em" }}>{artifact.language}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              onClick={() => {
                navigator.clipboard.writeText(artifact.code);
                setArtifactCopied(true);
                setTimeout(() => setArtifactCopied(false), 1500);
              }}
              style={{ display: "flex", alignItems: "center", gap: 4, background: "transparent", border: "none", color: "var(--muted)", fontSize: 11, cursor: "pointer" }}
            >
              <CopyIcon /> {artifactCopied ? (en ? "Copied" : "Copié") : en ? "Copy" : "Copier"}
            </button>
            <button
              onClick={() => {
                const ext = EXTENSION_BY_LANGUAGE[artifact.language] || "txt";
                const blob = new Blob([artifact.code], { type: "text/plain" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `spark-idea.${ext}`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              style={{ display: "flex", alignItems: "center", gap: 4, background: "transparent", border: "none", color: "var(--muted)", fontSize: 11, cursor: "pointer" }}
            >
              <DownloadIcon /> {en ? "Download" : "Télécharger"}
            </button>
            <button
              onClick={() => setArtifact(null)}
              aria-label={en ? "Close the panel" : "Fermer le panneau"}
              style={{ background: "transparent", border: "none", color: "var(--muted)", cursor: "pointer", display: "flex" }}
            >
              <CloseIcon />
            </button>
          </div>
        </div>
        <pre style={{ margin: 0, padding: 12, fontSize: 12, lineHeight: 1.5, overflow: "auto", fontFamily: "ui-monospace, monospace" }}>
          <code>{artifact.code}</code>
        </pre>
      </div>
    )}
    </>
  );
}
