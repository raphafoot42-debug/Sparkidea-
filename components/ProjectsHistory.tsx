"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { levelColors } from "@/lib/level-colors";
import { ProjectLockDialog, type LockMode } from "./ProjectLockDialog";
import { useSiteLang } from "./LangProvider";

// Cartes de la page « Historique ». Au clic sur un projet :
//   - protégé par un code PIN pas encore saisi sur cet appareil → on le demande ;
//   - sans code PIN → les 3 premières fois, on propose d'en créer un ;
//   - sinon → on entre.

export type HistoryProject = {
  id: string;
  title: string;
  score: number | null;
  excerpt: string;
  progress: number; // 0-100 dans le palier en cours
  level: number; // 0 = 0-100 %, 1 = 100-200 %…
  owner: string | null; // petit nom du propriétaire (Paramètres), ex. « Max »
  locked: boolean;
  hidden: boolean; // protégé et pas encore ouvert sur cet appareil
};

type Props = {
  projects: HistoryProject[];
  maxIdeas: number;
  locksReady: boolean;
  unlockId?: string;
  nextPath?: string;
};

const OFFER_MAX = 3;
const offerKey = (id: string) => `spark_pin_offer_${id}`;

function offersShown(id: string): number {
  try {
    return Number(localStorage.getItem(offerKey(id)) ?? "0") || 0;
  } catch {
    return OFFER_MAX;
  }
}

function markOfferShown(id: string) {
  try {
    localStorage.setItem(offerKey(id), String(offersShown(id) + 1));
  } catch {
    // stockage indisponible : rien de grave
  }
}

export function ProjectsHistory({ projects, maxIdeas, locksReady, unlockId, nextPath }: Props) {
  const en = useSiteLang() === "en";
  const router = useRouter();
  const [dialog, setDialog] = useState<{ id: string; mode: LockMode; next?: string } | null>(null);

  // Arrivée depuis une page d'un projet protégé : on demande le code PIN tout de suite.
  useEffect(() => {
    if (unlockId && projects.some((p) => p.id === unlockId && p.hidden)) {
      setDialog({ id: unlockId, mode: "unlock", next: nextPath });
    }
  }, [unlockId, nextPath, projects]);

  const active = dialog ? projects.find((p) => p.id === dialog.id) : null;

  function enter(id: string, next?: string) {
    router.push(next && next.startsWith("/dashboard") && !next.startsWith("//") ? next : `/dashboard?idea=${id}`);
  }

  function onOpen(p: HistoryProject) {
    if (p.hidden) return setDialog({ id: p.id, mode: "unlock" });
    if (!p.locked && locksReady && offersShown(p.id) < OFFER_MAX) {
      markOfferShown(p.id);
      return setDialog({ id: p.id, mode: "offer" });
    }
    enter(p.id);
  }

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 12 }}>
        {projects.map((p) => {
          const [c1, c2] = levelColors(p.level);
          const total = Math.round(p.progress); // progression du palier en cours (avant : 246 %)
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onOpen(p)}
              className="panel history-card"
              style={{
                display: "flex",
                flexDirection: "column",
                textAlign: "left",
                color: "inherit",
                font: "inherit",
                cursor: "pointer",
                padding: "14px 16px",
                minHeight: 132,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, width: "100%" }}>
                <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35, overflowWrap: "anywhere" }}>{p.title}</span>
                {p.score != null && (
                  <span style={{ fontSize: 12, color: "var(--line)", fontWeight: 600, flexShrink: 0 }}>
                    {String(p.score).replace(".", ",")}/10
                  </span>
                )}
                {p.locked && p.score == null && (
                  <span
                    style={{
                      fontSize: 10.5,
                      color: "var(--muted)",
                      border: "1px solid var(--border)",
                      borderRadius: 999,
                      padding: "1px 8px",
                      flexShrink: 0,
                    }}
                  >
                    PIN
                  </span>
                )}
              </div>

              {p.owner && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                  <span
                    aria-hidden
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: "50%",
                      background: "rgba(var(--tint-rgb), 0.08)",
                      border: "1px solid var(--border)",
                      fontSize: 9,
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {p.owner.charAt(0).toUpperCase()}
                  </span>
                  <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{p.owner}</span>
                </div>
              )}

              <div
                style={{
                  fontSize: 12,
                  color: "var(--muted)",
                  marginTop: 6,
                  lineHeight: 1.5,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {p.hidden ? (en ? "Protected by a PIN code." : "Protégé par un code PIN.") : p.excerpt}
              </div>

              <div style={{ marginTop: "auto", paddingTop: 12, width: "100%" }}>
                {p.hidden ? (
                  <span style={{ fontSize: 12, color: "var(--line)", fontWeight: 600 }}>{en ? "Enter the PIN code →" : "Saisir le code PIN →"}</span>
                ) : (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          color: c2,
                          border: `1px solid ${c2}`,
                          borderRadius: 999,
                          padding: "1px 7px",
                          opacity: 0.9,
                        }}
                      >
                        {en ? `Level ${p.level + 1}` : `Palier ${p.level + 1}`}
                      </span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: c2 }}>{total}%</span>
                    </div>
                    <div
                      style={{
                        position: "relative",
                        height: 5,
                        borderRadius: 4,
                        overflow: "hidden",
                        background: "var(--border)",
                      }}
                    >
                      <div
                        style={{
                          position: "relative",
                          height: "100%",
                          width: `${p.progress}%`,
                          background: `linear-gradient(90deg, ${c1}, ${c2})`,
                          borderRadius: 4,
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            </button>
          );
        })}

        {/* Le bouton « + Nouveau projet » est en haut à droite de la page ;
            cette carte ne sert plus que quand il n'y a encore aucun projet. */}
        {projects.length === 0 && maxIdeas > 0 && (
          <Link
            href="/dashboard/new"
            className="panel"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: 132,
              fontSize: 13,
              color: "var(--muted)",
              borderStyle: "dashed",
            }}
          >
            {en ? "+ New project" : "+ Nouveau projet"}
          </Link>
        )}
      </div>

      {dialog && active && (
        <ProjectLockDialog
          mode={dialog.mode}
          ideaId={active.id}
          projectTitle={active.title}
          onClose={() => setDialog(null)}
          onUnlocked={() => {
            setDialog(null);
            enter(active.id, dialog.next);
          }}
          onAccept={() => {
            setDialog(null);
            router.push(`/dashboard/settings?idea=${encodeURIComponent(active.id)}&pin=setup#code-pin`);
          }}
          onLater={() => {
            setDialog(null);
            enter(active.id);
          }}
        />
      )}
    </>
  );
}
