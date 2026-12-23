"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FeedbackWidget } from "./FeedbackWidget";
import { TokenMeter } from "./TokenMeter";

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
  { label: "Tableau de bord", href: "/dashboard" },
  { label: "Actions", href: "/dashboard/quests" },
  { label: "Analyse", href: "/dashboard/analyse" },
  { label: "Concurrence", href: "/dashboard/concurrence" },
  { label: "Business plan", href: "/dashboard/plan" },
  { label: "Actus & règles", href: "/dashboard/actus" },
  { label: "Historique", href: "/dashboard/ideas" },
];

// Un seul et même pattern de navigation sur mobile ET desktop, décidé pour
// laisser toute la largeur de l'écran au contenu (pas de sidebar fixe qui
// bouffe de la place en permanence).
export function DrawerNav() {
  const [open, setOpen] = useState(false);
  // Projet affiché (?idea=…) : gardé d'une page à l'autre, sinon chaque page
  // retombait sur le projet le plus récent.
  const [ideaQuery, setIdeaQuery] = useState("");
  useEffect(() => {
    const idea = new URLSearchParams(window.location.search).get("idea");
    setIdeaQuery(idea ? `?idea=${encodeURIComponent(idea)}` : "");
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
          transform: open ? "translateX(0)" : "translateX(-100%)",
          transition: "transform 0.3s ease",
        }}
      >
        <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 24, paddingLeft: 6 }}>
          ◆ Spark Idea
        </div>
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href === "/dashboard/ideas" ? item.href : `${item.href}${ideaQuery}`}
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
        {/* Spark, l'IA : à part, sous le menu, avec son logo, pour que le
            client prenne l'habitude d'y aller (19/12, décidé avec Raphaël). */}
        <Link
          href={`/dashboard/ai${ideaQuery}`}
          onClick={() => setOpen(false)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginTop: 22,
            padding: "11px 10px",
            borderRadius: 12,
            border: "1px solid var(--border)",
            background: "var(--surface-subtle)",
            color: "var(--text)",
            fontSize: 14,
            fontWeight: 600,
            textDecoration: "none",
          }}
        >
          <span
            aria-hidden
            style={{
              flex: "none",
              width: 26,
              height: 26,
              borderRadius: "50%",
              background: "linear-gradient(135deg, #22d3ee, #a855f7)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="14" height="14" viewBox="0 0 16 16">
              <path d="M8 1.5l1.6 4.9 4.9 1.6-4.9 1.6L8 14.5l-1.6-4.9L1.5 8l4.9-1.6z" fill="#fff" />
            </svg>
          </span>
          <span>
            Spark
            <span style={{ display: "block", fontWeight: 400, fontSize: 11.5, color: "var(--muted)", marginTop: 1 }}>Ton IA, pose-lui tout</span>
          </span>
        </Link>
        <div style={{ marginTop: "auto" }}>
          <TokenMeter variant="card" />
        </div>
        <Link
          href={`/dashboard/settings${ideaQuery}`}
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
