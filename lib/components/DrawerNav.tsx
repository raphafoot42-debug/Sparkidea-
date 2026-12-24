"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FeedbackWidget } from "./FeedbackWidget";
import { TokenMeter } from "./TokenMeter";
import { AccountFooter } from "./AccountMenu";
import { BrandLogo, BrandMark } from "./BrandLogo";
import { useSiteLang } from "./LangProvider";

// Attention : "Dashboard" et "Actions" pointent vers des pages qui, au
// chargement, vérifient s'il faut générer un nouveau lot d'actions via
// l'IA (donc un appel payant à Claude). Par défaut, Next.js précharge en
// arrière-plan TOUT lien visible à l'écran — même juste affiché dans le
// menu, jamais cliqué. Ça veut dire que le menu pouvait, à lui seul,
// redéclencher une génération d'actions payante à chaque fois qu'il
// s'affichait, sans aucune action de l'utilisateur. C'est très
// probablement la cause du bug de génération en boucle qui a consommé du
// crédit API pour rien. `prefetch={false}` désactive ce préchargement
// pour ces deux liens précis.
const PAGES_WITH_PAID_SIDE_EFFECT = new Set(["/dashboard", "/dashboard/quests"]);

// Icônes au trait, d'une seule couleur, comme les symboles d'Apple.
const ICONS = {
  sidebar: "M5.5 4.5h13a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zM9.5 4.5v15M5.8 8.5h1.5M5.8 11h1.5",
  home: "M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z",
  map: "M12 3.3a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM5.5 15.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM18.5 15.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM12 7.7V12M12 12H5.5v3.8M12 12h6.5v3.8",
  check: "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM8.5 12.2l2.4 2.4 4.8-5",
  chart: "M4.5 19.5h15M7.5 16v-4M12 16V8M16.5 16v-6",
  users: "M9 5.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM3.8 19c.6-3 2.7-4.6 5.2-4.6s4.6 1.6 5.2 4.6M15.5 5.8a3 3 0 0 1 0 5.4M17.2 14.6c1.6.6 2.6 2 3 4.4",
  doc: "M7 3.5h7l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5zM14 3.5V8h4.5M8.8 12.5h6.4M8.8 16h4.4",
  news: "M5.5 5h9a2 2 0 0 1 2 2v12h-11a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM16.5 9H19a1.5 1.5 0 0 1 1.5 1.5V17a2 2 0 0 1-2 2h-2M7 9h6M7 12.5h6M7 16h3.5",
  card: "M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM3 10h18M7 14.5h3",
  sliders: "M4 7h10M18 7h2M4 17h4M12 17h8M16 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM10 15a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
  chev: "m9.5 6 6 6-6 6",
} as const;

function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const NAV_ITEMS = [
  { fr: "Carte du projet", en: "Project map", href: "/dashboard", icon: ICONS.map },
  { fr: "Actions", en: "Actions", href: "/dashboard/quests", icon: ICONS.check },
  { fr: "Analyse", en: "Analysis", href: "/dashboard/analyse", icon: ICONS.chart },
  { fr: "Concurrence", en: "Competition", href: "/dashboard/concurrence", icon: ICONS.users },
  { fr: "Business plan", en: "Business plan", href: "/dashboard/plan", icon: ICONS.doc },
  { fr: "Actus & règles", en: "News & rules", href: "/dashboard/actus", icon: ICONS.news },
];

