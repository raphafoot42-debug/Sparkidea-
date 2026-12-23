"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FeedbackWidget } from "./FeedbackWidget";
import { TokenMeter } from "./TokenMeter";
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

const NAV_ITEMS = [
  { label: "Carte du projet", href: "/dashboard" },
  { label: "Actions", href: "/dashboard/quests" },
  { label: "Analyse", href: "/dashboard/analyse" },
  { label: "Concurrence", href: "/dashboard/concurrence" },
  { label: "Business plan", href: "/dashboard/plan" },
  { label: "Actus & règles", href: "/dashboard/actus" },
];

// Un seul et même pattern de navigation sur mobile ET desktop, décidé pour
// laisser toute la largeur de l'écran au contenu (pas de sidebar fixe qui
// bouffe de la place en permanence).
// home : sur l'Accueil (23/12), aucun projet n'est ouvert, donc pas de pages
// de projet dans le menu : Accueil, la liste des projets et le compte.
export function DrawerNav({ home = false }: { home?: boolean } = {}) {
  const lang = useSiteLang();
  const [open, setOpen] = useState(false);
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
  }, []);

  return (
    <>
      {/* Bouton « Donner mon avis », présent sur toutes les pages du tableau de bord. */}
      <FeedbackWidget />
      <div
        style={{
          position: "fixed",
          top: 14,
          left: 14,
          zIndex: 30,
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <button
          onClick={() => setOpen(true)}
          aria-label="Ouvrir le menu"
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            color: "var(--text)",
            cursor: "pointer",
            backdropFilter: "blur(6px)",
          }}
        >
          ☰
        </button>
        {/* Tokens restants, toujours visibles (23/12). */}
        <TokenMeter variant="pill" />
      </div>

      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 40,
            background: "rgba(0,0,0,0.5)",
          }}
        />
      )}

      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          bottom: 0,
          zIndex: 50,
          width: 240,
          background: "var(--panel)",
          borderRight: "1px solid var(--border)",
          padding: "18px 14px",
          display: "flex",
          flexDirection: "column",
          overflowY: "auto",
          transform: open ? "translateX(0)" : "translateX(-100%)",
          transition: "transform 0.3s ease",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 14, marginBottom: 24, paddingLeft: 6 }}>
          <BrandMark size={22} />
          Spark Idea
        </div>
        {/* Accueil tout en haut : c'est là qu'on change de projet (23/12). */}
        <Link
          href="/dashboard/ideas"
          onClick={() => setOpen(false)}
          style={{
            padding: "12px 10px",
            borderRadius: 8,
            fontSize: 14,
            fontWeight: home ? 600 : 500,
            color: home ? "var(--text)" : "var(--text-soft, var(--text))",
            background: home ? "var(--surface-subtle)" : "transparent",
            marginBottom: 2,
          }}
        >
          Accueil
        </Link>
        {projects && projects.length > 0 && (
          <div style={{ margin: home ? "10px 0 0" : "0 0 10px", paddingBottom: home ? 0 : 10, borderBottom: home ? "none" : "1px solid var(--border)" }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--muted)", padding: "4px 10px 6px" }}>
              Projets
            </div>
            {projects.map((p) => {
              const href = p.hidden
                ? `/dashboard/ideas?unlock=${encodeURIComponent(p.id)}&next=${encodeURIComponent(`/dashboard?idea=${p.id}`)}`
                : `/dashboard?idea=${encodeURIComponent(p.id)}`;
              const on = !home && currentIdea === p.id;
              return (
                <Link
                  key={p.id}
                  href={href}
                  prefetch={false}
                  onClick={() => setOpen(false)}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    padding: "9px 10px",
                    borderRadius: 8,
                    fontSize: 13.5,
                    color: on ? "var(--text)" : "var(--muted)",
                    fontWeight: on ? 600 : 400,
                    background: on ? "var(--surface-subtle)" : "transparent",
                  }}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</span>
                  {p.hidden && (
                    <span style={{ fontSize: 10.5, border: "1px solid var(--border)", borderRadius: 999, padding: "0 7px", flex: "none" }}>PIN</span>
                  )}
                </Link>
              );
            })}
          </div>
        )}
        {!home && NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={`${item.href}${ideaQuery}`}
            onClick={() => setOpen(false)}
            prefetch={!PAGES_WITH_PAID_SIDE_EFFECT.has(item.href)}
            style={{
              padding: "12px 10px",
              borderRadius: 8,
              fontSize: 14,
              color: "var(--muted)",
              marginBottom: 2,
            }}
          >
            {item.label}
          </Link>
        ))}
        {trial && (
          <Link
            href="/dashboard/bilan"
            onClick={() => setOpen(false)}
            style={{ padding: "12px 10px", borderRadius: 8, fontSize: 14, color: "var(--muted)", marginBottom: 2 }}
          >
            {lang === "en" ? "Summary and plans" : "Bilan et forfaits"}
          </Link>
        )}
        {/* Spark, l'IA : juste sous la liste, en grand, avec le logo, sur
            toutes les pages et pour tous les forfaits, pour que le client
            sache toujours où lui parler (24/12, Raphaël). */}
        <Link
          href={home ? "/dashboard/ai" : `/dashboard/ai${ideaQuery}`}
          onClick={() => setOpen(false)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginTop: 14,
            padding: "12px",
            borderRadius: 16,
            border: "1px solid var(--border)",
            background: "linear-gradient(135deg, rgba(var(--line-rgb), .10), rgba(var(--line2-rgb), .10)), var(--surface-subtle)",
            color: "var(--text)",
            textDecoration: "none",
          }}
        >
          <BrandLogo size={44} />
          <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 15.5, fontWeight: 650 }}>Spark</span>
            <span style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.35 }}>
              {lang === "en" ? "Your AI, it knows your project" : "Ton IA, elle connaît ton projet"}
            </span>
          </span>
          <span aria-hidden style={{ marginLeft: "auto", color: "var(--muted)", fontSize: 18 }}>›</span>
        </Link>
        {/* En bas : le compteur, puis Paramètres tout en bas. */}
        <div style={{ marginTop: "auto", paddingTop: 16 }}>
          <TokenMeter variant="card" />
        </div>
        <Link
          href={home ? "/dashboard/settings" : `/dashboard/settings${ideaQuery}`}
          onClick={() => setOpen(false)}
          style={{
            marginTop: 10,
            padding: "12px 10px",
            borderRadius: 8,
            fontSize: 14,
            color: "var(--muted)",
            borderTop: "1px solid var(--border)",
            paddingTop: 16,
          }}
        >
          Paramètres
        </Link>
      </div>
    </>
  );
}
