"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { AccountFooter } from "./AccountMenu";
import { useSiteLang } from "./LangProvider";
import { UsageSheet, useTokenUsage } from "./TokenMeter";
import { SparkMarkdown, plainText } from "./SparkMarkdown";
import { SPARK_CHAT_MODES, SPARK_DEEP_MIN_TIER, SPARK_WEB_MIN_TIER, allowedSparkChatModes, defaultSparkMode, sparkModeSearchesWeb, type SparkMode, type TierLevel } from "@/lib/plan-rights";
import type { SparkWorkspaceRights, WorkspaceConversation, WorkspaceFolder } from "@/lib/spark-workspace";
import { BrandLogo, BrandMark } from "./BrandLogo";
import { PROFILE_CSS, nameLook } from "@/lib/profile-options";

// Spark en pleine page, façon Claude (maquette validée le 17/12 avec Raphaël).
// À gauche : recherche, dossiers, conversations épinglées et récentes, « Toutes
// les conversations », « Nouvelle conversation », le compte. La flèche ←
// remplace la liste par le menu du site. Au centre : la conversation et le
// menu « + » (photo, lien, étape du plan, modèle, connecteurs, style, lecture
// à voix haute, partage). Ce qui n'est pas inclus dans le forfait est affiché
// avec un cadenas et renvoie vers les forfaits.

// Recherche sur le web d'une réponse (25/12) : affichée dans le panneau de droite.
type Research = {
  searches: string[];
  sources: { url: string; title: string; excerpt?: string; date?: string; cited: boolean }[];
  searchCount: number;
};
type Msg = { role: "user" | "assistant"; text: string; imagePreview?: string; mode?: SparkMode; research?: Research };
type Attachment = { base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; previewUrl: string };
type Sources = { marche: boolean; bodacc: boolean; actus: boolean; concurrents: boolean };
type ConfirmState = {
  title: string;
  text: string;
  list?: string[];
  typeWord?: boolean;
  goLabel: string;
  onGo: () => void;
} | null;
type PromptState = { title: string; label: string; value: string; max: number; goLabel: string; onGo: (v: string) => void } | null;
type Panel = "link" | "step" | "model" | "conn" | "style" | "voice" | "share" | null;

const SPEECH_LANG: Record<string, string> = { fr: "fr-FR", en: "en-GB", ja: "ja-JP", ru: "ru-RU" };
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/gif"];
// 25/12 : 5 conversations récentes, puis « Voir plus » (comme Claude).
const RECENT_COUNT = 5;
const LS = { mode: "spark_mode", style: "spark_style", voice: "spark_read_aloud", sources: "spark_sources", side: "spark_side", deep: "spark_deep", web: "spark_web", sort: "spark_sort" };

// Même ordre que le menu des autres pages (components/DrawerNav.tsx).
const NAV_ITEMS = [
  { label: "Carte du projet", href: "/dashboard" },
  { label: "Actions", href: "/dashboard/quests" },
  { label: "Analyse", href: "/dashboard/analyse" },
  { label: "Concurrence", href: "/dashboard/concurrence" },
  { label: "Business plan", href: "/dashboard/plan" },
  { label: "Actus & règles", href: "/dashboard/actus" },
  { label: "Spark", href: "/dashboard/ai" },
];
const NAV_ITEMS_EN = [
  { label: "Project map", href: "/dashboard" },
  { label: "Actions", href: "/dashboard/quests" },
  { label: "Analysis", href: "/dashboard/analyse" },
  { label: "Competition", href: "/dashboard/concurrence" },
  { label: "Business plan", href: "/dashboard/plan" },
  { label: "News & rules", href: "/dashboard/actus" },
  { label: "Spark", href: "/dashboard/ai" },
];

// --- Icônes fines (style Apple), pas d'émojis ---
const I = {
  chat: <path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
    </>
  ),
  doc: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  sort: <path d="M4 7h16M7 12h10M10 17h4" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  key: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" />
    </>
  ),
  brain: <path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 0V4.5A2.5 2.5 0 0 0 9 4zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 0" />,
  chart: <path d="M4.5 19.5h15M7.5 16v-4M12 16V8M16.5 16v-6" />,
  map: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  euro: <path d="M17 6.5A7 7 0 1 0 17 17.5M4 10h9M4 14h9" />,
  shield: <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" />,
  open: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  back: <path d="M15 18l-6-6 6-6" />,
  side: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  folder: <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />,
  pin: <path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" />,
  dots: (
    <>
      <circle cx="5" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="19" cy="12" r="1.2" />
    </>
  ),
  chevR: <path d="M9 18l6-6-6-6" />,
  chevD: <path d="M6 9l6 6 6-6" />,
  list: <path d="M4 6h16M4 12h16M4 18h10" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-2.7 1.1V21a2 2 0 11-4 0v-.1a1.6 1.6 0 00-2.7-1.1l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.6 1.6 0 003 15.4H3a2 2 0 110-4h.1A1.6 1.6 0 004.6 9l-.1-.1a2 2 0 112.8-2.8l.1.1A1.6 1.6 0 0010 4.6V4a2 2 0 114 0v.1a1.6 1.6 0 002.7 1.1l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V10a1.6 1.6 0 001.5 1H21a2 2 0 110 4h-.1a1.6 1.6 0 00-1.5 1z" />
    </>
  ),
  photo: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="M21 16l-5-5-8 8" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />
    </>
  ),
  step: (
    <>
      <rect x="3" y="4" width="18" height="14" rx="2" />
      <path d="M7 9h6M7 13h10" />
    </>
  ),
  spark: <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />,
  plug: <path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 01-12 0zM12 18v4" />,
  lines: <path d="M4 6h16M4 12h10M4 18h7" />,
  speaker: (
    <>
      <path d="M11 5L6 9H3v6h3l5 4z" />
      <path d="M15.5 8.5a5 5 0 010 7" />
    </>
  ),
  share: (
    <>
      <path d="M12 3v12M7 8l5-5 5 5" />
      <path d="M5 14v5a2 2 0 002 2h10a2 2 0 002-2v-5" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 012-2h8" />
    </>
  ),
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  retry: <path d="M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5" />,
  download: <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />,
  up: <path d="M7 10v11H4V10zM7 10l4-7a2 2 0 012 2v4h5a2 2 0 012 2.3l-1.4 7A2 2 0 0116.6 20H7" />,
  down: <path d="M17 14V3h3v11zM17 14l-4 7a2 2 0 01-2-2v-4H6a2 2 0 01-2-2.3l1.4-7A2 2 0 017.4 4H17" />,
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0014 0M12 18v3" />
    </>
  ),
  send: <path d="M12 19V5M5 12l7-7 7 7" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="1.5" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
  archive: <path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  dup: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M4 16V6a2 2 0 012-2h10" />
    </>
  ),
  summary: <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />,
  check: <path d="M5 12l5 5L20 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
};
function Icon({ d, size = 16 }: { d: React.ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d}
    </svg>
  );
}

function modeInfo(m: SparkMode) {
  return SPARK_CHAT_MODES.find((x) => x.id === m) ?? SPARK_CHAT_MODES[1];
}
function Meter({ value, en }: { value: 1 | 2 | 3; en?: boolean }) {
  return (
    <span className="sw-meter" aria-label={en ? `${value} out of 3` : `${value} sur 3`}>
      {[1, 2, 3].map((n) => (
        <i key={n} className={n <= value ? "on" : ""} />
      ))}
    </span>
  );
}