// Le style du menu (25/12, façon Mac et Claude) : un panneau flottant aux
// coins arrondis, un effet de verre, une animation douce.
const CSS = `
.dn-cap{position:fixed;top:12px;left:12px;z-index:30;display:flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:rgba(var(--panel-rgb),.62);backdrop-filter:blur(18px) saturate(1.6);-webkit-backdrop-filter:blur(18px) saturate(1.6);border:1px solid rgba(var(--tint-rgb),.1);box-shadow:0 8px 28px rgba(0,0,0,.28)}
[data-theme="light"] .dn-cap{box-shadow:0 8px 28px rgba(15,23,42,.10)}
.dn-ib{width:34px;height:34px;border-radius:999px;border:none;background:none;color:var(--text);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none;transition:background .15s,transform .15s}
.dn-ib:hover{background:rgba(var(--tint-rgb),.08)}
.dn-ib:active{transform:scale(.93)}
.dn-sep{width:1px;height:18px;background:rgba(var(--tint-rgb),.14);margin:0 2px}
.dn-cap .tm-bare:hover{background:rgba(var(--tint-rgb),.08) !important}
.dn-edge{position:fixed;top:0;left:0;bottom:0;width:10px;z-index:29}
.dn-scrim{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.28);opacity:0;pointer-events:none;transition:opacity .3s}
.dn-scrim.on{opacity:1;pointer-events:auto}
.dn-drawer{position:fixed;top:8px;left:8px;bottom:8px;z-index:50;width:264px;max-width:calc(100vw - 32px);border-radius:22px;background:rgba(var(--panel-rgb),.9);backdrop-filter:blur(24px) saturate(1.7);-webkit-backdrop-filter:blur(24px) saturate(1.7);border:1px solid rgba(var(--tint-rgb),.1);box-shadow:0 24px 70px rgba(0,0,0,.5);display:flex;flex-direction:column;transform:translateX(calc(-100% - 24px));transition:transform .42s cubic-bezier(.32,.72,0,1);visibility:hidden}
[data-theme="light"] .dn-drawer{box-shadow:0 24px 70px rgba(15,23,42,.18)}
.dn-drawer.open{transform:none;visibility:visible}
.dn-drawer:not(.open){transition:transform .42s cubic-bezier(.32,.72,0,1),visibility 0s .42s}
.dn-head{display:flex;align-items:center;justify-content:space-between;padding:10px 8px 6px 16px;font-weight:600;font-size:14px}
.dn-brand{display:flex;align-items:center;gap:8px}
.dn-scroll{flex:1;overflow-y:auto;padding:4px 10px 6px}
.dn-item{display:flex;align-items:center;gap:11px;min-height:38px;padding:0 10px;border-radius:11px;font-size:14px;color:var(--text-soft,var(--text));text-decoration:none;transition:background .15s}
.dn-item svg{color:var(--muted);flex:none}
.dn-item:hover{background:rgba(var(--tint-rgb),.06)}
.dn-item.on{background:rgba(var(--tint-rgb),.09);color:var(--text);font-weight:600}
.dn-item.on svg{color:var(--text)}
.dn-proj{min-height:34px;font-size:13.5px;color:var(--muted)}
.dn-proj .dot{width:18px;display:flex;justify-content:center;flex:none}
.dn-proj .dot i{width:6px;height:6px;border-radius:50%;background:rgba(var(--tint-rgb),.25)}
.dn-proj.cur{color:var(--text);font-weight:600}
.dn-proj.cur .dot i{background:linear-gradient(135deg,var(--line),var(--line2))}
.dn-proj .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dn-pin{margin-left:auto;font-size:10.5px;border:1px solid var(--border);border-radius:999px;padding:0 7px;flex:none}
.dn-sec{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:12px 10px 4px}
.dn-line{height:1px;background:rgba(var(--tint-rgb),.07);margin:8px 6px}
.dn-spark{display:flex;align-items:center;gap:12px;margin-top:12px;padding:11px 12px;border-radius:16px;border:1px solid var(--border);background:linear-gradient(135deg,rgba(var(--line-rgb),.10),rgba(var(--line2-rgb),.10)),var(--surface-subtle);color:var(--text);text-decoration:none;transition:transform .15s}
.dn-spark:active{transform:scale(.98)}
.dn-bottom{padding:4px 10px 10px;border-top:1px solid rgba(var(--tint-rgb),.07)}
`;

// Un seul et même menu sur mobile ET ordinateur, pour laisser toute la
// largeur de l'écran au contenu (pas de barre fixe qui prend de la place).
// Sur ordinateur (25/12, demandé par Raphaël) : il s'ouvre tout seul quand la
// souris touche le bord gauche de l'écran, et se ferme quand elle en sort.
// Sur téléphone (pas de souris) : le petit rectangle en haut à gauche, et on
// touche à côté pour fermer.
// home : sur l'Accueil (23/12), aucun projet n'est ouvert, donc pas de pages
// de projet dans le menu : Accueil, la liste des projets et le compte.
export function DrawerNav({ home = false }: { home?: boolean } = {}) {
  const lang = useSiteLang();
  const en = lang === "en";
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // "hover" : ouvert par la souris (pas de voile) ; "click" : par le bouton.
  const [via, setVia] = useState<"hover" | "click">("click");
  const canHover = useRef(false);
  const inside = useRef(false);
  const popOpen = useRef(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Projet affiché (?idea=…) : gardé d'une page à l'autre, sinon chaque page
  // retombait sur le projet le plus récent.
  const [ideaQuery, setIdeaQuery] = useState("");
  const [currentIdea, setCurrentIdea] = useState<string | null>(null);
  // Projets du menu (23/12) : chargés à la première ouverture seulement.
  const [projects, setProjects] = useState<{ id: string; title: string; hidden: boolean }[] | null>(null);
  useEffect(() => {
    if (!open || projects) return;
    fetch("/api/projects/list", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setProjects(Array.isArray(d?.projects) ? d.projects : []))
      .catch(() => setProjects([]));
  }, [open, projects]);
  // Essai en cours ? Pour afficher « Bilan et forfaits » dans le menu (24/12).
  const [trial, setTrial] = useState(false);
  useEffect(() => {
    if (!open) return;
    fetch("/api/usage", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setTrial(d?.trial === true))
      .catch(() => {});
  }, [open]);
  useEffect(() => {
    const idea = new URLSearchParams(window.location.search).get("idea");
    setIdeaQuery(idea ? `?idea=${encodeURIComponent(idea)}` : "");
    setCurrentIdea(idea);
    canHover.current = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }, []);

  const show = useCallback((how: "hover" | "click") => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    setVia(how);
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    setOpen(false);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !popOpen.current) hide();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hide]);
  useEffect(() => () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
  }, []);

  // La souris sort du menu : il se ferme (sauf si une fenêtre du compte est ouverte).
  function onLeave() {
    inside.current = false;
    if (!canHover.current || popOpen.current) return;
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setOpen(false), 250);
  }
  const onAccountOpen = useCallback((o: boolean) => {
    popOpen.current = o;
    // Fenêtre du compte fermée en touchant à côté du menu : le menu se ferme aussi.
    if (!o && canHover.current && !inside.current) setOpen(false);
  }, []);

  const isOn = (href: string) => !home && pathname === href;

  return (
    <>
      <style>{CSS}</style>
      {/* Bouton « Donner mon avis », présent sur toutes les pages du tableau de bord. */}
      <FeedbackWidget />
      <div className="dn-cap">
        <button className="dn-ib" onClick={() => show("click")} aria-label={en ? "Open menu" : "Ouvrir le menu"} aria-expanded={open}>
          <Icon d={ICONS.sidebar} size={20} />
        </button>
        <span className="dn-sep" aria-hidden />
        {/* Tokens restants, toujours visibles (23/12). */}
        <TokenMeter variant="bare" />
      </div>

      {/* Bord gauche de l'écran : la souris le touche, le menu s'ouvre. */}
      <div
        className="dn-edge"
        aria-hidden
        onMouseEnter={() => {
          if (canHover.current && !open) show("hover");
        }}
      />
      <div className={`dn-scrim${open && (via === "click" || !canHover.current) ? " on" : ""}`} onClick={hide} />

      <nav
        className={`dn-drawer${open ? " open" : ""}`}
        aria-label="Menu"
        onMouseEnter={() => {
          inside.current = true;
          if (leaveTimer.current) clearTimeout(leaveTimer.current);
        }}
        onMouseLeave={onLeave}
      >
        <div className="dn-head">
          <span className="dn-brand">
            <BrandMark size={22} />
            Spark Idea
          </span>
          <button className="dn-ib" onClick={hide} aria-label={en ? "Close menu" : "Fermer le menu"}>
            <Icon d={ICONS.sidebar} size={20} />
          </button>
        </div>
        <div className="dn-scroll">
          {/* Accueil tout en haut : c'est là qu'on change de projet (23/12). */}
          <Link href="/dashboard/ideas" onClick={hide} className={`dn-item${home ? " on" : ""}`}>
            <Icon d={ICONS.home} />
            {en ? "Home" : "Accueil"}
          </Link>
          {projects && projects.length > 0 && (
            <>
              <div className="dn-sec">{en ? "Projects" : "Projets"}</div>
              {projects.map((p) => {
                const href = p.hidden
                  ? `/dashboard/ideas?unlock=${encodeURIComponent(p.id)}&next=${encodeURIComponent(`/dashboard?idea=${p.id}`)}`
                  : `/dashboard?idea=${encodeURIComponent(p.id)}`;
                const cur = !home && currentIdea === p.id;
                return (
                  <Link key={p.id} href={href} prefetch={false} onClick={hide} className={`dn-item dn-proj${cur ? " cur" : ""}`}>
                    <span className="dot">
                      <i />
                    </span>
                    <span className="t">{p.title}</span>
                    {p.hidden && <span className="dn-pin">PIN</span>}
                  </Link>
                );
              })}
              {!home && <div className="dn-line" />}
            </>
          )}
          {!home &&
            NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={`${item.href}${ideaQuery}`}
                onClick={hide}
                prefetch={!PAGES_WITH_PAID_SIDE_EFFECT.has(item.href)}
                className={`dn-item${isOn(item.href) ? " on" : ""}`}
              >
                <Icon d={item.icon} />
                {en ? item.en : item.fr}
              </Link>
            ))}
          {trial && (
            <Link href="/dashboard/bilan" onClick={hide} className={`dn-item${isOn("/dashboard/bilan") ? " on" : ""}`}>
              <Icon d={ICONS.card} />
              {en ? "Summary and plans" : "Bilan et forfaits"}
            </Link>
          )}
          {/* Spark, l'IA : juste sous la liste, en grand, avec le logo, sur
              toutes les pages et pour tous les forfaits, pour que le client
              sache toujours où lui parler (24/12, Raphaël). */}
          <Link href={home ? "/dashboard/ai" : `/dashboard/ai${ideaQuery}`} onClick={hide} className="dn-spark">
            <BrandLogo size={40} />
            <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 15, fontWeight: 650 }}>Spark</span>
              <span style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.35 }}>
                {en ? "Your AI, it knows your project" : "Ton IA, elle connaît ton projet"}
              </span>
            </span>
            <span aria-hidden style={{ marginLeft: "auto", color: "var(--muted)", display: "flex" }}>
              <Icon d={ICONS.chev} size={16} />
            </span>
          </Link>
        </div>
        {/* En bas : Paramètres, puis ton compte (le rond et l'anneau des tokens). */}
        <div className="dn-bottom">
          <Link
            href={home ? "/dashboard/settings" : `/dashboard/settings${ideaQuery}`}
            onClick={hide}
            className={`dn-item${isOn("/dashboard/settings") ? " on" : ""}`}
          >
            <Icon d={ICONS.sliders} />
            {en ? "Settings" : "Paramètres"}
          </Link>
          <AccountFooter settingsHref={home ? "/dashboard/settings" : `/dashboard/settings${ideaQuery}`} onOpenChange={onAccountOpen} />
        </div>
      </nav>
    </>
  );
}