function dateGroup(iso: string, en?: boolean): string {
  const d = new Date(iso);
  const now = new Date();
  const days = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (en) {
    if (d.toDateString() === now.toDateString()) return "Today";
    if (days < 2) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    if (days < 30) return `${Math.round(days / 7)} week${Math.round(days / 7) > 1 ? "s" : ""} ago`;
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
  }
  if (d.toDateString() === now.toDateString()) return "Aujourd'hui";
  if (days < 2) return "Hier";
  if (days < 7) return `Il y a ${days} jours`;
  if (days < 30) return `Il y a ${Math.round(days / 7)} semaine${Math.round(days / 7) > 1 ? "s" : ""}`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

function safeFileName(s: string) {
  return (
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase()
      .slice(0, 60) || "spark"
  );
}
function downloadText(name: string, text: string) {
  const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SparkWorkspace({
  ideaId,
  projectTitle,
  initialConversationId,
  quota,
  firstName,
  tier,
  planLabel,
  rights,
  steps,
  language,
  initialDraft,
  trial = false,
  nameColor = null,
  avatarColor = null,
}: {
  ideaId: string;
  projectTitle: string;
  initialConversationId: string | null;
  quota: { used: number; limit: number };
  firstName: string | null;
  tier: TierLevel;
  planLabel: string;
  rights: SparkWorkspaceRights;
  steps: string[];
  language?: string;
  initialDraft?: string; // question préparée depuis une autre page (Concurrence…)
  // Essai gratuit : quota en messages (8 en tout, lib/trial-messages.ts).
  trial?: boolean;
  // Couleurs du prénom et du rond choisies dans Paramètres (26/12).
  nameColor?: string | null;
  avatarColor?: string | null;
}) {
  const ideaQ = `?idea=${encodeURIComponent(ideaId)}`;
  // Le prénom du « Bonjour », dans la couleur choisie (Paramètres, 26/12).
  const greetName = nameLook(nameColor, avatarColor);
  // Projets du menu (23/12), chargés quand on ouvre le menu du site.
  const [navProjects, setNavProjects] = useState<{ id: string; title: string; hidden: boolean }[] | null>(null);
  const allowedModes = allowedSparkChatModes(tier);

  // --- Liste ---
  const [convs, setConvs] = useState<WorkspaceConversation[]>([]);
  const [folders, setFolders] = useState<WorkspaceFolder[]>([]);
  const [ready, setReady] = useState(false);
  const [listLoaded, setListLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [usedMessages, setUsedMessages] = useState(quota.used);

  // --- Mise en page ---
  const [sideOpen, setSideOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [navMode, setNavMode] = useState(false);
  useEffect(() => {
    if (!navMode || navProjects) return;
    fetch("/api/projects/list", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setNavProjects(Array.isArray(d?.projects) ? d.projects : []))
      .catch(() => setNavProjects([]));
  }, [navMode, navProjects]);
  const [view, setView] = useState<"chat" | "all" | "docs">("chat");
  const [allFilter, setAllFilter] = useState<string>("all");
  const [allSearch, setAllSearch] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [canScrollList, setCanScrollList] = useState(false);

  // --- Menus et fenêtres ---
  const [plusOpen, setPlusOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  // Choix du modèle, directement dans la barre du message, comme Claude (25/12).
  const [modelOpen, setModelOpen] = useState(false);
  // 25/12 : réflexion approfondie et recherche sur le web (dès l'Élite).
  const [deep, setDeep] = useState(false);
  const [web, setWeb] = useState(false);
  const canDeep = tier >= SPARK_DEEP_MIN_TIER;
  const canWeb = tier >= SPARK_WEB_MIN_TIER;
  // Menus de la barre de gauche (« Plus », trier) et fiches (raccourcis, à savoir).
  const [sideMenu, setSideMenu] = useState<{ kind: "plus" | "sort"; x: number; y: number } | null>(null);
  const [sheet, setSheet] = useState<"keys" | "info" | null>(null);
  const [sortBy, setSortBy] = useState<"date" | "name">("date");
  // Taille du texte choisie dans Paramètres (26/12), gardée sur l'appareil.
  const [bigText, setBigText] = useState(false);
  // Panneau « Recherche de Spark » : index du message affiché.
  const [rpFor, setRpFor] = useState<number | null>(null);
  const [warnHidden, setWarnHidden] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);
  const en = useSiteLang() === "en";
  const tr = (fr: string, enText: string) => (en ? enText : fr);
  const { usage: tokenUsage } = useTokenUsage();
  const [dots, setDots] = useState<{ id: string; x: number; y: number; sub: boolean } | null>(null);
  const [folderDots, setFolderDots] = useState<{ id: string; x: number; y: number } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [confirmWord, setConfirmWord] = useState("");
  const [prompt, setPrompt] = useState<PromptState>(null);
  const [toast, setToast] = useState<string | null>(null);

  // --- Conversation ---
  const [messages, setMessages] = useState<Msg[]>([]);
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [input, setInput] = useState(initialDraft ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [linkDraft, setLinkDraft] = useState("");
  const [stepLabel, setStepLabel] = useState<string | null>(null);
  const [rated, setRated] = useState<Record<number, "up" | "down">>({});
  const [shareInfo, setShareInfo] = useState<{ id: string; token: string | null } | null>(null);
  const [pendingSummary, setPendingSummary] = useState<string | null>(null);

  // --- Réglages gardés sur l'appareil ---
  const [mode, setMode] = useState<SparkMode>(defaultSparkMode(tier));
  const [style, setStyle] = useState<"concis" | "detaille">("detaille");
  const [readAloud, setReadAloud] = useState(false);
  const [voiceRate, setVoiceRate] = useState(1);
  const [sources, setSources] = useState<Sources>({ marche: true, bodacc: true, actus: true, concurrents: true });
  const [canDictate, setCanDictate] = useState(false);
  const [canCamera, setCanCamera] = useState(false);
  const [recording, setRecording] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const activeRef = useRef<string | null>(null);
  useEffect(() => {
    activeRef.current = activeId;
  }, [activeId]);

  const flash = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 2200);
  }, []);

  // Réglages et capacités de l'appareil.
  useEffect(() => {
    try {
      const m = localStorage.getItem(LS.mode) as SparkMode | null;
      if (m && allowedModes.includes(m)) setMode(m);
      const s = localStorage.getItem(LS.style);
      if (s === "concis" || s === "detaille") setStyle(s);
      setReadAloud(localStorage.getItem(LS.voice) === "1");
      const src = localStorage.getItem(LS.sources);
      if (src) setSources((cur) => ({ ...cur, ...(JSON.parse(src) as Partial<Sources>) }));
      if (localStorage.getItem(LS.side) === "0") setSideOpen(false);
      if (localStorage.getItem(LS.deep) === "1") setDeep(true);
      if (localStorage.getItem(LS.web) === "1") setWeb(true);
      if (localStorage.getItem(LS.sort) === "name") setSortBy("name");
      if (localStorage.getItem("spark_text_size") === "large") setBigText(true);
    } catch {
      /* stockage indisponible */
    }
    setCanDictate(!!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition));
    setCanCamera(window.matchMedia?.("(pointer: coarse)").matches ?? false);
    const onResize = () => setIsMobile(window.innerWidth < 760);
    onResize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function save(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* rien */
    }
  }

  // Chargement de la liste.
  const loadList = useCallback(async () => {
    const res = await fetch(`/api/spark/workspace?ideaId=${encodeURIComponent(ideaId)}`).catch(() => null);
    const data = res && res.ok ? await res.json() : null;
    if (data) {
      setConvs(Array.isArray(data.conversations) ? data.conversations : []);
      setFolders(Array.isArray(data.folders) ? data.folders : []);
      setReady(!!data.ready);
    }
    setListLoaded(true);
    return data as { conversations: WorkspaceConversation[] } | null;
  }, [ideaId]);

  useEffect(() => {
    loadList().then((data) => {
      const list = data?.conversations ?? [];
      const wanted = initialConversationId && list.find((c) => c.id === initialConversationId);
      // Question préparée ailleurs : nouvelle conversation, question déjà écrite.
      if (initialDraft && !wanted) return;
      const first = wanted || list.find((c) => !c.archived);
      if (first) setActiveId(first.id);
    });
  }, [loadList, initialConversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Messages de la conversation ouverte.
  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setMsgsLoading(false);
      return;
    }
    let cancelled = false;
    setMsgsLoading(true);
    fetch(`/api/quests/chat?conversationId=${encodeURIComponent(activeId)}`)
      .then((r) => (r.ok ? r.json() : { messages: [] }))
      .then((d) => {
        if (cancelled) return;
        setMessages(
          Array.isArray(d.messages)
            ? d.messages.map((m: { role: "user" | "assistant"; text: string; research?: Research }) => ({ role: m.role, text: m.text, research: m.research }))
            : []
        );
        setRated({});
        setLoadedFor(activeId);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setMsgsLoading(false);
      });
    return () => {
      cancelled = true;
      setMsgsLoading(false);
    };
  }, [activeId]);

  // Descend en bas de la conversation à chaque nouveau message.
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  // Bouton « descendre » de la liste, seulement quand elle déborde.
  const syncListScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    setCanScrollList(el.scrollHeight - el.clientHeight - el.scrollTop > 16);
  }, []);
  useEffect(() => {
    syncListScroll();
  }, [convs, folders, openFolders, sideOpen, syncListScroll]);

  // Fermer les menus : clic à côté ou Échap. Raccourcis clavier.
  const closeMenus = useCallback(() => {
    setPlusOpen(false);
    setPanel(null);
    setModelOpen(false);
    setDots(null);
    setFolderDots(null);
    setSideMenu(null);
  }, []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === "Escape") {
        if (confirm) {
          setConfirmWord("");
          return setConfirm(null);
        }
        if (prompt) return setPrompt(null);
        if (sheet) return setSheet(null);
        if (plusOpen || panel || modelOpen || dots || folderDots || sideMenu) return closeMenus();
        if (rpFor !== null) return setRpFor(null);
        if (drawer) return setDrawer(false);
        if (view !== "chat") return setView("chat");
        return;
      }
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === "k") {
        e.preventDefault();
        setNavMode(false);
        if (isMobile) setDrawer(true);
        else setSideOpen(true);
        window.setTimeout(() => searchRef.current?.focus(), 30);
      } else if (k === "b") {
        e.preventDefault();
        toggleSide();
      } else if (k === "o" && e.shiftKey) {
        e.preventDefault();
        newConversation();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function toggleSide() {
    if (isMobile) return setDrawer((d) => !d);
    setSideOpen((o) => {
      save(LS.side, o ? "0" : "1");
      return !o;
    });
  }

  // --- Listes dérivées ---
  const live = useMemo(() => convs.filter((c) => !c.archived), [convs]);
  const searching = search.trim().length > 0;
  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? live.filter((c) => c.title.toLowerCase().includes(q)) : [];
  }, [search, live]);
  const pinned = live.filter((c) => c.pinned);
  const loose = live.filter((c) => !c.pinned && !c.folderId);
  const sortedLoose = sortBy === "name" ? [...loose].sort((a, b) => a.title.localeCompare(b.title, "fr")) : loose;
  const recent = sortedLoose.slice(0, RECENT_COUNT);
  const active = convs.find((c) => c.id === activeId) ?? null;
  const activeFolder = active?.folderId ? folders.find((f) => f.id === active.folderId) : null;
  const lastAssistant = messages.map((m) => m.role).lastIndexOf("assistant");
  const lastResearch = messages.map((m) => !!m.research).lastIndexOf(true);

  function openConversation(id: string) {
    stopSpeaking();
    setRpFor(null);
    setActiveId(id);
    setView("chat");
    setError(null);
    setDrawer(false);
    closeMenus();
  }
  function newConversation() {
    stopSpeaking();
    setActiveId(null);
    setMessages([]);
    setView("chat");
    setError(null);
    setDrawer(false);
    closeMenus();
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }

  // --- Voix ---
  function stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }
  function speak(text: string) {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(plainText(text));
    u.lang = SPEECH_LANG[language ?? "fr"] ?? "fr-FR";
    u.rate = voiceRate;
    synth.speak(u);
  }
  function toggleDictation() {
    if (recording) {
      recognitionRef.current?.stop();
      return;
    }
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = SPEECH_LANG[language ?? "fr"] ?? "fr-FR";
    rec.interimResults = false;
    rec.continuous = true;
    rec.onresult = (e: any) => {
      let t = "";
      for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript;
      setInput((p) => (p ? p + " " + t : t));
    };
    rec.onend = () => setRecording(false);
    rec.onerror = () => setRecording(false);
    recognitionRef.current = rec;
    setRecording(true);
    rec.start();
  }

  // --- Photo ---
  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      flash(tr("Spark lit les photos (JPG, PNG, WebP, GIF).", "Spark reads photos (JPG, PNG, WebP, GIF)."));
      return;
    }
    if (file.size > 5_500_000) {
      flash(tr("Photo trop lourde (5 Mo maximum).", "Photo too large (5 MB max)."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setAttachment({ base64: dataUrl.split(",")[1], mediaType: file.type as Attachment["mediaType"], previewUrl: dataUrl });
    };
    reader.readAsDataURL(file);
  }

  // --- Envoi ---
  // bare : n'emporte pas la photo, le lien ni l'étape en attente (Résumer).
  // retry : nouvelle réponse à la dernière question, sans la répéter.
  async function send(opts?: { text?: string; retry?: boolean; bare?: boolean }) {
    const text = (opts?.text ?? input).trim();
    const keepExtras = opts?.retry || opts?.bare;
    if ((!text && !(attachment && !keepExtras)) || busy) return;
    stopSpeaking();
    setBusy(true);
    setError(null);
    const sentFor = activeId;
    const sentAttachment = keepExtras ? null : attachment;
    const sentLink = keepExtras ? null : linkUrl;
    const sentStep = keepExtras ? null : stepLabel;
    const typed = opts?.text === undefined;
    if (typed) setInput("");
    if (!keepExtras) {
      setAttachment(null);
      setLinkUrl(null);
      setStepLabel(null);
    }
    const shown = text || tr("(photo jointe)", "(attached photo)");
    setMessages((m) => {
      if (opts?.retry) return m.length && m[m.length - 1].role === "assistant" ? m.slice(0, -1) : m;
      return [...m, { role: "user", text: shown, imagePreview: sentAttachment?.previewUrl }];
    });

    let data: any = null;
    let ok = false;
    try {
      const res = await fetch("/api/quests/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ideaId,
          conversationId: activeId ?? undefined,
          message: text || tr("Regarde cette photo et aide-moi.", "Look at this photo and help me."),
          mode,
          style,
          deep: canDeep && deep && mode !== "rapide" ? true : undefined,
          web: canWeb && web && sparkModeSearchesWeb(mode) ? true : undefined,
          stepLabel: sentStep ?? undefined,
          linkUrl: sentLink ?? undefined,
          sources,
          retry: !!opts?.retry,
          image: sentAttachment ? { base64: sentAttachment.base64, mediaType: sentAttachment.mediaType } : undefined,
        }),
      });
      data = await res.json().catch(() => ({}));
      ok = res.ok;
    } catch {
      data = { error: tr("Connexion perdue. Vérifie internet et réessaie.", "Connection lost. Check your internet and try again.") };
    }
    setBusy(false);
    // L'utilisateur a changé de conversation pendant la réponse : on ne
    // touche pas à ce qu'il regarde, la réponse est enregistrée là où elle
    // a été demandée.
    if (activeRef.current !== sentFor) {
      if (ok) setUsedMessages((u) => u + (trial ? 1 : Number(data?.tokensUsed) || 0));
      loadList();
      return;
    }
    if (!ok) {
      setError(data?.error ?? tr("Spark n'a pas pu répondre, réessaie.", "Spark couldn't reply, try again."));
      if (data?.conversationId) {
        // Message enregistré mais pas de réponse : « Réessayer » apparaît.
        if (!sentFor) {
          setActiveId(data.conversationId);
          loadList();
        }
      } else if (!opts?.retry) {
        // Rien n'a été enregistré : on rend au client ce qu'il avait préparé.
        setMessages((m) => m.slice(0, -1));
        if (typed) setInput(text);
        setAttachment(sentAttachment);
        setLinkUrl(sentLink);
        setStepLabel(sentStep);
      }
      return;
    }
    setUsedMessages((u) => u + (trial ? 1 : Number(data?.tokensUsed) || 0));
    if (!activeId && data.conversationId) {
      setActiveId(data.conversationId);
      setConvs((c) => [
        { id: data.conversationId, title: data.conversationTitle ?? tr("Nouvelle conversation", "New conversation"), updatedAt: new Date().toISOString(), pinned: false, archived: false, folderId: null, shared: false },
        ...c,
      ]);
    } else if (activeId) {
      setConvs((c) => {
        const cur = c.find((x) => x.id === activeId);
        return cur ? [{ ...cur, updatedAt: new Date().toISOString() }, ...c.filter((x) => x.id !== activeId)] : c;
      });
    }
    const research: Research | undefined = data.research && Array.isArray(data.research.sources) ? data.research : undefined;
    setMessages((m) => {
      const next: Msg[] = [...m, { role: "assistant", text: data.reply, mode: data.mode, research }];
      // Recherche sur le web : le panneau des sources s'ouvre tout seul sur ordinateur.
      if (research && research.sources.length && !isMobile) setRpFor(next.length - 1);
      return next;
    });
    if (readAloud) speak(data.reply);
  }

  // --- Actions sur les conversations ---
  async function convAction(body: Record<string, unknown>): Promise<any> {
    const res = await fetch("/api/spark/conversation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : { error: tr("Connexion perdue.", "Connection lost.") };
    if (!res || !res.ok) {
      flash(data.error ?? tr("Action impossible, réessaie.", "Action not possible, try again."));
      return null;
    }
    return data;
  }
  async function folderAction(body: Record<string, unknown>): Promise<any> {
    const res = await fetch("/api/spark/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId, ...body }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : { error: tr("Connexion perdue.", "Connection lost.") };
    if (!res || !res.ok) {
      flash(data.error ?? tr("Action impossible, réessaie.", "Action not possible, try again."));
      return null;
    }
    return data;
  }
  function patchConv(id: string, patch: Partial<WorkspaceConversation>) {
    setConvs((c) => c.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }

  function renameConv(c: WorkspaceConversation) {
    closeMenus();
    setPrompt({
      title: tr("Renommer la conversation", "Rename the conversation"),
      label: tr("Nouveau titre", "New title"),
      value: c.title,
      max: 80,
      goLabel: tr("Renommer", "Rename"),
      onGo: async (v) => {
        if (await convAction({ action: "rename", id: c.id, title: v })) patchConv(c.id, { title: v });
      },
    });
  }
  async function duplicateConv(c: WorkspaceConversation) {
    closeMenus();
    const d = await convAction({ action: "duplicate", id: c.id });
    if (d?.conversation) {
      setConvs((list) => [{ ...d.conversation, pinned: false, archived: false, folderId: null, shared: false }, ...list]);
      flash(tr("Conversation dupliquée", "Conversation duplicated"));
    }
  }
  async function pinConv(c: WorkspaceConversation) {
    closeMenus();
    if (!rights.pin && !c.pinned) return flash(tr("Épingler est inclus dès le forfait Pro.", "Pinning is included from the Pro plan."));
    if (await convAction({ action: "pin", id: c.id, value: !c.pinned })) patchConv(c.id, { pinned: !c.pinned });
  }
  async function archiveConv(c: WorkspaceConversation) {
    closeMenus();
    if (await convAction({ action: "archive", id: c.id, value: !c.archived })) {
      patchConv(c.id, { archived: !c.archived });
      flash(c.archived ? tr("Conversation restaurée", "Conversation restored") : tr("Conversation archivée", "Conversation archived"));
      if (!c.archived && c.id === activeId) newConversation();
    }
  }
  async function moveConv(c: WorkspaceConversation, folderId: string | null) {
    closeMenus();
    if (await convAction({ action: "move", id: c.id, folderId })) {
      patchConv(c.id, { folderId });
      if (folderId) setOpenFolders((o) => ({ ...o, [folderId]: true }));
      flash(
        folderId
          ? tr(`Déplacée dans « ${folders.find((f) => f.id === folderId)?.name ?? "dossier"} »`, `Moved to "${folders.find((f) => f.id === folderId)?.name ?? "folder"}"`)
          : tr("Retirée du dossier", "Removed from the folder")
      );
    }
  }
  function deleteConv(c: WorkspaceConversation) {
    closeMenus();
    setConfirm({
      title: tr("Supprimer cette conversation ?", "Delete this conversation?"),
      text: tr(`« ${c.title} » sera supprimée. Tu ne pourras pas la récupérer.`, `"${c.title}" will be deleted. You won't be able to get it back.`),
      goLabel: tr("Supprimer", "Delete"),
      onGo: async () => {
        if (await convAction({ action: "delete", ids: [c.id] })) {
          setConvs((list) => list.filter((x) => x.id !== c.id));
          if (c.id === activeId) newConversation();
          flash(tr("Conversation supprimée", "Conversation deleted"));
        }
      },
    });
  }
  async function fetchMessages(id: string): Promise<Msg[]> {
    if (id === activeId && messages.length < 50) return messages;
    const r = await fetch(`/api/quests/chat?conversationId=${encodeURIComponent(id)}&all=1`).catch(() => null);
    const d = r && r.ok ? await r.json() : { messages: [] };
    return Array.isArray(d.messages) ? d.messages : [];
  }
  async function exportConv(c: WorkspaceConversation) {
    closeMenus();
    if (!rights.exportConv) return flash(tr("Exporter est inclus dès le forfait Pro.", "Exporting is included from the Pro plan."));
    const msgs = await fetchMessages(c.id);
    const body = msgs.map((m) => `### ${m.role === "user" ? firstName || tr("Moi", "Me") : "Spark"}\n\n${m.text}`).join("\n\n---\n\n");
    downloadText(`${safeFileName(c.title)}.md`, tr(`# ${c.title}\n\nProjet : ${projectTitle}\n\n${body}\n`, `# ${c.title}\n\nProject: ${projectTitle}\n\n${body}\n`));
  }
  function summarizeConv(c: WorkspaceConversation) {
    closeMenus();
    if (!rights.summarize) return flash(tr("Résumer est inclus dès le forfait Pro.", "Summarizing is included from the Pro plan."));
    if (c.id !== activeId) openConversation(c.id);
    // Envoyé une fois la conversation chargée (voir l'effet plus bas).
    setPendingSummary(c.id);
  }
  useEffect(() => {
    if (pendingSummary && pendingSummary === activeId && loadedFor === activeId && !msgsLoading && !busy) {
      setPendingSummary(null);
      send({ text: tr("Résume cette conversation en points clés, puis dis-moi la prochaine action concrète.", "Summarize this conversation in key points, then tell me the next concrete action."), bare: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSummary, activeId, loadedFor, msgsLoading, busy]);
  async function openShare(c: WorkspaceConversation) {
    closeMenus();
    if (!rights.share) return flash(tr("Partager est inclus dès le forfait Pro.", "Sharing is included from the Pro plan."));
    const d = await convAction({ action: "share", id: c.id, value: true });
    if (d) {
      if (c.id !== activeId) openConversation(c.id);
      setView("chat");
      setShareInfo({ id: c.id, token: d.token ?? null });
      patchConv(c.id, { shared: true });
      setPlusOpen(true);
      setPanel("share");
    }
  }
  async function stopShare() {
    if (!shareInfo) return;
    if (await convAction({ action: "share", id: shareInfo.id, value: false })) {
      patchConv(shareInfo.id, { shared: false });
      setShareInfo({ id: shareInfo.id, token: null });
      flash(tr("Le lien ne marche plus", "The link no longer works"));
    }
  }

  function newFolder() {
    closeMenus();
    if (folders.length >= rights.maxFolders) {
      return flash(
        tier < 2
          ? tr(`Ton forfait permet ${rights.maxFolders} dossiers. Plus de dossiers dès le forfait supérieur.`, `Your plan allows ${rights.maxFolders} folders. More folders from the plan above.`)
          : tr(`Tu as atteint ${rights.maxFolders} dossiers.`, `You've reached ${rights.maxFolders} folders.`)
      );
    }
    setPrompt({
      title: tr("Nouveau dossier", "New folder"),
      label: tr("Nom du dossier", "Folder name"),
      value: "",
      max: 40,
      goLabel: tr("Créer", "Create"),
      onGo: async (v) => {
        const d = await folderAction({ action: "create", name: v });
        if (d?.folder) {
          setFolders((f) => [...f, d.folder]);
          setOpenFolders((o) => ({ ...o, [d.folder.id]: true }));
        }
      },
    });
  }
  function renameFolder(f: WorkspaceFolder) {
    closeMenus();
    setPrompt({
      title: tr("Renommer le dossier", "Rename the folder"),
      label: tr("Nom du dossier", "Folder name"),
      value: f.name,
      max: 40,
      goLabel: tr("Renommer", "Rename"),
      onGo: async (v) => {
        if (await folderAction({ action: "rename", id: f.id, name: v })) setFolders((list) => list.map((x) => (x.id === f.id ? { ...x, name: v } : x)));
      },
    });
  }
  function deleteFolder(f: WorkspaceFolder) {
    closeMenus();
    setConfirm({
      title: tr(`Supprimer le dossier « ${f.name} » ?`, `Delete the folder "${f.name}"?`),
      text: tr("Ses conversations ne sont pas supprimées : elles reviennent dans ta liste.", "Its conversations are not deleted: they go back into your list."),
      goLabel: tr("Supprimer le dossier", "Delete the folder"),
      onGo: async () => {
        if (await folderAction({ action: "delete", id: f.id })) {
          setFolders((list) => list.filter((x) => x.id !== f.id));
          setConvs((list) => list.map((c) => (c.folderId === f.id ? { ...c, folderId: null } : c)));
        }
      },
    });
  }
  function deleteAll() {
    setConfirm({
      title: tr("Supprimer toutes tes conversations ?", "Delete all your conversations?"),
      text: tr("Cette action est définitive :", "This action is final:"),
      list: en
        ? [
            `the ${convs.length} conversations of this project will be erased`,
            "your folders will remain, empty",
            "your plan, actions and competition are not affected",
          ]
        : [
            `les ${convs.length} conversations de ce projet seront effacées`,
            "tes dossiers resteront, vides",
            "ton plan, tes actions et ta concurrence ne sont pas touchés",
          ],
      typeWord: true,
      goLabel: tr("Tout supprimer", "Delete everything"),
      onGo: async () => {
        if (await convAction({ action: "deleteAll", ideaId, confirm: "SUPPRIMER" })) {
          setConvs([]);
          newConversation();
          setView("chat");
          flash(tr("Toutes les conversations sont supprimées", "All conversations are deleted"));
        }
      },
    });
  }
  function deleteSelected() {
    const ids = Object.keys(selected).filter((k) => selected[k]);
    if (!ids.length) return;
    setConfirm({
      title: tr(`Supprimer ${ids.length} conversation${ids.length > 1 ? "s" : ""} ?`, `Delete ${ids.length} conversation${ids.length > 1 ? "s" : ""}?`),
      text: tr("Tu ne pourras pas les récupérer.", "You won't be able to get them back."),
      goLabel: tr("Supprimer", "Delete"),
      onGo: async () => {
        if (await convAction({ action: "delete", ids })) {
          const gone = new Set(ids);
          setConvs((list) => list.filter((c) => !gone.has(c.id)));
          if (activeId && gone.has(activeId)) newConversation();
          setSelected({});
          setSelecting(false);
          setView("all");
        }
      },
    });
  }
  async function rate(i: number, useful: boolean) {
    setRated((r) => ({ ...r, [i]: useful ? "up" : "down" }));
    fetch("/api/spark/rating", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: activeId, useful, excerpt: messages[i]?.text ?? "" }),
    }).catch(() => undefined);
    flash(useful ? tr("Merci, c'est noté", "Thanks, noted") : tr("Merci, on va s'améliorer", "Thanks, we'll improve"));
  }
  function copy(text: string) {
    if (!navigator.clipboard) return flash(tr("Copie impossible", "Can't copy"));
    navigator.clipboard.writeText(plainText(text)).then(
      () => flash(tr("Copié", "Copied")),
      () => flash(tr("Copie impossible", "Can't copy"))
    );
  }
  async function shareAnswer(text: string) {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string }) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: `Spark · ${projectTitle}`, text: plainText(text) });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    }
    copy(text);
  }

  // --- Rendu d'une ligne de conversation ---
  function renderRow(c: WorkspaceConversation) {
    return (
      <div key={c.id} className={`sw-row${c.id === activeId && view === "chat" ? " on" : ""}`} onClick={() => openConversation(c.id)}>
        <span className="sw-row-ic">
          <Icon d={c.pinned ? I.pin : c.shared ? I.share : I.chat} size={14} />
        </span>
        <span className="sw-row-t">{c.title}</span>
        <button
          className="sw-row-dots"
          aria-label={tr("Plus d'actions", "More actions")}
          onClick={(e) => {
            e.stopPropagation();
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            setPlusOpen(false);
            setPanel(null);
            setFolderDots(null);
            setDots({ id: c.id, x: Math.min(r.right + 6, window.innerWidth - 250), y: Math.min(r.top, window.innerHeight - 380), sub: false });
          }}
        >
          <Icon d={I.dots} />
        </button>
      </div>
    );
  }

  const dotsConv = dots ? convs.find((c) => c.id === dots.id) ?? null : null;
  const connectorCount =
    (sources.marche ? 1 : 0) + (tier >= 2 && sources.bodacc ? 1 : 0) + (tier >= 3 && sources.actus ? 1 : 0) + (tier >= 3 && sources.concurrents ? 1 : 0);
  const shareUrl = shareInfo?.token && typeof window !== "undefined" ? `${window.location.origin}/c/${shareInfo.token}` : "";

  // Liste « Toutes les conversations ».
  const allList = useMemo(() => {
    const q = allSearch.trim().toLowerCase();
    const list = convs.filter((c) => {
      if (allFilter === "archived") {
        if (!c.archived) return false;
      } else if (c.archived) return false;
      if (allFilter === "pinned" && !c.pinned) return false;
      if (allFilter.startsWith("f:") && c.folderId !== allFilter.slice(2)) return false;
      return !q || c.title.toLowerCase().includes(q);
    });
    return sortBy === "name" ? [...list].sort((a, b) => a.title.localeCompare(b.title, "fr")) : list;
  }, [convs, allFilter, allSearch, sortBy]);

  const sidebar = (
    <aside className={`sw-side${isMobile ? " mobile" : ""}${isMobile && drawer ? " open" : ""}`}>
      {navMode ? (
        <>
          <div className="sw-side-top">
            <button className="sw-ib" onClick={() => setNavMode(false)} title={tr("Revenir aux conversations", "Back to conversations")}>
              <Icon d={I.back} />
            </button>
            <span className="sw-brand">{tr("Menu", "Menu")}</span>
          </div>
          <nav className="sw-nav">
            <Link href="/dashboard/ideas" prefetch={false} className="sw-nav-i">
              {tr("Accueil", "Home")}
            </Link>
            {navProjects && navProjects.length > 0 && (
              <>
                <div className="sw-sec">{tr("Projets", "Projects")}</div>
                {navProjects.map((p) => (
                  <Link
                    key={p.id}
                    href={
                      p.hidden
                        ? `/dashboard/ideas?unlock=${encodeURIComponent(p.id)}&next=${encodeURIComponent(`/dashboard/ai?idea=${p.id}`)}`
                        : `/dashboard/ai?idea=${encodeURIComponent(p.id)}`
                    }
                    prefetch={false}
                    className={`sw-nav-i${p.id === ideaId ? " on" : ""}`}
                  >
                    {p.title}
                    {p.hidden ? " · PIN" : ""}
                  </Link>
                ))}
                <div className="sw-sec">{tr("Ce projet", "This project")}</div>
              </>
            )}
            {(en ? NAV_ITEMS_EN : NAV_ITEMS).filter((n) => n.href !== "/dashboard/ai").map((n) => (
              <Link key={n.href} href={`${n.href}${ideaQ}`} prefetch={false} className="sw-nav-i">
                {n.label}
              </Link>
            ))}
            {/* Spark en bas, en grand, avec le logo, comme dans le menu des
                autres pages (23/12). Ici on y est déjà : retour aux discussions. */}
            {trial && (
              <Link href="/dashboard/bilan" prefetch={false} className="sw-nav-i">
                {tr("Bilan et forfaits", "Summary and plans")}
              </Link>
            )}
            <button className="sw-spark-card" onClick={() => setNavMode(false)}>
              <BrandLogo size={44} />
              <span className="txt">
                <b>Spark</b>
                <small>{tr("Ton IA, elle connaît ton projet", "Your AI, it knows your project")}</small>
              </span>
              <span aria-hidden className="chev">›</span>
            </button>
            <Link href={`/dashboard/settings${ideaQ}`} prefetch={false} className="sw-nav-i muted">
              {tr("Paramètres", "Settings")}
            </Link>
            <div className="sw-navacct">
              <AccountFooter settingsHref={`/dashboard/settings${ideaQ}`} />
            </div>
          </nav>
        </>
      ) : (
        <>
          <div className="sw-side-top">
            <button className="sw-ib" onClick={() => setNavMode(true)} title={tr("Menu du site", "Site menu")}>
              <Icon d={I.back} />
            </button>
            <span className="sw-brand" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <BrandMark size={22} />
              Spark
            </span>
            <span className="sw-flex" />
            <button className="sw-ib" onClick={toggleSide} title={isMobile ? tr("Fermer", "Close") : tr("Masquer la barre latérale (⌘B)", "Hide the sidebar (⌘B)")}>
              <Icon d={isMobile ? I.close : I.side} />
            </button>
          </div>
          {/* 25/12 : en haut, comme Claude : nouvelle conversation, recherche,
              conversations, documents et « Plus ». */}
          <nav className="sw-tnav">
            <button className="sw-ni new" onClick={newConversation}>
              <span className="sw-ni-plus">
                <Icon d={I.plus} size={13} />
              </span>
              {tr("Nouvelle conversation", "New conversation")}
              {!isMobile && <kbd>⌘⇧O</kbd>}
            </button>
            <label className="sw-search">
              <Icon d={I.search} size={14} />
              <input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Rechercher une conversation", "Search a conversation")} />
              {!isMobile && <kbd>⌘K</kbd>}
            </label>
            <button
              className={`sw-ni${view === "all" ? " on" : ""}`}
              onClick={() => {
                setAllFilter("all");
                setView("all");
                setDrawer(false);
              }}
            >
              <Icon d={I.chat} size={16} />
              {tr("Conversations", "Conversations")}
            </button>
            <button
              className={`sw-ni${view === "docs" ? " on" : ""}`}
              onClick={() => {
                setView("docs");
                setDrawer(false);
              }}
            >
              <Icon d={I.doc} size={16} />
              {tr("Documents", "Documents")}
            </button>
            <button className={`sw-ni${sideMenu?.kind === "plus" ? " on" : ""}`} onClick={(e) => {
                e.stopPropagation();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setDots(null);
                setFolderDots(null);
                setPlusOpen(false);
                setPanel(null);
                setModelOpen(false);
                setSideMenu((m) => (m?.kind === "plus" ? null : { kind: "plus", x: Math.min(r.right + 6, window.innerWidth - 260), y: Math.min(r.top, window.innerHeight - 300) }));
              }}>
              <Icon d={I.dots} size={16} />
              {tr("Plus", "More")}
              <span className="sw-ni-chev">
                <Icon d={I.chevR} size={12} />
              </span>
            </button>
          </nav>

          <div className="sw-list" ref={listRef} onScroll={syncListScroll}>
            {!listLoaded ? (
              <div className="sw-empty-s">{tr("Chargement…", "Loading…")}</div>
            ) : searching ? (
              <>
                <div className="sw-sec">{tr("Résultats", "Results")}</div>
                {searchResults.length === 0 ? <div className="sw-empty-s">{tr("Aucune conversation trouvée", "No conversation found")}</div> : searchResults.map(renderRow)}
              </>
            ) : (
              <>
                {ready && pinned.length > 0 && (
                  <>
                    <div className="sw-sec">{tr("Épinglées", "Pinned")}</div>
                    {pinned.map(renderRow)}
                  </>
                )}
                {ready && (
                  <>
                    <div className="sw-sec">
                      {tr("Dossiers", "Folders")}
                      <button className="sw-sec-btn" onClick={newFolder} title={tr("Nouveau dossier", "New folder")}>
                        <Icon d={I.plus} size={13} />
                      </button>
                    </div>
                    {folders.length === 0 && <div className="sw-empty-s">{tr("Range tes conversations par thème.", "Organize your conversations by topic.")}</div>}
                    {folders.map((f) => {
                      const inside = live.filter((c) => c.folderId === f.id);
                      const open = !!openFolders[f.id];
                      return (
                        <div key={f.id}>
                          <div className="sw-row folder" onClick={() => setOpenFolders((o) => ({ ...o, [f.id]: !open }))}>
                            <span className={`sw-chev${open ? " open" : ""}`}>
                              <Icon d={I.chevR} size={12} />
                            </span>
                            <Icon d={I.folder} size={14} />
                            <span className="sw-row-t">{f.name}</span>
                            <span className="sw-count">{inside.length}</span>
                            <button
                              className="sw-row-dots"
                              aria-label={tr("Actions du dossier", "Folder actions")}
                              onClick={(e) => {
                                e.stopPropagation();
                                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                setDots(null);
                                setFolderDots({ id: f.id, x: Math.min(r.right + 6, window.innerWidth - 220), y: r.top });
                              }}
                            >
                              <Icon d={I.dots} />
                            </button>
                          </div>
                          {open && (
                            <div className="sw-inside">
                              {inside.length === 0 ? <div className="sw-empty-s">{tr("Vide : utilise « ⋯ » puis « Déplacer ».", "Empty: use \"⋯\" then \"Move\".")}</div> : inside.map(renderRow)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
                <div className="sw-sec">
                  {tr("Récentes", "Recent")}
                  <button className={`sw-sec-btn${sideMenu?.kind === "sort" ? " on" : ""}`} title={tr("Trier et afficher", "Sort and show")} onClick={(e) => {
                e.stopPropagation();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setDots(null);
                setFolderDots(null);
                setPlusOpen(false);
                setPanel(null);
                setModelOpen(false);
                setSideMenu((m) => (m?.kind === "sort" ? null : { kind: "sort", x: Math.min(r.right - 230, window.innerWidth - 260), y: Math.min(r.top, window.innerHeight - 300) }));
              }}>
                    <Icon d={I.sort} size={14} />
                  </button>
                </div>
                {recent.length === 0 && <div className="sw-empty-s">{tr("Pas encore de conversation.", "No conversation yet.")}</div>}
                {recent.map(renderRow)}
                {convs.length > 0 && (
                  <button
                    className="sw-more"
                    onClick={() => {
                      setAllFilter("all");
                      setView("all");
                      setDrawer(false);
                    }}
                  >
                    <Icon d={I.list} size={14} />
                    {tr("Voir plus", "See more")}
                    <span className="sw-count">{live.length}</span>
                  </button>
                )}
              </>
            )}
          </div>
          {canScrollList && (
            <button className="sw-scrolldown" title={tr("Descendre", "Scroll down")} onClick={() => listRef.current?.scrollBy({ top: 320, behavior: "smooth" })}>
              <Icon d={I.chevD} size={14} />
            </button>
          )}

          <div className="sw-foot">
            <AccountFooter settingsHref={`/dashboard/settings${ideaQ}`} />
          </div>
        </>
      )}
    </aside>
  );

  const showSide = isMobile ? drawer : sideOpen;

  return (
    <div className={`sw-root${rpFor !== null && messages[rpFor]?.research ? " rp-open" : ""}${bigText ? " sw-big" : ""}`} onClick={closeMenus}>
      <style>{CSS + PROFILE_CSS}</style>
      <input ref={fileRef} type="file" accept={ACCEPTED.join(",")} hidden onChange={onFile} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />

      {showSide && sidebar}
      {isMobile && drawer && <div className="sw-scrim" onClick={() => setDrawer(false)} />}

      <main className="sw-main">
        <header className="sw-head">
          {(!showSide || isMobile) && (
            <button className="sw-ib" onClick={(e) => (e.stopPropagation(), toggleSide())} title={tr("Afficher les conversations (⌘B)", "Show conversations (⌘B)")}>
              <Icon d={isMobile ? I.menu : I.side} />
            </button>
          )}
          <div className="sw-title">
            {view === "all" ? tr("Toutes tes conversations", "All your conversations") : view === "docs" ? tr("Documents", "Documents") : active ? active.title : tr("Nouvelle conversation", "New conversation")}
            {view === "chat" && activeFolder && <span> {tr(`dans « ${activeFolder.name} »`, `in "${activeFolder.name}"`)}</span>}
          </div>
          <span className="sw-flex" />
          {view === "chat" && lastResearch >= 0 && rpFor === null && (
            <button className="sw-tbtn" onClick={(e) => (e.stopPropagation(), setRpFor(lastResearch))}>
              <Icon d={I.globe} size={14} />
              <span className="lbl">{tr("Recherche", "Research")}</span>
            </button>
          )}
          {view === "chat" && active && (
            <button
              className="sw-tbtn"
              onClick={(e) => {
                e.stopPropagation();
                if (!rights.share) return flash(tr("Partager est inclus dès le forfait Pro.", "Sharing is included from the Pro plan."));
                openShare(active);
              }}
            >
              <Icon d={I.share} size={14} />
              <span className="lbl">{tr("Partager", "Share")}</span>
              {!rights.share && <Icon d={I.lock} size={11} />}
            </button>
          )}
        </header>

        {view === "all" ? (
          <section className="sw-all" onClick={(e) => e.stopPropagation()}>
            <div className="sw-all-in">
              <div className="sw-all-tools">
                <label className="sw-search big">
                  <Icon d={I.search} size={14} />
                  <input value={allSearch} onChange={(e) => setAllSearch(e.target.value)} placeholder={tr("Rechercher dans toutes tes conversations", "Search all your conversations")} />
                </label>
                <button
                  className="sw-btn"
                  onClick={() => {
                    setSelecting((s) => !s);
                    setSelected({});
                  }}
                >
                  {selecting ? tr("Annuler", "Cancel") : tr("Sélectionner", "Select")}
                </button>
              </div>
              <div className="sw-chips">
                {[
                  { id: "all", label: tr("Toutes", "All") },
                  ...(ready && rights.pin ? [{ id: "pinned", label: tr("Épinglées", "Pinned") }] : []),
                  ...folders.map((f) => ({ id: `f:${f.id}`, label: f.name })),
                  ...(ready ? [{ id: "archived", label: tr("Archivées", "Archived") }] : []),
                ].map((ch) => (
                  <button key={ch.id} className={allFilter === ch.id ? "on" : ""} onClick={() => setAllFilter(ch.id)}>
                    {ch.label}
                  </button>
                ))}
                <span className="sw-flex" />
                <button
                  className="sw-sortbtn"
                  title={tr("Trier", "Sort")}
                  onClick={() => {
                    const v = sortBy === "date" ? "name" : "date";
                    setSortBy(v);
                    save(LS.sort, v);
                  }}
                >
                  <Icon d={I.sort} size={13} />
                  {sortBy === "name" ? tr("Nom (A → Z)", "Name (A → Z)") : tr("Les plus récentes", "Most recent")}
                </button>
              </div>
              {selecting && (
                <div className="sw-selbar">
                  <span>{tr(`${Object.values(selected).filter(Boolean).length} sélectionnée(s)`, `${Object.values(selected).filter(Boolean).length} selected`)}</span>
                  <button className="sw-btn danger" onClick={deleteSelected}>
                    {tr("Supprimer", "Delete")}
                  </button>
                </div>
              )}
              <div className="sw-all-list">
                {allList.length === 0 && <div className="sw-empty-s pad">{tr("Aucune conversation ici.", "No conversation here.")}</div>}
                {allList.map((c) => (
                  <div
                    key={c.id}
                    className="sw-arow"
                    onClick={() => (selecting ? setSelected((s) => ({ ...s, [c.id]: !s[c.id] })) : c.archived ? archiveConv(c) : openConversation(c.id))}
                  >
                    {selecting && <span className={`sw-cb${selected[c.id] ? " on" : ""}`}>{selected[c.id] && <Icon d={I.check} size={11} />}</span>}
                    <div className="sw-arow-t">
                      <b>{c.title}</b>
                      <span>
                        {c.pinned ? tr("Épinglée · ", "Pinned · ") : ""}
                        {c.folderId ? tr(`Dans « ${folders.find((f) => f.id === c.folderId)?.name ?? "dossier"} » · `, `In "${folders.find((f) => f.id === c.folderId)?.name ?? "folder"}" · `) : ""}
                        {c.archived ? tr("Archivée, clique pour la restaurer", "Archived, click to restore") : dateGroup(c.updatedAt, en)}
                      </span>
                    </div>
                    {!selecting && (
                      <button
                        className="sw-row-dots show"
                        onClick={(e) => {
                          e.stopPropagation();
                          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          setDots({ id: c.id, x: Math.min(r.left - 240, window.innerWidth - 250), y: Math.min(r.top, window.innerHeight - 380), sub: false });
                        }}
                      >
                        <Icon d={I.dots} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {rights.keepConversations !== null && (
                <p className="sw-note">
                  {en
                    ? `Your plan keeps your last ${rights.keepConversations} conversations. Beyond that, ones you haven't opened in 4 months are erased. Put a conversation in a folder${rights.pin ? " or pin it" : ""} to keep it forever.`
                    : `Ton forfait garde tes ${rights.keepConversations} dernières conversations. Au-delà, celles que tu n'as pas ouvertes depuis 4 mois sont effacées. Range une conversation dans un dossier${rights.pin ? " ou épingle-la" : ""} pour la garder pour toujours.`}
                </p>
              )}
              {convs.length > 0 && (
                <div className="sw-danger-zone">
                  <span>{tr("Effacer toutes les conversations de ce projet", "Erase all conversations of this project")}</span>
                  <button className="sw-btn danger" onClick={deleteAll}>
                    {tr("Tout supprimer", "Delete everything")}
                  </button>
                </div>
              )}
            </div>
          </section>
        ) : view === "docs" ? (
          <section className="sw-all" onClick={(e) => e.stopPropagation()}>
            <div className="sw-all-in">
              <p className="sw-docs-sub">
                {tr(`Tout ce que Spark a préparé pour « ${projectTitle} », au même endroit.`, `Everything Spark prepared for “${projectTitle}”, in one place.`)}
              </p>
              <div className="sw-docs">
                {[
                  { ic: I.chart, name: tr("Analyse", "Analysis"), desc: tr("Ton marché, tes clients et tes chiffres", "Your market, customers and figures"), href: "/dashboard/analyse" },
                  { ic: I.doc, name: "Business plan", desc: tr("Ton plan complet, à télécharger en PDF", "Your full plan, downloadable as PDF"), href: "/dashboard/plan" },
                  { ic: I.shield, name: tr("Actus & règles", "News & rules"), desc: tr("Les règles et les actualités de ton secteur", "Rules and news for your sector"), href: "/dashboard/actus" },
                  { ic: I.map, name: tr("Carte du projet", "Project map"), desc: tr("Toutes les étapes de ton projet", "All the steps of your project"), href: "/dashboard" },
                  { ic: I.search, name: tr("Concurrence", "Competition"), desc: tr("La liste de tes concurrents", "Your list of competitors"), href: "/dashboard/concurrence" },
                ].map((d) => (
                  <Link key={d.href} href={`${d.href}${ideaQ}`} prefetch={false} className="sw-doc">
                    <span className="sw-doc-ic">
                      <Icon d={d.ic} size={18} />
                    </span>
                    <b>{d.name}</b>
                    <small>{d.desc}</small>
                    <span className="sw-doc-go">
                      <Icon d={I.chevR} size={13} />
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        ) : (
          <>
            <div className="sw-thread" ref={threadRef}>
              <div className="sw-thread-in">
                {msgsLoading && messages.length === 0 ? (
                  <div className="sw-empty-s pad">{tr("Chargement de la conversation…", "Loading the conversation…")}</div>
                ) : messages.length === 0 ? (
                  <div className="sw-hello">
                    <BrandLogo size={72} style={{ margin: "0 auto 16px" }} />
                    <h1>
                      {firstName ? (
                        <>
                          {tr("Bonjour", "Hello")}{" "}
                          <span className={greetName.className || undefined} style={greetName.vars as CSSProperties}>
                            {firstName}
                          </span>
                          {tr(", on avance ?", ", shall we move forward?")}
                        </>
                      ) : (
                        tr("On avance sur ton projet ?", "Shall we move forward on your project?")
                      )}
                    </h1>
                    <p>{tr(`Spark connaît ton projet « ${projectTitle} », ton plan, tes actions et les chiffres de ton marché.`, `Spark knows your project "${projectTitle}", your plan, your actions and your market figures.`)}</p>
                    {/* 25/12 : 4 petits rectangles, comme Claude. Les 3 phrases d'origine
                        sont gardées ; la 4e lance une recherche sur le web (Élite). */}
                    <div className="sw-cards">
                      {(en
                        ? [
                            { ic: I.flag, k: "Next step", text: "What is my most important next step?" },
                            { ic: I.euro, k: "Profitability", text: "How many clients a day do I need to be profitable?" },
                            { ic: I.shield, k: "Risks", text: "What could make my project fail?" },
                            { ic: I.globe, k: "Web search", text: "Find the grants and funding for my project", web: true },
                          ]
                        : [
                            { ic: I.flag, k: "Prochaine étape", text: "Quelle est ma prochaine étape la plus importante ?" },
                            { ic: I.euro, k: "Rentabilité", text: "Combien de clients par jour il me faut pour être rentable ?" },
                            { ic: I.shield, k: "Risques", text: "Qu'est-ce qui pourrait faire échouer mon projet ?" },
                            { ic: I.globe, k: "Recherche sur le web", text: "Trouve les aides et les financements pour mon projet", web: true },
                          ]
                      ).map((c) => (
                        <button
                          key={c.k}
                          className={`sw-card${c.web && !canWeb ? " locked" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!c.web) return send({ text: c.text });
                            if (!canWeb) return flash(tr("La recherche sur le web est incluse dès le forfait Élite.", "Web search is included from the Élite plan."));
                            // La recherche se fait avec Opus 5.5 (ou Fable 5.2).
                            if (!sparkModeSearchesWeb(mode)) {
                              setMode("puissant");
                              save(LS.mode, "puissant");
                            }
                            setWeb(true);
                            save(LS.web, "1");
                            setInput(c.text);
                            inputRef.current?.focus();
                          }}
                        >
                          <span className="sw-card-ic">
                            <Icon d={c.ic} size={16} />
                          </span>
                          <span className="txt">
                            <b>
                              {c.k}
                              {c.web && !canWeb && (
                                <span className="sw-lock">
                                  <Icon d={I.lock} size={11} />
                                  Élite
                                </span>
                              )}
                            </b>
                            <small>{c.text}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m, i) =>
                    m.role === "user" ? (
                      <div key={i} className="sw-msg user">
                        <div className="sw-bubble">
                          {m.imagePreview && <img src={m.imagePreview} alt={tr("Photo jointe", "Attached photo")} />}
                          {m.text}
                        </div>
                        <div className="sw-acts">
                          <button onClick={(e) => (e.stopPropagation(), copy(m.text))}>
                            <Icon d={I.copy} size={13} />
                            {tr("Copier", "Copy")}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setInput(m.text);
                              inputRef.current?.focus();
                            }}
                          >
                            <Icon d={I.edit} size={13} />
                            {tr("Modifier", "Edit")}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div key={i} className="sw-msg ai">
                        <div className="sw-ai-logo">
                          <BrandMark size={22} />
                        </div>
                        <div className="sw-ai-body">
                          {m.research && (
                            <button className={`sw-srcpill${rpFor === i ? " on" : ""}`} onClick={(e) => (e.stopPropagation(), setRpFor(rpFor === i ? null : i))}>
                              <Icon d={I.globe} size={13} />
                              {tr("A cherché sur le web", "Searched the web")}
                              {m.research.sources.length > 0 && ` · ${m.research.sources.length} source${m.research.sources.length > 1 ? "s" : ""}`}
                              <Icon d={I.chevR} size={12} />
                            </button>
                          )}
                          <SparkMarkdown text={m.text} />
                          <div className="sw-acts">
                            <button onClick={(e) => (e.stopPropagation(), copy(m.text))}>
                              <Icon d={I.copy} size={13} />
                              {tr("Copier", "Copy")}
                            </button>
                            {i === lastAssistant && i > 0 && messages[i - 1].role === "user" && (
                              <button
                                title={tr("Nouvelle réponse", "New reply")}
                                onClick={(e) => (e.stopPropagation(), send({ text: messages[i - 1].text, retry: true }))}
                                disabled={busy}
                              >
                                <Icon d={I.retry} size={13} />
                                {tr("Réessayer", "Retry")}
                              </button>
                            )}
                            <button onClick={(e) => (e.stopPropagation(), downloadText(`spark-${safeFileName(projectTitle)}.md`, m.text))}>
                              <Icon d={I.download} size={13} />
                              {tr("Télécharger", "Download")}
                            </button>
                            <button onClick={(e) => (e.stopPropagation(), shareAnswer(m.text))}>
                              <Icon d={I.share} size={13} />
                              {tr("Partager", "Share")}
                            </button>
                            <button className={`thumb${rated[i] === "up" ? " on" : ""}`} title={tr("Utile", "Useful")} onClick={(e) => (e.stopPropagation(), rate(i, true))}>
                              <Icon d={I.up} size={13} />
                            </button>
                            <button className={`thumb${rated[i] === "down" ? " on" : ""}`} title={tr("Pas utile", "Not useful")} onClick={(e) => (e.stopPropagation(), rate(i, false))}>
                              <Icon d={I.down} size={13} />
                            </button>
                            {m.mode && <span className="sw-meta">{modeInfo(m.mode).name}</span>}
                          </div>
                        </div>
                      </div>
                    )
                  )
                )}
                {busy && (
                  <div className="sw-msg ai">
                    <div className="sw-ai-logo">
                      <BrandMark size={22} />
                    </div>
                    {canWeb && web && sparkModeSearchesWeb(mode) ? (
                      <div className="sw-searching">
                        <Icon d={I.globe} size={14} />
                        {tr("Spark cherche sur le web…", "Spark is searching the web…")}
                      </div>
                    ) : (
                      <div className="sw-typing">
                        <i />
                        <i />
                        <i />
                      </div>
                    )}
                  </div>
                )}
                {error && (
                  <div className="sw-error">
                    {error}
                    {/tokens en plus/.test(error) ? (
                      <Link href={`/dashboard/settings${ideaQ}&section=usage`} prefetch={false}>
                        {tr("Prendre des tokens en plus →", "Get more tokens →")}
                      </Link>
                    ) : /forfait|Limite|Choose a plan/.test(error) ? (
                      <Link href="/pricing" prefetch={false}>
                        {tr("Voir les forfaits →", "See the plans →")}
                      </Link>
                    ) : (
                      messages.length > 0 &&
                      messages[messages.length - 1].role === "user" &&
                      activeId && (
                        <button className="sw-btn small" onClick={(e) => (e.stopPropagation(), send({ text: messages[messages.length - 1].text, retry: true }))}>
                          {tr("Réessayer", "Retry")}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="sw-composer-wrap" onClick={(e) => e.stopPropagation()}>
              {tokenUsage && !tokenUsage.trial && tokenUsage.limit > 0 && tokenUsage.left / tokenUsage.limit <= 0.1 && !warnHidden && (
                <div className="sw-warn">
                  <Icon d={I.info} size={15} />
                  <span>
                    <b>
                      {tr(
                        `Il te reste ${Math.round((tokenUsage.left / tokenUsage.limit) * 100)} % de tes tokens`,
                        `${Math.round((tokenUsage.left / tokenUsage.limit) * 100)}% of your tokens left`
                      )}
                    </b>
                    {tokenUsage.resetsAt &&
                      ` ${tr("jusqu'au", "until")} ${new Date(tokenUsage.resetsAt).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long" })}`}
                    .
                  </span>
                  <span className="sw-flex" />
                  <button className="sw-warn-go" onClick={() => setUsageOpen(true)}>
                    {tr("Voir", "View")}
                  </button>
                  <button className="sw-warn-x" title={tr("Masquer", "Hide")} onClick={() => setWarnHidden(true)}>
                    <Icon d={I.close} size={12} />
                  </button>
                </div>
              )}
              <div className="sw-composer">
                {(attachment || linkUrl || stepLabel) && (
                  <div className="sw-attach">
                    {attachment && (
                      <span className="sw-pill">
                        <img src={attachment.previewUrl} alt="" />
                        {tr("Photo", "Photo")}
                        <button onClick={() => setAttachment(null)} aria-label={tr("Retirer", "Remove")}>
                          <Icon d={I.close} size={11} />
                        </button>
                      </span>
                    )}
                    {linkUrl && (
                      <span className="sw-pill">
                        <Icon d={I.link} size={12} />
                        {linkUrl.replace(/^https?:\/\//, "").slice(0, 40)}
                        <button onClick={() => setLinkUrl(null)} aria-label={tr("Retirer", "Remove")}>
                          <Icon d={I.close} size={11} />
                        </button>
                      </span>
                    )}
                    {stepLabel && (
                      <span className="sw-pill">
                        <Icon d={I.step} size={12} />
                        {stepLabel.slice(0, 40)}
                        <button onClick={() => setStepLabel(null)} aria-label={tr("Retirer", "Remove")}>
                          <Icon d={I.close} size={11} />
                        </button>
                      </span>
                    )}
                  </div>
                )}
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  rows={1}
                  maxLength={8000}
                  placeholder={
                    isMobile
                      ? tr("Écris à Spark…", "Write to Spark…")
                      : tr("Écris à Spark… (Entrée pour envoyer, Maj + Entrée pour aller à la ligne)", "Write to Spark… (Enter to send, Shift + Enter for a new line)")
                  }
                />
                <div className="sw-bar">
                  <button
                    className={`sw-plus${plusOpen ? " open" : ""}`}
                    aria-label={tr("Ajouter", "Add")}
                    onClick={() => {
                      setDots(null);
                      setPanel(null);
                      setModelOpen(false);
                      setPlusOpen((o) => !o);
                    }}
                  >
                    <Icon d={I.plus} />
                  </button>
                  <button
                    className="sw-chip"
                    onClick={() => {
                      setPlusOpen(true);
                      setPanel(panel === "conn" ? null : "conn");
                    }}
                  >
                    <Icon d={I.plug} size={13} />
                    {tr("Connecteurs", "Connectors")} · {connectorCount}
                  </button>
                  <button
                    className={`sw-chip${canWeb && web ? "" : " off"}`}
                    title={tr("Recherche sur le web", "Web search")}
                    aria-pressed={canWeb && web}
                    onClick={() => {
                      if (!canWeb) return flash(tr("La recherche sur le web est incluse dès le forfait Élite.", "Web search is included from the Élite plan."));
                      const v = !web;
                      setWeb(v);
                      save(LS.web, v ? "1" : "0");
                      // La recherche se fait avec Opus 5.5 (ou Fable 5.2).
                      if (v && !sparkModeSearchesWeb(mode)) {
                        setMode("puissant");
                        save(LS.mode, "puissant");
                        flash(tr("Recherche sur le web avec Claude Opus 5.5", "Web search with Claude Opus 5.5"));
                      }
                    }}
                  >
                    <Icon d={I.globe} size={13} />
                    {tr("Recherche", "Search")}
                    {!canWeb && <Icon d={I.lock} size={11} />}
                  </button>
                  <span className="sw-flex" />
                  <button
                    className={`sw-model${modelOpen ? " open" : ""}`}
                    onClick={() => {
                      setPlusOpen(false);
                      setPanel(null);
                      setModelOpen((o) => !o);
                    }}
                    title={tr("Choisir le modèle", "Choose the model")}
                    aria-expanded={modelOpen}
                  >
                    {modeInfo(mode).name.replace("Claude ", "")}
                    {canDeep && deep && mode !== "rapide" && <span className="sw-model-x"> · {tr("Réflexion", "Thinking")}</span>}
                    <Icon d={I.chevD} size={12} />
                  </button>
                  {canDictate && (
                    <button className={`sw-ib${recording ? " rec" : ""}`} onClick={toggleDictation} title={recording ? tr("Arrêter la dictée", "Stop dictation") : tr("Dicter", "Dictate")}>
                      <Icon d={recording ? I.stop : I.mic} />
                    </button>
                  )}
                  <button className="sw-send" disabled={busy || (!input.trim() && !attachment)} onClick={() => send()} title={tr("Envoyer (Entrée)", "Send (Enter)")}>
                    <Icon d={I.send} />
                  </button>
                </div>

                {plusOpen && !(isMobile && panel) && (
                  <div className="sw-menu sw-plusmenu">
                    <button className="sw-mi" onClick={() => (closeMenus(), fileRef.current?.click())}>
                      <Icon d={I.photo} />
                      <span className="txt">
                        {tr("Ajouter une photo", "Add a photo")}<small>{tr("Devis, local, facture, capture d'écran", "Quote, premises, invoice, screenshot")}</small>
                      </span>
                    </button>
                    {canCamera && (
                      <button className="sw-mi" onClick={() => (closeMenus(), cameraRef.current?.click())}>
                        <Icon d={I.camera} />
                        <span className="txt">{tr("Prendre une photo", "Take a photo")}</span>
                      </button>
                    )}
                    <button className="sw-mi" onClick={() => (rights.readLink ? setPanel(panel === "link" ? null : "link") : flash(tr("Ajouter un lien est inclus dès le forfait Pro.", "Adding a link is included from the Pro plan.")))}>
                      <Icon d={I.link} />
                      <span className="txt">
                        {tr("Ajouter un lien", "Add a link")}<small>{tr("Spark lit la page : annonce, article, site", "Spark reads the page: listing, article, site")}</small>
                      </span>
                      {rights.readLink ? <Icon d={I.chevR} size={12} /> : <span className="sw-lock"><Icon d={I.lock} size={11} />Pro</span>}
                    </button>
                    <button className="sw-mi" onClick={() => setPanel(panel === "step" ? null : "step")} disabled={steps.length === 0}>
                      <Icon d={I.step} />
                      <span className="txt">
                        {tr("Parler d'une étape de mon plan", "Talk about a step of my plan")}<small>{tr("Spark se concentre sur cette étape", "Spark focuses on this step")}</small>
                      </span>
                      <Icon d={I.chevR} size={12} />
                    </button>
                    <div className="sw-sep" />
                    <button className="sw-mi" onClick={() => setPanel(panel === "model" ? null : "model")}>
                      <Icon d={I.spark} />
                      <span className="txt">{tr("Modèle", "Model")}</span>
                      <span className="sw-r">{modeInfo(mode).name.replace("Claude ", "")}</span>
                      <Icon d={I.chevR} size={12} />
                    </button>
                    <button className="sw-mi" onClick={() => setPanel(panel === "conn" ? null : "conn")}>
                      <Icon d={I.plug} />
                      <span className="txt">{tr("Connecteurs", "Connectors")}</span>
                      <span className="sw-r">{tr(`${connectorCount} actif${connectorCount > 1 ? "s" : ""}`, `${connectorCount} active`)}</span>
                      <Icon d={I.chevR} size={12} />
                    </button>
                    <button className="sw-mi" onClick={() => setPanel(panel === "style" ? null : "style")}>
                      <Icon d={I.lines} />
                      <span className="txt">{tr("Style de réponse", "Reply style")}</span>
                      <span className="sw-r">{style === "concis" ? tr("Concis", "Concise") : tr("Détaillé", "Detailed")}</span>
                      <Icon d={I.chevR} size={12} />
                    </button>
                    <button className="sw-mi" onClick={() => setPanel(panel === "voice" ? null : "voice")}>
                      <Icon d={I.speaker} />
                      <span className="txt">
                        {tr("Lecture à voix haute", "Read aloud")}<small>{tr("Spark lit chaque réponse tout seul", "Spark reads every reply on its own")}</small>
                      </span>
                      <span className="sw-r">{readAloud ? tr("Activée", "On") : tr("Désactivée", "Off")}</span>
                      <Icon d={I.chevR} size={12} />
                    </button>
                    <div className="sw-sep" />
                    <button
                      className="sw-mi"
                      disabled={!active}
                      onClick={() => (active ? (rights.share ? openShare(active) : flash(tr("Partager est inclus dès le forfait Pro.", "Sharing is included from the Pro plan."))) : undefined)}
                    >
                      <Icon d={I.share} />
                      <span className="txt">
                        {tr("Partager la conversation", "Share the conversation")}{!active && <small>{tr("Envoie d'abord un message", "Send a message first")}</small>}
                      </span>
                      {rights.share ? <Icon d={I.chevR} size={12} /> : <span className="sw-lock"><Icon d={I.lock} size={11} />Pro</span>}
                    </button>
                  </div>
                )}

                {modelOpen && (
                  <div className="sw-menu sw-modelmenu" role="menu">
                    <div className="sw-mh">{tr("Modèle de Spark", "Spark's model")}</div>
                    {SPARK_CHAT_MODES.map((m) => {
                      const ok = allowedModes.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          role="menuitemradio"
                          aria-checked={mode === m.id}
                          className={`sw-mo${mode === m.id ? " on" : ""}${ok ? "" : " locked"}`}
                          onClick={() => {
                            if (!ok) return flash(tr(`${m.name} est inclus dès le forfait ${m.minTier >= 3 ? "VIP" : "Élite"}.`, `${m.name} is included from the ${m.minTier >= 3 ? "VIP" : "Élite"} plan.`));
                            setMode(m.id);
                            save(LS.mode, m.id);
                            // La recherche sur le web se fait avec Opus 5.5 ou Fable 5.2.
                            if (web && !sparkModeSearchesWeb(m.id)) {
                              setWeb(false);
                              save(LS.web, "0");
                            }
                            setModelOpen(false);
                          }}
                        >
                          <span className="txt">
                            <b>
                              {m.name.replace("Claude ", "")}
                              <em>{en ? m.tagEn : m.tag}</em>
                            </b>
                            <small>{en ? m.descriptionEn : m.description}</small>
                          </span>
                          {ok ? (
                            mode === m.id ? <Icon d={I.check} size={15} /> : null
                          ) : (
                            <span className="sw-lock">
                              <Icon d={I.lock} size={11} />
                              {m.minTier >= 3 ? "VIP" : "Élite"}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <div className="sw-sep" />
                    <button
                      role="menuitemcheckbox"
                      aria-checked={canDeep && deep}
                      className={`sw-mo${canDeep ? "" : " locked"}`}
                      onClick={() => {
                        if (!canDeep) return flash(tr("La réflexion approfondie est incluse dès le forfait Élite.", "Extended thinking is included from the Élite plan."));
                        const v = !deep;
                        setDeep(v);
                        save(LS.deep, v ? "1" : "0");
                        if (v && mode === "rapide") flash(tr("La réflexion approfondie marche avec Sonnet, Opus et Fable.", "Extended thinking works with Sonnet, Opus and Fable."));
                      }}
                    >
                      <span className="sw-mo-ic">
                        <Icon d={I.brain} size={16} />
                      </span>
                      <span className="txt">
                        <b>{tr("Réflexion approfondie", "Extended thinking")}</b>
                        <small>{tr("Spark prend le temps de réfléchir avant de répondre. Utilise plus de tokens.", "Spark takes time to think before answering. Uses more tokens.")}</small>
                      </span>
                      {canDeep ? (
                        <span className={`sw-tg${deep ? " on" : ""}`} aria-hidden />
                      ) : (
                        <span className="sw-lock">
                          <Icon d={I.lock} size={11} />
                          Élite
                        </span>
                      )}
                    </button>
                  </div>
                )}

                {plusOpen && panel && (
                  <div className="sw-menu sw-panel">
                    {panel === "link" && (
                      <>
                        <div className="sw-mh">{tr("Ajouter un lien", "Add a link")}</div>
                        <div className="sw-pbody">
                          <form
                            className="sw-field"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const v = linkDraft.trim();
                              if (!/^https?:\/\/\S+\.\S+/.test(v)) return flash(tr("Colle un lien complet, qui commence par https://", "Paste a full link, starting with https://"));
                              setLinkUrl(v);
                              setLinkDraft("");
                              closeMenus();
                              inputRef.current?.focus();
                            }}
                          >
                            <input value={linkDraft} onChange={(e) => setLinkDraft(e.target.value)} placeholder="https://…" autoFocus />
                            <button className="sw-btn blue">{tr("Ajouter", "Add")}</button>
                          </form>
                          <p>{tr("Spark ouvre la page, lit son texte et s'en sert pour répondre à ton prochain message.", "Spark opens the page, reads its text and uses it to answer your next message.")}</p>
                          <p className="muted">{tr("Exemples : l'annonce d'un local, un article sur une nouvelle loi, le site d'un concurrent. Pages publiques uniquement.", "Examples: a listing for a space, an article about a new law, a competitor's site. Public pages only.")}</p>
                        </div>
                      </>
                    )}
                    {panel === "step" && (
                      <>
                        <div className="sw-mh">{tr("Parler d'une étape de mon plan", "Talk about a step of my plan")}</div>
                        <div className="sw-pbody tight">
                          {steps.map((s, k) => (
                            <button
                              key={k}
                              className={`sw-step${stepLabel === s ? " on" : ""}`}
                              onClick={() => {
                                setStepLabel(s);
                                closeMenus();
                                inputRef.current?.focus();
                              }}
                            >
                              <i>{k + 1}</i>
                              {s}
                            </button>
                          ))}
                          <p className="muted">{tr("Spark se concentre sur l'étape choisie et t'aide à la terminer.", "Spark focuses on the chosen step and helps you finish it.")}</p>
                        </div>
                      </>
                    )}
                    {panel === "model" && (
                      <>
                        <div className="sw-mh">{tr("Modèle de Spark", "Spark's model")}</div>
                        <div className="sw-pbody tight">
                          {SPARK_CHAT_MODES.map((m) => {
                            const ok = allowedModes.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                className={`sw-opt${mode === m.id ? " on" : ""}${ok ? "" : " locked"}`}
                                onClick={() => {
                                  if (!ok) return flash(tr(`${m.name} est inclus dès le forfait ${m.minTier >= 3 ? "VIP" : "Élite"}.`, `${m.name} is included from the ${m.minTier >= 3 ? "VIP" : "Élite"} plan.`));
                                  setMode(m.id);
                                  save(LS.mode, m.id);
                                  if (web && !sparkModeSearchesWeb(m.id)) {
                                    setWeb(false);
                                    save(LS.web, "0");
                                  }
                                }}
                              >
                                <span className="dot" />
                                <span className="txt">
                                  <b>
                                    {m.name} · {en ? m.tagEn : m.tag}
                                  </b>
                                  <small>{en ? m.descriptionEn : m.description}</small>
                                  <span className="sw-gauges">
                                    {tr("Puissance", "Power")} <Meter value={m.power} en={en} /> {tr("Vitesse", "Speed")} <Meter value={m.speed} en={en} />
                                  </span>
                                </span>
                                {!ok && (
                                  <span className="sw-lock">
                                    <Icon d={I.lock} size={11} />
                                    {m.minTier >= 3 ? "VIP" : "Élite"}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                          <p className="muted">{tr("Chaque réponse utilise des tokens de ton forfait, selon sa longueur et le modèle choisi.", "Each reply uses tokens from your plan, depending on its length and the chosen model.")}</p>
                        </div>
                      </>
                    )}
                    {panel === "conn" && (
                      <>
                        <div className="sw-mh">{tr("Sources officielles · gratuites", "Official sources · free")}</div>
                        <div className="sw-pbody tight">
                          {(
                            en
                              ? [
                                  { key: "marche", name: "Your market figures", desc: "INSEE and business register", min: 0 },
                                  { key: "bodacc", name: "Official notices", desc: "BODACC: sales, difficulties among your competitors", min: 2 },
                                  { key: "actus", name: "Rules and grants", desc: "service-public.fr", min: 3 },
                                  { key: "concurrents", name: "Competitors by name", desc: "Names and addresses from your list", min: 3 },
                                ] as const
                              : [
                                  { key: "marche", name: "Chiffres de ton marché", desc: "INSEE et annuaire des entreprises", min: 0 },
                                  { key: "bodacc", name: "Annonces officielles", desc: "BODACC : ventes, difficultés chez tes concurrents", min: 2 },
                                  { key: "actus", name: "Règles et aides", desc: "service-public.fr", min: 3 },
                                  { key: "concurrents", name: "Concurrents par leur nom", desc: "Noms et adresses de ta liste", min: 3 },
                                ] as const
                          ).map((c) => {
                            const ok = tier >= c.min;
                            const on = ok && sources[c.key];
                            return (
                              <div key={c.key} className={`sw-conn${ok ? "" : " locked"}`}>
                                <span className="txt">
                                  <b>{c.name}</b>
                                  <small>{c.desc}</small>
                                </span>
                                {ok ? (
                                  <button
                                    className={`sw-tg${on ? " on" : ""}`}
                                    aria-label={on ? tr("Couper", "Turn off") : tr("Activer", "Turn on")}
                                    onClick={() => {
                                      const next = { ...sources, [c.key]: !sources[c.key] };
                                      setSources(next);
                                      save(LS.sources, JSON.stringify(next));
                                    }}
                                  />
                                ) : (
                                  <Link href="/pricing" prefetch={false} className="sw-lock">
                                    <Icon d={I.lock} size={11} />
                                    {c.min === 2 ? "Élite" : "VIP"}
                                  </Link>
                                )}
                              </div>
                            );
                          })}
                          <div className="sw-mh sub">{tr("Tes comptes", "Your accounts")}</div>
                          {["Google Agenda", "Google Drive"].map((n) => (
                            <div key={n} className="sw-conn locked">
                              <span className="txt">
                                <b>{n}</b>
                              </span>
                              <span className="sw-soon">{tr("Bientôt", "Coming soon")}</span>
                            </div>
                          ))}
                          <p className="muted">{tr("Couper une source donne une réponse plus courte et plus rapide.", "Turning off a source gives a shorter, faster reply.")}</p>
                        </div>
                      </>
                    )}
                    {panel === "style" && (
                      <>
                        <div className="sw-mh">{tr("Style de réponse", "Reply style")}</div>
                        <div className="sw-pbody tight">
                          {(
                            en
                              ? [
                                  { id: "concis", name: "Concise", desc: "The essentials in a few lines. Ideal for a quick question." },
                                  { id: "detaille", name: "Detailed", desc: "Full explanations, step-by-step calculations, next actions." },
                                ] as const
                              : [
                                  { id: "concis", name: "Concis", desc: "L'essentiel en quelques lignes. Idéal pour une question rapide." },
                                  { id: "detaille", name: "Détaillé", desc: "Explications complètes, calculs étape par étape, prochaines actions." },
                                ] as const
                          ).map((o) => (
                            <button
                              key={o.id}
                              className={`sw-opt${style === o.id ? " on" : ""}`}
                              onClick={() => {
                                setStyle(o.id);
                                save(LS.style, o.id);
                              }}
                            >
                              <span className="dot" />
                              <span className="txt">
                                <b>{o.name}</b>
                                <small>{o.desc}</small>
                              </span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {panel === "voice" && (
                      <>
                        <div className="sw-mh">{tr("Lecture à voix haute", "Read aloud")}</div>
                        <div className="sw-pbody">
                          <div className="sw-conn">
                            <span className="txt">
                              <b>{tr("Lire les réponses automatiquement", "Read replies automatically")}</b>
                            </span>
                            <button
                              className={`sw-tg${readAloud ? " on" : ""}`}
                              onClick={() => {
                                const v = !readAloud;
                                setReadAloud(v);
                                save(LS.voice, v ? "1" : "0");
                                if (!v) stopSpeaking();
                              }}
                            />
                          </div>
                          <p>{tr("Quand c'est activé, Spark lit chacune de ses réponses à voix haute dès qu'elle arrive. Pratique quand tu as les mains prises.", "When this is on, Spark reads each of its replies aloud as soon as it arrives. Handy when your hands are busy.")}</p>
                          <div className="sw-seg">
                            {(en
                              ? [
                                  { v: 0.85, l: "Slow" },
                                  { v: 1, l: "Normal" },
                                  { v: 1.2, l: "Fast" },
                                ]
                              : [
                                  { v: 0.85, l: "Lente" },
                                  { v: 1, l: "Normale" },
                                  { v: 1.2, l: "Rapide" },
                                ]
                            ).map((r) => (
                              <button key={r.l} className={voiceRate === r.v ? "on" : ""} onClick={() => setVoiceRate(r.v)}>
                                {r.l}
                              </button>
                            ))}
                          </div>
                          <p className="muted">{tr("La voix est celle de ton appareil. Gratuit : rien ne compte dans tes messages.", "The voice is your device's own. Free: nothing counts against your messages.")}</p>
                        </div>
                      </>
                    )}
                    {panel === "share" && (
                      <>
                        <div className="sw-mh">{tr("Partager la conversation", "Share the conversation")}</div>
                        <div className="sw-pbody">
                          {shareInfo?.token ? (
                            <>
                              <p>{tr("La personne qui ouvre ce lien lit la conversation, sans compte et sans pouvoir écrire.", "Anyone who opens this link reads the conversation, with no account and no ability to write.")}</p>
                              <div className="sw-field">
                                <input value={shareUrl} readOnly onFocus={(e) => e.currentTarget.select()} />
                                <button className="sw-btn blue" onClick={() => navigator.clipboard?.writeText(shareUrl).then(() => flash(tr("Lien copié", "Link copied")))}>
                                  {tr("Copier", "Copy")}
                                </button>
                              </div>
                              <button className="sw-btn danger small" onClick={stopShare}>
                                {tr("Désactiver le lien", "Disable the link")}
                              </button>
                            </>
                          ) : (
                            <>
                              <p>{tr("Le lien est désactivé.", "The link is disabled.")}</p>
                              {active && (
                                <button className="sw-btn blue" onClick={() => openShare(active)}>
                                  {tr("Créer un lien", "Create a link")}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="sw-under">
                <span className="sw-ctx" title={tr("Spark répond pour ce projet", "Spark answers for this project")}>
                  <Icon d={I.map} size={11} />
                  {projectTitle}
                </span>
                <span className="sw-hint">{tr("Spark peut se tromper : vérifie les chiffres importants.", "Spark can make mistakes: check important figures.")}</span>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Menus de la barre de gauche : « Plus » et trier (25/12) */}
      {sideMenu && (
        <div className="sw-menu sw-dots" style={{ left: Math.max(8, sideMenu.x), top: Math.max(8, sideMenu.y) }} onClick={(e) => e.stopPropagation()}>
          {sideMenu.kind === "plus" ? (
            <>
              <button
                className="sw-mi"
                onClick={() => {
                  closeMenus();
                  setAllFilter("archived");
                  setView("all");
                  setDrawer(false);
                }}
              >
                <Icon d={I.archive} />
                <span className="txt">{tr("Conversations archivées", "Archived conversations")}</span>
              </button>
              {ready && (
                <button className="sw-mi" onClick={() => (closeMenus(), newFolder())}>
                  <Icon d={I.folder} />
                  <span className="txt">{tr("Nouveau dossier", "New folder")}</span>
                </button>
              )}
              <button
                className="sw-mi"
                onClick={() => {
                  closeMenus();
                  setView("chat");
                  setDrawer(false);
                  setPlusOpen(true);
                  setPanel("style");
                }}
              >
                <Icon d={I.lines} />
                <span className="txt">{tr("Style des réponses", "Response style")}</span>
                <span className="sw-r">{style === "concis" ? "Concis" : "Détaillé"}</span>
              </button>
              {!isMobile && (
                <button className="sw-mi" onClick={() => (closeMenus(), setSheet("keys"))}>
                  <Icon d={I.key} />
                  <span className="txt">{tr("Raccourcis clavier", "Keyboard shortcuts")}</span>
                </button>
              )}
              <div className="sw-sep" />
              <button className="sw-mi" onClick={() => (closeMenus(), setSheet("info"))}>
                <Icon d={I.info} />
                <span className="txt">
                  {tr("À savoir", "Good to know")}
                  <small>{tr("Toutes les infos techniques au même endroit", "All the technical details in one place")}</small>
                </span>
              </button>
            </>
          ) : (
            <>
              <div className="sw-mh">{tr("Trier par", "Sort by")}</div>
              {(
                [
                  ["date", tr("Les plus récentes", "Most recent")],
                  ["name", tr("Nom (A → Z)", "Name (A → Z)")],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  className="sw-mi"
                  onClick={() => {
                    setSortBy(v);
                    save(LS.sort, v);
                    closeMenus();
                  }}
                >
                  <Icon d={v === "date" ? I.chat : I.list} />
                  <span className="txt">{label}</span>
                  {sortBy === v && <Icon d={I.check} size={14} />}
                </button>
              ))}
              <div className="sw-sep" />
              <div className="sw-mh">{tr("Afficher", "Show")}</div>
              {ready && rights.pin && (
                <button
                  className="sw-mi"
                  onClick={() => {
                    closeMenus();
                    setAllFilter("pinned");
                    setView("all");
                    setDrawer(false);
                  }}
                >
                  <Icon d={I.pin} />
                  <span className="txt">{tr("Épinglées", "Pinned")}</span>
                </button>
              )}
              <button
                className="sw-mi"
                onClick={() => {
                  closeMenus();
                  setAllFilter("archived");
                  setView("all");
                  setDrawer(false);
                }}
              >
                <Icon d={I.archive} />
                <span className="txt">{tr("Archivées", "Archived")}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Fiches : raccourcis clavier et « À savoir » (25/12) */}
      {sheet && (
        <div className="sw-overlay" onClick={(e) => (e.stopPropagation(), setSheet(null))}>
          <div className="sw-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
            <div className="sw-sheet-h">
              <div>
                <h3>{sheet === "keys" ? tr("Raccourcis clavier", "Keyboard shortcuts") : tr("À savoir", "Good to know")}</h3>
                {sheet === "info" && <p>{tr("Les infos techniques de Spark, au même endroit", "Spark's technical details, in one place")}</p>}
              </div>
              <button className="sw-sheet-x" onClick={() => setSheet(null)} aria-label={tr("Fermer", "Close")}>
                <Icon d={I.close} size={13} />
              </button>
            </div>
            {sheet === "keys" ? (
              <div className="sw-box">
                {[
                  ["⌘K", tr("Rechercher une conversation", "Search conversations")],
                  ["⌘⇧O", tr("Nouvelle conversation", "New conversation")],
                  ["⌘B", tr("Afficher ou masquer la barre latérale", "Show or hide the sidebar")],
                  [tr("Entrée", "Enter"), tr("Envoyer", "Send")],
                  [tr("Maj + Entrée", "Shift + Enter"), tr("Aller à la ligne", "New line")],
                  [tr("Échap", "Esc"), tr("Fermer un menu", "Close a menu")],
                ].map(([k, v]) => (
                  <div key={k} className="sw-kr">
                    <span>{v}</span>
                    <kbd>{k}</kbd>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {[
                  [
                    tr("Combien de temps sont gardées mes conversations ?", "How long are my conversations kept?"),
                    rights.keepConversations !== null
                      ? tr(
                          `Ton forfait garde tes ${rights.keepConversations} dernières conversations. Au-delà, celles que tu n'as pas ouvertes depuis 4 mois sont effacées. Range une conversation dans un dossier${rights.pin ? " ou épingle-la" : ""} pour la garder pour toujours.`,
                          `Your plan keeps your last ${rights.keepConversations} conversations. Beyond that, those not opened for 4 months are deleted. Put a conversation in a folder${rights.pin ? " or pin it" : ""} to keep it forever.`
                        )
                      : tr("Ton forfait garde toutes tes conversations.", "Your plan keeps all your conversations."),
                  ],
                  [
                    tr("Qu'est-ce qui utilise des tokens ?", "What uses tokens?"),
                    tr(
                      "Les messages à Spark, les résumés, les recherches sur le web et les actions faites par Spark. La carte, l'analyse, le business plan et les actualités n'en utilisent pas.",
                      "Messages to Spark, summaries, web searches and actions done by Spark. The map, analysis, business plan and news use none."
                    ),
                  ],
                  [
                    tr("À quoi servent les connecteurs ?", "What are connectors for?"),
                    tr(
                      "Ils donnent à Spark les données de ton projet : les chiffres de ton marché pour tous, les annonces officielles (BODACC) dès Élite, les actualités et la liste de tes concurrents en VIP.",
                      "They give Spark your project data: market figures for everyone, official notices (BODACC) from Élite, news and your competitors list in VIP."
                    ),
                  ],
                  [
                    tr("Comment marche la recherche sur le web ?", "How does web search work?"),
                    tr(
                      "Dès Élite, Spark peut chercher lui-même sur internet. Il ouvre les pages, compare les sources et te montre d'où vient chaque information, dans le panneau à droite.",
                      "From Élite, Spark can search the internet itself. It opens pages, compares sources and shows where each fact comes from, in the right panel."
                    ),
                  ],
                  [
                    tr("Spark peut-il se tromper ?", "Can Spark make mistakes?"),
                    tr(
                      "Oui. Vérifie toujours les informations importantes, surtout les chiffres, les règles et les démarches officielles.",
                      "Yes. Always check important information, especially figures, rules and official steps."
                    ),
                  ],
                ].map(([q, a]) => (
                  <div key={q} className="sw-box faq">
                    <h4>{q}</h4>
                    <p>{a}</p>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* Panneau « Recherche de Spark » : ce qu'il a cherché et ses sources (25/12) */}
      {rpFor !== null && messages[rpFor]?.research && (
        <>
          <div className="sw-rp-veil" onClick={(e) => (e.stopPropagation(), setRpFor(null))} />
          <aside className="sw-rp" onClick={(e) => e.stopPropagation()}>
            <div className="sw-rp-h">
              <Icon d={I.globe} size={16} />
              {tr("Recherche de Spark", "Spark's research")}
              <span className="sw-flex" />
              <button className="sw-ib" onClick={() => setRpFor(null)} title={tr("Fermer", "Close")}>
                <Icon d={I.close} size={14} />
              </button>
            </div>
            <div className="sw-rp-b">
              {(messages[rpFor].research?.searches.length ?? 0) > 0 && (
                <>
                  <div className="sw-rp-k">{tr("Ce que Spark a fait", "What Spark did")}</div>
                  {messages[rpFor].research!.searches.map((q, k) => (
                    <div key={k} className="sw-rs">
                      <span className="d">
                        <Icon d={I.check} size={11} />
                      </span>
                      <span>
                        {tr("A cherché", "Searched")}
                        <small>{q}</small>
                      </span>
                    </div>
                  ))}
                </>
              )}
              <div className="sw-rp-k" style={{ marginTop: 14 }}>
                {tr("Sources", "Sources")}
              </div>
              {messages[rpFor].research!.sources.length === 0 && <p className="sw-rp-note">{tr("Aucune page trouvée pour cette réponse.", "No page found for this answer.")}</p>}
              {messages[rpFor].research!.sources.map((src, k) => {
                let host = src.url;
                try {
                  host = new URL(src.url).hostname.replace(/^www\./, "");
                } catch {
                  /* lien tel quel */
                }
                return (
                  <a key={src.url} className="sw-src" href={src.url} target="_blank" rel="noopener noreferrer">
                    <span className="n">{k + 1}</span>
                    <span className="txt">
                      <b>{src.title}</b>
                      <small>
                        {host}
                        {src.cited ? ` · ${tr("citée", "cited")}` : ""}
                      </small>
                      {src.excerpt && <em>« {src.excerpt} »</em>}
                    </span>
                    <Icon d={I.open} size={13} />
                  </a>
                );
              })}
              <p className="sw-rp-note">
                {tr(
                  "Les numéros [1], [2]… dans la réponse renvoient à ces sources. Vérifie les informations importantes sur le site officiel.",
                  "The numbers [1], [2]… in the answer point to these sources. Check important information on the official website."
                )}
              </p>
            </div>
          </aside>
        </>
      )}

      {usageOpen && tokenUsage && <UsageSheet usage={tokenUsage} en={en} planName={planLabel} onClose={() => setUsageOpen(false)} />}

      {/* Menu « ⋯ » d'une conversation */}
      {dots && dotsConv && (
        <div className="sw-menu sw-dots" style={{ left: Math.max(8, dots.x), top: Math.max(8, dots.y) }} onClick={(e) => e.stopPropagation()}>
          <button className="sw-mi" onClick={() => renameConv(dotsConv)}>
            <Icon d={I.edit} />
            <span className="txt">{tr("Renommer", "Rename")}</span>
          </button>
          {ready && (
            <button className="sw-mi" onClick={() => pinConv(dotsConv)}>
              <Icon d={I.pin} />
              <span className="txt">{dotsConv.pinned ? tr("Désépingler", "Unpin") : tr("Épingler", "Pin")}</span>
              {!rights.pin && <span className="sw-lock"><Icon d={I.lock} size={11} />Pro</span>}
            </button>
          )}
          <button className="sw-mi" onClick={() => duplicateConv(dotsConv)}>
            <Icon d={I.dup} />
            <span className="txt">{tr("Dupliquer", "Duplicate")}</span>
          </button>
          {ready && (
            <button className="sw-mi" onClick={() => setDots({ ...dots, sub: !dots.sub })}>
              <Icon d={I.folder} />
              <span className="txt">{tr("Déplacer vers un dossier", "Move to a folder")}</span>
              <Icon d={I.chevR} size={12} />
            </button>
          )}
          {dots.sub && ready && (
            <div className="sw-sub">
              {folders.length === 0 && (
                <button className="sw-mi" onClick={newFolder}>
                  <Icon d={I.plus} />
                  <span className="txt">{tr("Créer un dossier", "Create a folder")}</span>
                </button>
              )}
              {folders.map((f) => (
                <button key={f.id} className={`sw-mi${dotsConv.folderId === f.id ? " cur" : ""}`} onClick={() => moveConv(dotsConv, f.id)}>
                  <span className="txt">{f.name}</span>
                  {dotsConv.folderId === f.id && <Icon d={I.check} size={12} />}
                </button>
              ))}
              {dotsConv.folderId && (
                <button className="sw-mi" onClick={() => moveConv(dotsConv, null)}>
                  <span className="txt">{tr("Retirer du dossier", "Remove from the folder")}</span>
                </button>
              )}
            </div>
          )}
          <div className="sw-sep" />
          {ready && (
            <button className="sw-mi" onClick={() => openShare(dotsConv)}>
              <Icon d={I.share} />
              <span className="txt">{tr("Partager", "Share")}</span>
              {!rights.share && <span className="sw-lock"><Icon d={I.lock} size={11} />Pro</span>}
            </button>
          )}
          <button className="sw-mi" onClick={() => exportConv(dotsConv)}>
            <Icon d={I.download} />
            <span className="txt">{tr("Exporter (texte)", "Export (text)")}</span>
            {!rights.exportConv && <span className="sw-lock"><Icon d={I.lock} size={11} />Pro</span>}
          </button>
          <button className="sw-mi" onClick={() => summarizeConv(dotsConv)}>
            <Icon d={I.summary} />
            <span className="txt">
              {tr("Résumer", "Summarize")}<small>{tr("Utilise des tokens", "Uses tokens")}</small>
            </span>
            {!rights.summarize && <span className="sw-lock"><Icon d={I.lock} size={11} />Pro</span>}
          </button>
          {ready && (
            <button className="sw-mi" onClick={() => archiveConv(dotsConv)}>
              <Icon d={I.archive} />
              <span className="txt">{dotsConv.archived ? tr("Restaurer", "Restore") : tr("Archiver", "Archive")}</span>
            </button>
          )}
          <div className="sw-sep" />
          <button className="sw-mi danger" onClick={() => deleteConv(dotsConv)}>
            <Icon d={I.trash} />
            <span className="txt">{tr("Supprimer", "Delete")}</span>
          </button>
        </div>
      )}

      {/* Menu « ⋯ » d'un dossier */}
      {folderDots && (
        <div className="sw-menu sw-dots" style={{ left: folderDots.x, top: folderDots.y }} onClick={(e) => e.stopPropagation()}>
          {(() => {
            const f = folders.find((x) => x.id === folderDots.id);
            if (!f) return null;
            return (
              <>
                <button className="sw-mi" onClick={() => renameFolder(f)}>
                  <Icon d={I.edit} />
                  <span className="txt">{tr("Renommer", "Rename")}</span>
                </button>
                <button className="sw-mi danger" onClick={() => deleteFolder(f)}>
                  <Icon d={I.trash} />
                  <span className="txt">{tr("Supprimer le dossier", "Delete the folder")}</span>
                </button>
              </>
            );
          })()}
        </div>
      )}

      {/* Fenêtre de confirmation (suppression). « Tout supprimer » demande de taper SUPPRIMER. */}
      {confirm && (
        <div className="sw-overlay" onClick={(e) => (e.stopPropagation(), setConfirm(null), setConfirmWord(""))}>
          <div className="sw-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
            <h3>{confirm.title}</h3>
            <p>{confirm.text}</p>
            {confirm.list && (
              <ul>
                {confirm.list.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            )}
            {confirm.typeWord && (
              <>
                <label>
                  {tr("Pour confirmer, tape", "To confirm, type")} <b>SUPPRIMER</b>
                </label>
                <input value={confirmWord} onChange={(e) => setConfirmWord(e.target.value)} autoFocus autoComplete="off" />
              </>
            )}
            <div className="sw-mbtns">
              <button className="sw-btn" onClick={() => (setConfirm(null), setConfirmWord(""))}>
                {tr("Annuler", "Cancel")}
              </button>
              <button
                className="sw-btn solid-red"
                disabled={!!confirm.typeWord && confirmWord.trim().toUpperCase() !== "SUPPRIMER"}
                onClick={() => {
                  const go = confirm.onGo;
                  setConfirm(null);
                  setConfirmWord("");
                  go();
                }}
              >
                {confirm.goLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Petite fenêtre pour un nom (renommer, nouveau dossier). */}
      {prompt && (
        <div className="sw-overlay" onClick={(e) => (e.stopPropagation(), setPrompt(null))}>
          <form
            className="sw-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const v = prompt.value.trim();
              if (!v) return;
              const go = prompt.onGo;
              setPrompt(null);
              go(v);
            }}
          >
            <h3>{prompt.title}</h3>
            <label>{prompt.label}</label>
            <input value={prompt.value} maxLength={prompt.max} onChange={(e) => setPrompt({ ...prompt, value: e.target.value })} autoFocus />
            <div className="sw-mbtns">
              <button type="button" className="sw-btn" onClick={() => setPrompt(null)}>
                {tr("Annuler", "Cancel")}
              </button>
              <button className="sw-btn blue" disabled={!prompt.value.trim()}>
                {prompt.goLabel}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && <div className="sw-toast">{toast}</div>}
    </div>
  );
}

const CSS = `
.sw-root{position:fixed;inset:0;display:flex;background:var(--bg);color:var(--text);font-size:13.5px;z-index:5}
.sw-big .sw-msg{font-size:15.5px;line-height:1.6}
.sw-flex{flex:1}
.sw-ib{width:30px;height:30px;border-radius:8px;border:none;background:transparent;color:var(--muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
.sw-ib:hover{background:rgba(var(--tint-rgb),.07);color:var(--text)}
.sw-ib.rec{color:var(--danger)}
kbd{font:inherit;font-size:10.5px;color:var(--muted);border:1px solid var(--border);border-radius:5px;padding:0 5px;margin-left:auto}
.sw-side{width:272px;flex-shrink:0;border-right:1px solid var(--border);background:var(--panel);display:flex;flex-direction:column;position:relative;min-height:0}
.sw-side.mobile{position:fixed;left:0;top:0;bottom:0;z-index:40;width:min(86vw,320px);box-shadow:0 0 40px rgba(0,0,0,.5)}
.sw-scrim{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:39}
.sw-side-top{display:flex;align-items:center;gap:6px;padding:12px 10px 8px}
.sw-brand{font-weight:650;font-size:15px}
.sw-search{display:flex;align-items:center;gap:8px;margin:2px 10px 6px;padding:7px 10px;border-radius:9px;border:1px solid var(--border);background:rgba(var(--tint-rgb),.03);color:var(--muted)}
.sw-search input{flex:1;min-width:0;background:none;border:none;outline:none;color:var(--text);font:inherit;font-size:12.5px}
.sw-search.big{margin:0;flex:1}
.sw-list{flex:1;overflow:auto;padding:0 8px 10px;min-height:0}
.sw-sec{display:flex;align-items:center;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:12px 8px 5px}
.sw-sec-btn{margin-left:auto;background:none;border:none;color:var(--muted);cursor:pointer;display:flex;padding:2px;border-radius:5px}
.sw-sec-btn:hover{color:var(--text);background:rgba(var(--tint-rgb),.07)}
.sw-row{display:flex;align-items:center;gap:7px;padding:6px 8px;border-radius:8px;cursor:pointer;color:var(--text-soft);position:relative}
.sw-row:hover{background:rgba(var(--tint-rgb),.05);color:var(--text)}
.sw-row.on{background:rgba(var(--tint-rgb),.08);color:var(--text)}
.sw-row-t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-row-dots{opacity:0;background:none;border:none;color:var(--muted);cursor:pointer;display:flex;padding:2px;border-radius:5px}
.sw-row:hover .sw-row-dots,.sw-row.on .sw-row-dots,.sw-row-dots.show{opacity:1}
.sw-row-dots:hover{color:var(--text);background:rgba(var(--tint-rgb),.08)}
@media (hover:none){.sw-row-dots{opacity:1}}
.sw-chev{display:flex;transition:transform .15s;color:var(--muted)}.sw-chev.open{transform:rotate(90deg)}
.sw-count{font-size:10.5px;color:var(--muted)}
.sw-inside{padding-left:14px}
.sw-empty-s{font-size:12px;color:var(--muted);padding:5px 8px}.sw-empty-s.pad{padding:24px 8px;text-align:center}
.sw-more{display:flex;align-items:center;gap:8px;width:100%;margin-top:6px;padding:7px 8px;border-radius:8px;border:none;background:none;color:var(--muted);font:inherit;font-size:12.5px;cursor:pointer}
.sw-more:hover{background:rgba(var(--tint-rgb),.05);color:var(--text)}
.sw-more .sw-count{margin-left:auto}
.sw-scrolldown{position:absolute;right:14px;bottom:128px;width:28px;height:28px;border-radius:50%;border:1px solid var(--border);background:var(--panel);color:var(--text-soft);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.35);z-index:2}
.sw-foot{padding:10px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px}
.sw-new{display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;border:none;cursor:pointer;font:inherit;font-weight:600;font-size:13px;color:var(--on-accent);background:linear-gradient(135deg,var(--line),var(--line2))}
.sw-new kbd{color:var(--on-accent);border-color:rgba(255,255,255,.35);opacity:.8}
.sw-account{display:flex;align-items:center;gap:9px;padding:6px;border-radius:9px;color:var(--muted);text-decoration:none}
.sw-account:hover{background:rgba(var(--tint-rgb),.05);color:var(--text)}
.sw-avatar{width:30px;height:30px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:700;color:var(--on-accent);background:linear-gradient(135deg,var(--line),var(--line2))}
.sw-acc-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sw-acc-name{color:var(--text);font-weight:600;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-acc-name em{font-style:normal;font-weight:500;font-size:10.5px;color:var(--line);border:1px solid rgba(var(--line-rgb),.4);border-radius:999px;padding:0 6px;margin-left:4px}
.sw-acc-q{font-size:11px}
.sw-acc-bar{height:3px;border-radius:3px;background:rgba(var(--tint-rgb),.1);overflow:hidden}.sw-acc-bar i{display:block;height:100%;background:var(--line)}
.sw-nav{display:flex;flex-direction:column;padding:6px 8px;gap:2px}
.sw-spark-card{display:flex;align-items:center;gap:12px;margin:18px 0 8px;padding:12px;border-radius:16px;border:1px solid var(--border);background:linear-gradient(135deg,rgba(var(--line-rgb),.10),rgba(var(--line2-rgb),.10)),var(--surface-subtle);color:var(--text);font:inherit;text-align:left;cursor:pointer}
.sw-spark-card .txt{display:grid;gap:2px;min-width:0}.sw-spark-card b{font-size:15.5px;font-weight:650}.sw-spark-card small{font-size:12px;color:var(--muted)}.sw-spark-card .chev{margin-left:auto;color:var(--muted);font-size:18px}
.sw-nav-i{display:block;text-align:left;padding:9px 10px;border-radius:8px;color:var(--text-soft);text-decoration:none;background:none;border:none;font:inherit;cursor:pointer}
.sw-nav-i:hover{background:rgba(var(--tint-rgb),.05);color:var(--text)}
.sw-nav-i.on{background:rgba(var(--line-rgb),.1);color:var(--line)}
.sw-nav-i.muted{color:var(--muted);margin-top:8px}
.sw-main{flex:1;min-width:0;display:flex;flex-direction:column;position:relative}
.sw-head{display:flex;align-items:center;gap:8px;padding:12px 18px;min-height:52px}
.sw-title{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-title span{font-weight:400;color:var(--muted);font-size:12.5px}
.sw-thread{flex:1;overflow:auto;min-height:0}
.sw-thread-in{max-width:760px;margin:0 auto;padding:10px 22px 24px;display:flex;flex-direction:column;gap:18px}
.sw-hello{text-align:center;margin:12vh auto 0;max-width:560px}
.sw-hello-logo{width:44px;height:44px;border-radius:12px;margin:0 auto 14px;display:flex;align-items:center;justify-content:center;color:var(--on-accent);background:linear-gradient(135deg,var(--line),var(--line2))}
.sw-hello h1{font-size:22px;font-weight:650;margin-bottom:8px}
.sw-hello p{color:var(--muted);line-height:1.6;margin-bottom:18px}
.sw-sugg{display:flex;flex-direction:column;gap:8px}
.sw-sugg button{text-align:left;padding:10px 14px;border-radius:10px;border:1px solid var(--border);background:var(--panel);color:var(--text-soft);font:inherit;cursor:pointer}
.sw-sugg button:hover{border-color:rgba(var(--line-rgb),.45);color:var(--text)}
.sw-msg{display:flex;flex-direction:column}
.sw-msg.user{align-items:flex-end}
.sw-bubble{max-width:82%;padding:10px 14px;border-radius:14px;background:rgba(var(--tint-rgb),.07);line-height:1.55;white-space:pre-wrap;word-break:break-word}
.sw-bubble img{display:block;max-width:220px;border-radius:8px;margin-bottom:6px}
.sw-msg.ai{flex-direction:row;gap:11px;align-items:flex-start}
.sw-ai-logo{width:24px;height:24px;flex-shrink:0;display:flex;align-items:center;justify-content:center;margin-top:1px}
.sw-ai-body{flex:1;min-width:0;line-height:1.65}
.sw-acts{display:flex;align-items:center;gap:2px;margin-top:6px;opacity:0;transition:opacity .35s ease 4s;flex-wrap:wrap}
.sw-msg:hover .sw-acts,.sw-msg:last-child .sw-acts{opacity:1;transition-delay:0s}
@media (hover:none){.sw-acts{opacity:1}}
.sw-acts button{display:inline-flex;align-items:center;gap:5px;padding:4px 7px;border-radius:6px;border:none;background:none;color:var(--muted);font:inherit;font-size:11.5px;cursor:pointer}
.sw-acts button:hover{background:rgba(var(--tint-rgb),.07);color:var(--text)}
.sw-acts button.thumb.on{color:var(--line)}
.sw-acts button:disabled{opacity:.4;cursor:default}
.sw-meta{font-size:10.5px;color:var(--muted);margin-left:6px}
.sw-typing{display:flex;gap:4px;padding:10px 0}
.sw-typing i{width:6px;height:6px;border-radius:50%;background:var(--muted);animation:swb 1.2s infinite}
.sw-typing i:nth-child(2){animation-delay:.15s}.sw-typing i:nth-child(3){animation-delay:.3s}
@keyframes swb{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}
.sw-error{border:1px solid rgba(var(--danger-rgb),.4);background:rgba(var(--danger-rgb),.08);color:var(--danger-text);padding:10px 14px;border-radius:10px;display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.sw-error a{color:var(--line)}
.sw-composer-wrap{padding:0 18px 12px}
.sw-composer{max-width:760px;margin:0 auto;border:1px solid var(--border);border-radius:16px;background:var(--panel);padding:10px 10px 8px 14px;position:relative;box-shadow:0 10px 30px rgba(0,0,0,.18)}
.sw-composer textarea{width:100%;resize:none;background:none;border:none;outline:none;color:var(--text);font:inherit;font-size:14px;line-height:1.5;min-height:24px;max-height:200px;field-sizing:content}
.sw-attach{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.sw-pill{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;padding:4px 6px 4px 8px;border-radius:8px;border:1px solid rgba(var(--line-rgb),.35);background:rgba(var(--line-rgb),.07);color:var(--text-soft)}
.sw-pill img{width:22px;height:22px;object-fit:cover;border-radius:4px}
.sw-pill button{background:none;border:none;color:var(--muted);cursor:pointer;display:flex}
.sw-bar{display:flex;align-items:center;gap:6px;margin-top:6px}
.sw-plus{width:30px;height:30px;border-radius:50%;border:1px solid var(--border);background:transparent;color:var(--text-soft);display:flex;align-items:center;justify-content:center;cursor:pointer;transition:transform .15s}
.sw-plus.open{transform:rotate(45deg);color:var(--text)}
.sw-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;border:1px solid rgba(var(--line-rgb),.35);background:rgba(var(--line-rgb),.06);color:var(--line);font:inherit;font-size:11.5px;cursor:pointer}
.sw-send{width:32px;height:32px;border-radius:50%;border:none;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--on-accent);background:linear-gradient(135deg,var(--line),var(--line2))}
.sw-send:disabled{opacity:.35;cursor:default}
.sw-hint{max-width:760px;margin:7px auto 0;text-align:center;font-size:11px;color:var(--muted)}
.sw-menu{position:absolute;z-index:30;background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:6px;box-shadow:0 18px 50px rgba(0,0,0,.45)}
[data-theme="light"] .sw-menu{box-shadow:0 18px 50px rgba(15,23,42,.18)}
.sw-plusmenu{left:0;bottom:calc(100% + 8px);width:300px}
.sw-panel{left:308px;bottom:calc(100% + 8px);width:320px;max-height:60vh;overflow:auto}
.sw-dots{position:fixed;width:240px;z-index:50}
.sw-mi{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:8px 9px;border-radius:8px;border:none;background:none;color:var(--text-soft);font:inherit;font-size:13px;cursor:pointer}
.sw-mi:hover:not(:disabled){background:rgba(var(--tint-rgb),.06);color:var(--text)}
.sw-mi:disabled{opacity:.45;cursor:default}
.sw-mi .txt{flex:1;min-width:0;display:flex;flex-direction:column}
.sw-mi small{font-size:11px;color:var(--muted);margin-top:1px}
.sw-mi.danger{color:var(--danger-text)}
.sw-mi.cur{color:var(--line)}
.sw-r{font-size:11.5px;color:var(--muted);white-space:nowrap}
.sw-sep{height:1px;background:var(--border);margin:5px 4px}
.sw-sub{margin:2px 0 4px 26px;border-left:1px solid var(--border);padding-left:4px}
.sw-lock{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;color:var(--warning);border:1px solid rgba(var(--warning-rgb),.4);border-radius:999px;padding:1px 7px;text-decoration:none;white-space:nowrap}
.sw-soon{font-size:10.5px;color:var(--muted);border:1px solid var(--border);border-radius:999px;padding:1px 7px}
.sw-model{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 10px;border-radius:999px;border:none;background:none;color:var(--muted);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;white-space:nowrap;flex-shrink:0;transition:background .15s,color .15s}
.sw-bar .sw-chip{white-space:nowrap;flex-shrink:0}
@media (max-width:520px){.sw-bar .sw-chip{font-size:0;gap:0;padding:6px 8px}.sw-model{padding:0 8px}}
.sw-model:hover,.sw-model.open{background:rgba(var(--tint-rgb),.07);color:var(--text)}
.sw-modelmenu{right:0;bottom:calc(100% + 8px);width:min(340px,calc(100vw - 32px));padding:6px}
.sw-mo{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:10px;border-radius:10px;border:none;background:none;color:var(--text);font:inherit;cursor:pointer}
.sw-mo:hover{background:rgba(var(--tint-rgb),.05)}
.sw-mo.on{background:rgba(var(--line-rgb),.07)}
.sw-mo.locked{opacity:.6}
.sw-mo .txt{flex:1;display:flex;flex-direction:column;gap:2px;min-width:0}
.sw-mo b{font-size:13.5px;font-weight:600;display:flex;align-items:baseline;gap:7px}
.sw-mo b em{font-style:normal;font-size:11.5px;font-weight:500;color:var(--muted)}
.sw-mo small{font-size:12px;color:var(--muted);line-height:1.45}
.sw-navacct{margin-top:8px;padding-top:6px;border-top:1px solid var(--border)}
.sw-mh{font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:6px 9px 6px}
.sw-mh.sub{padding-top:12px}
.sw-pbody{padding:2px 9px 8px;font-size:12.5px;color:var(--text-soft);line-height:1.55}
.sw-pbody.tight{padding:0 2px 6px}
.sw-pbody p{margin:8px 0 0}.sw-pbody .muted{color:var(--muted);font-size:11.5px;padding:0 7px}
.sw-pbody:not(.tight) .muted{padding:0}
.sw-field{display:flex;gap:6px}
.sw-field input,.sw-modal input{flex:1;min-width:0;background:rgba(var(--tint-rgb),.04);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text);font:inherit;font-size:12.5px;outline:none}
.sw-field input:focus,.sw-modal input:focus{border-color:rgba(var(--line-rgb),.55)}
.sw-btn{padding:7px 12px;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--text-soft);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap}
.sw-btn:hover{color:var(--text);background:rgba(var(--tint-rgb),.05)}
.sw-btn.blue{background:var(--line);border-color:var(--line);color:var(--on-accent);font-weight:600}
.sw-btn.danger{color:var(--danger-text);border-color:rgba(var(--danger-rgb),.45)}
.sw-btn.small{margin-top:10px;font-size:11.5px;padding:5px 10px}
.sw-btn.solid-red{background:var(--danger);border-color:var(--danger);color:#fff;font-weight:600}
.sw-btn:disabled{opacity:.35;cursor:not-allowed}
.sw-opt{display:flex;gap:10px;width:100%;text-align:left;padding:9px;border-radius:9px;border:1px solid transparent;background:none;color:var(--text);font:inherit;cursor:pointer;margin-bottom:3px;align-items:flex-start}
.sw-opt:hover{background:rgba(var(--tint-rgb),.04)}
.sw-opt.on{border-color:rgba(var(--line-rgb),.5);background:rgba(var(--line-rgb),.06)}
.sw-opt.locked{opacity:.6}
.sw-opt .dot{width:14px;height:14px;border-radius:50%;border:1.5px solid var(--muted);flex-shrink:0;margin-top:2px}
.sw-opt.on .dot{border-color:var(--line);background:var(--line);box-shadow:inset 0 0 0 3px var(--panel)}
.sw-opt .txt{flex:1;display:flex;flex-direction:column;gap:2px}
.sw-opt b{font-weight:600;font-size:12.5px}.sw-opt small{font-size:11.5px;color:var(--muted);line-height:1.45}
.sw-gauges{display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--muted);margin-top:3px}
.sw-meter{display:inline-flex;gap:2px;margin-right:6px}.sw-meter i{width:9px;height:4px;border-radius:2px;background:rgba(var(--tint-rgb),.15)}.sw-meter i.on{background:var(--line)}
.sw-conn{display:flex;align-items:center;gap:10px;padding:8px 7px;border-radius:8px}
.sw-conn .txt{flex:1;display:flex;flex-direction:column}
.sw-conn b{font-weight:550;font-size:12.5px;color:var(--text)}.sw-conn small{font-size:11px;color:var(--muted)}
.sw-conn.locked b{color:var(--muted)}
.sw-tg{width:32px;height:18px;border-radius:999px;border:none;background:rgba(var(--tint-rgb),.18);position:relative;cursor:pointer;flex-shrink:0}
.sw-tg::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}
.sw-tg.on{background:var(--line)}.sw-tg.on::after{left:16px}
.sw-seg{display:inline-flex;border:1px solid var(--border);border-radius:8px;overflow:hidden;margin-top:10px}
.sw-seg button{padding:5px 10px;border:none;background:none;color:var(--muted);font:inherit;font-size:11.5px;cursor:pointer}
.sw-seg button.on{background:rgba(var(--line-rgb),.12);color:var(--line)}
.sw-step{display:flex;align-items:center;gap:9px;width:100%;text-align:left;padding:7px 9px;border-radius:8px;border:none;background:none;color:var(--text-soft);font:inherit;font-size:12.5px;cursor:pointer}
.sw-step:hover,.sw-step.on{background:rgba(var(--tint-rgb),.06);color:var(--text)}
.sw-step i{width:18px;height:18px;border-radius:50%;border:1.5px solid var(--muted);font-style:normal;font-size:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.sw-all{flex:1;overflow:auto}
.sw-all-in{max-width:760px;margin:0 auto;padding:6px 22px 30px}
.sw-all-tools{display:flex;gap:8px;margin-bottom:10px}
.sw-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.sw-chips button{font:inherit;font-size:11.5px;padding:4px 11px;border-radius:999px;border:1px solid var(--border);background:none;color:var(--muted);cursor:pointer}
.sw-chips button.on{border-color:rgba(var(--line-rgb),.5);color:var(--line)}
.sw-selbar{display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-radius:9px;background:rgba(var(--tint-rgb),.04);margin-bottom:8px;font-size:12.5px;color:var(--muted)}
.sw-all-list{border-top:1px solid var(--border)}
.sw-arow{display:flex;align-items:center;gap:12px;padding:11px 6px;border-bottom:1px solid var(--border);cursor:pointer}
.sw-arow:hover{background:rgba(var(--tint-rgb),.03)}
.sw-arow-t{flex:1;min-width:0}
.sw-arow-t b{display:block;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-arow-t span{font-size:11.5px;color:var(--muted)}
.sw-cb{width:16px;height:16px;border-radius:4px;border:1.5px solid var(--muted);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--on-accent)}
.sw-cb.on{background:var(--line);border-color:var(--line)}
.sw-note{font-size:11.5px;color:var(--muted);line-height:1.55;margin-top:18px}
.sw-danger-zone{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:26px;padding:12px 14px;border:1px solid rgba(var(--danger-rgb),.3);border-radius:10px;font-size:12.5px;color:var(--muted)}
.sw-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:60;padding:16px}
.sw-modal{width:420px;max-width:100%;background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:22px;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.sw-modal h3{font-size:15px;margin-bottom:8px}
.sw-modal p{color:var(--text-soft);line-height:1.55;font-size:12.5px;margin-bottom:10px}
.sw-modal ul{color:var(--muted);font-size:12px;margin:0 0 14px 18px;line-height:1.6}
.sw-modal label{display:block;font-size:12px;color:var(--muted);margin-bottom:6px}
.sw-modal label b{color:var(--text)}
.sw-modal input{width:100%}
.sw-mbtns{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.sw-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:9px 14px;font-size:12.5px;z-index:70;box-shadow:0 12px 30px rgba(0,0,0,.35)}
@media (max-width:760px){
  .sw-thread-in{padding:6px 14px 20px}
  .sw-composer-wrap{padding:0 10px 10px}
  .sw-plusmenu{width:min(300px,calc(100vw - 40px))}
  .sw-panel{left:0;width:min(330px,calc(100vw - 40px));bottom:calc(100% + 8px)}
  .sw-bubble{max-width:92%}
  .sw-hello{margin-top:6vh}
}
/* --- 25/12 : barre de gauche façon Claude, accueil, recherche sur le web --- */
.sw-side{width:288px}
.sw-tnav{display:flex;flex-direction:column;gap:1px;padding:2px 8px 6px;border-bottom:1px solid var(--border)}
.sw-tnav .sw-search{margin:2px 0 4px}
.sw-ni{display:flex;align-items:center;gap:10px;width:100%;height:36px;padding:0 10px;border-radius:10px;border:none;background:none;color:var(--text-soft);font:inherit;font-size:13.5px;cursor:pointer;text-align:left;transition:background .15s,color .15s}
.sw-ni:hover,.sw-ni.on{background:rgba(var(--tint-rgb),.07);color:var(--text)}
.sw-ni:active{transform:scale(.99)}
.sw-ni.new{font-weight:600;color:var(--text)}
.sw-ni-plus{width:22px;height:22px;border-radius:999px;display:flex;align-items:center;justify-content:center;background:rgba(var(--tint-rgb),.1);flex-shrink:0}
.sw-ni-chev{margin-left:auto;color:var(--muted);display:flex}
.sw-row-ic{display:flex;color:var(--muted);flex-shrink:0}
.sw-row.on .sw-row-ic{color:var(--text)}
.sw-sec-btn.on{color:var(--text);background:rgba(var(--tint-rgb),.07)}
.sw-tbtn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;border:1px solid var(--border);background:none;color:var(--text-soft);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;flex-shrink:0}
.sw-tbtn:hover{background:rgba(var(--tint-rgb),.06);color:var(--text)}
.sw-sortbtn{display:inline-flex;align-items:center;gap:6px}
.sw-docs-sub{color:var(--muted);font-size:13px;margin:0 0 14px}
.sw-docs{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}
.sw-doc{position:relative;display:flex;flex-direction:column;gap:6px;min-height:118px;padding:14px;border-radius:16px;border:1px solid var(--border);background:var(--panel);color:var(--text);text-decoration:none;transition:background .15s,border-color .15s,transform .15s}
.sw-doc:hover{background:rgba(var(--tint-rgb),.04);border-color:rgba(var(--tint-rgb),.2)}
.sw-doc:active{transform:scale(.98)}
.sw-doc-ic{width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:rgba(var(--tint-rgb),.07);color:var(--text-soft);margin-bottom:4px}
.sw-doc b{font-size:14px;font-weight:600}
.sw-doc small{font-size:12.5px;color:var(--muted);line-height:1.45}
.sw-doc-go{position:absolute;top:14px;right:12px;color:var(--muted);display:flex}
.sw-hello{max-width:680px}
.sw-cards{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;text-align:left}
.sw-card{display:flex;gap:12px;align-items:flex-start;padding:13px 14px;border-radius:16px;border:1px solid var(--border);background:var(--panel);color:var(--text);font:inherit;text-align:left;cursor:pointer;transition:background .15s,border-color .15s,transform .15s}
.sw-card:hover{background:rgba(var(--tint-rgb),.04);border-color:rgba(var(--tint-rgb),.2)}
.sw-card:active{transform:scale(.98)}
.sw-card.locked{opacity:.75}
.sw-card-ic{width:32px;height:32px;border-radius:10px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:rgba(var(--tint-rgb),.07);color:var(--text-soft)}
.sw-card .txt{display:flex;flex-direction:column;min-width:0}
.sw-card b{display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:600}
.sw-card small{font-size:12.5px;color:var(--muted);line-height:1.45;margin-top:2px}
.sw-srcpill{display:inline-flex;align-items:center;gap:7px;margin-bottom:10px;padding:5px 11px;border-radius:999px;border:1px solid var(--border);background:none;color:var(--muted);font:inherit;font-size:12.5px;cursor:pointer}
.sw-srcpill:hover,.sw-srcpill.on{color:var(--text);background:rgba(var(--tint-rgb),.05)}
.sw-searching{display:flex;align-items:center;gap:8px;padding:8px 0;color:var(--muted);font-size:13px;animation:swpulse 1.6s ease-in-out infinite}
@keyframes swpulse{50%{opacity:.45}}
.sw-warn{display:flex;align-items:center;gap:10px;max-width:760px;margin:0 auto -1px;padding:9px 12px 12px;border-radius:16px 16px 0 0;border:1px solid var(--border);border-bottom:none;background:rgba(var(--tint-rgb),.04);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);font-size:12.5px;color:var(--text-soft)}
.sw-warn b{color:var(--text);font-weight:600}
.sw-warn-go{font:inherit;font-size:12.5px;font-weight:600;padding:4px 11px;border-radius:999px;border:none;background:rgba(var(--tint-rgb),.08);color:var(--text);cursor:pointer}
.sw-warn-go:hover{background:rgba(var(--tint-rgb),.14)}
.sw-warn-x{display:flex;padding:4px;border:none;background:none;color:var(--muted);cursor:pointer;border-radius:999px}
.sw-model-x{color:var(--muted);font-weight:400}
.sw-mo-ic{display:flex;color:var(--muted);flex-shrink:0}
.sw-under{display:flex;align-items:center;justify-content:space-between;gap:10px;max-width:760px;margin:7px auto 0;padding:0 6px}
.sw-under .sw-hint{margin:0;text-align:right}
.sw-ctx{display:inline-flex;align-items:center;gap:6px;max-width:55%;padding:3px 9px;border-radius:999px;border:1px solid var(--border);font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-sheet{width:min(520px,100%);max-height:calc(100vh - 40px);overflow-y:auto;background:var(--panel);border:1px solid var(--border);border-radius:24px;padding:20px 22px 22px;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.sw-sheet-h{display:flex;align-items:flex-start;gap:12px;margin-bottom:6px}
.sw-sheet-h h3{font-size:17px;font-weight:650}
.sw-sheet-h p{font-size:12.5px;color:var(--muted);margin-top:2px}
.sw-sheet-x{margin-left:auto;width:32px;height:32px;border-radius:999px;border:none;background:rgba(var(--tint-rgb),.08);color:var(--text);display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
.sw-box{margin-top:10px;border-radius:16px;border:1px solid var(--border);background:rgba(var(--tint-rgb),.03);padding:12px 14px}
.sw-box.faq h4{font-size:13.5px;font-weight:650;margin-bottom:4px}
.sw-box.faq p{font-size:13px;color:var(--muted);line-height:1.55}
.sw-kr{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;color:var(--text-soft)}
.sw-kr:last-child{border-bottom:none}
.sw-kr kbd{margin-left:0}
.sw-chip.off{border-color:var(--border);background:none;color:var(--muted)}
.sw-chip.off:hover{color:var(--text);background:rgba(var(--tint-rgb),.05)}
.sw-rp-veil{position:fixed;inset:0;z-index:44}
@media (min-width:1100px){
  .sw-root.rp-open .sw-main{margin-right:400px}
  .sw-rp-veil{display:none}
  .sw-rp{box-shadow:none;width:400px}
}
.sw-rp{position:fixed;top:0;right:0;bottom:0;width:min(400px,100vw);z-index:45;background:var(--panel);border-left:1px solid var(--border);display:flex;flex-direction:column;box-shadow:-20px 0 60px rgba(0,0,0,.35);animation:swslide .3s cubic-bezier(.32,.72,0,1)}
[data-theme="light"] .sw-rp{box-shadow:-20px 0 60px rgba(15,23,42,.12)}
@keyframes swslide{from{transform:translateX(30px);opacity:0}}
.sw-rp-h{display:flex;align-items:center;gap:8px;height:52px;padding:0 10px 0 16px;border-bottom:1px solid var(--border);font-size:14px;font-weight:600;flex-shrink:0}
.sw-rp-b{flex:1;overflow-y:auto;padding:14px 16px 24px}
.sw-rp-k{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.sw-rs{display:flex;gap:10px;font-size:13px;color:var(--text-soft);padding:7px 0}
.sw-rs .d{width:18px;height:18px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:rgba(var(--tint-rgb),.1);color:var(--text);margin-top:1px}
.sw-rs small{display:block;color:var(--muted);font-size:12px}
.sw-src{display:flex;gap:10px;align-items:flex-start;padding:10px;border-radius:12px;border:1px solid var(--border);margin-top:8px;background:rgba(var(--tint-rgb),.03);color:var(--muted);text-decoration:none}
.sw-src:hover{border-color:rgba(var(--tint-rgb),.22)}
.sw-src .n{width:22px;height:22px;border-radius:7px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:650;background:rgba(var(--tint-rgb),.08);color:var(--text)}
.sw-src .txt{flex:1;min-width:0;display:flex;flex-direction:column}
.sw-src b{font-size:13px;font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.sw-src small{font-size:12px;color:var(--muted);margin-top:1px}
.sw-src em{font-style:normal;font-size:12px;color:var(--text-soft);line-height:1.5;margin-top:6px}
.sw-rp-note{font-size:12px;color:var(--muted);line-height:1.5;margin-top:12px}
@media (max-width:760px){
  .sw-cards{grid-template-columns:1fr}
  .sw-tbtn .lbl{display:none}
  .sw-tbtn{padding:0 10px}
  .sw-under .sw-hint{display:none}
  .sw-ctx{max-width:100%}
  .sw-rp{width:100vw;border-left:none}
  .sw-overlay .sw-sheet{align-self:flex-end;border-radius:24px 24px 0 0;max-height:88vh}
}
`;
