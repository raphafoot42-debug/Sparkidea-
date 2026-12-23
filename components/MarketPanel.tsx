"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import type { MarketScan } from "@/lib/market-types";

// « Concurrence réelle » : bouton qui ouvre la liste des entreprises trouvées
// dans l'annuaire public (lib/competitors.ts). En gratuit (market.locked),
// on montre les vrais totaux et un seul exemple, avec l'invitation à
// débloquer la liste complète. Sur le tableau de bord, la liste entière.

function yearOf(date: string | null): string | null {
  if (!date) return null;
  const year = date.slice(0, 4);
  return /^\d{4}$/.test(year) ? year : null;
}

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
}

export function MarketPanel({
  market,
  onUnlock,
  buttonStyle,
  compact = false,
}: {
  market: MarketScan | null | undefined;
  onUnlock?: () => void;
  buttonStyle?: CSSProperties;
  // Libellé court (« 🔎 36 entreprises déjà là »), pour les barres étroites.
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!market || market.groups.length === 0) return null;

  const firstTotal = market.groups[0]?.total ?? 0;
  const locked = market.locked === true;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-secondary"
        style={{ borderRadius: 999, fontSize: 12.5, ...buttonStyle }}
      >
        {compact
          ? `${plural(firstTotal, "entreprise déjà là", "entreprises déjà là")}`
          : `Concurrence réelle · ${plural(firstTotal, "entreprise", "entreprises")} à ${market.city}`}
      </button>

      {open && (
        <div
          style={{
            // Toujours cliquable, même si le bouton est rangé dans une barre
            // qui ignore les clics (pointer-events: none sur /result) : sinon
            // « Revenir » ne répondait pas.
            pointerEvents: "auto",
            position: "fixed",
            inset: 0,
            zIndex: 80,
            background: "var(--bg)",
            overflowY: "auto",
            padding: "24px 20px 60px",
          }}
        >
          <div style={{ maxWidth: 720, margin: "0 auto" }}>
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary" style={{ marginBottom: 22 }}>
              ← Revenir
            </button>
            <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>
              Concurrence réelle
            </div>
            <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 6 }}>Ce qui existe déjà autour de {market.city}</h1>
            <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: 24 }}>
              Entreprises en activité trouvées dans l&apos;annuaire officiel, pour ton activité et ta zone. Toutes ne sont
              pas forcément des concurrents directs : sers-t&apos;en pour repérer qui est déjà là, puis va voir sur place.
            </p>

            {market.groups.map((group, gi) => {
              const hidden = Math.max(0, group.total - group.items.length);
              return (
                <section key={group.label} className="panel" style={{ padding: "18px 20px", marginBottom: 14 }}>
                  <h2 style={{ fontSize: 15.5, fontWeight: 600, marginBottom: 4 }}>{group.label}</h2>
                  <div style={{ fontSize: 13, color: "var(--line)", marginBottom: 12 }}>
                    {plural(group.total, "entreprise trouvée", "entreprises trouvées")}
                  </div>

                  {group.items.length > 0 && (
                    <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
                      {group.items.map((b) => (
                        <li key={b.siret} style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(var(--tint-rgb), 0.04)" }}>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>{b.name}</div>
                          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>{b.address}</div>
                          {yearOf(b.created) && (
                            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>Ouvert en {yearOf(b.created)}</div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {locked && hidden > 0 && (
                    <div
                      style={{
                        marginTop: 12,
                        padding: "12px 14px",
                        borderRadius: 10,
                        border: "1px solid rgba(var(--line-rgb), 0.35)",
                        fontSize: 13,
                        color: "var(--text-soft)",
                        lineHeight: 1.55,
                      }}
                    >
                      {gi === 0 && group.items.length > 0 ? `${plural(group.items.length, "exemple", "exemples")} sur ${group.total}. ` : ""}
                      La liste complète, avec les noms, les adresses et la carte, est déjà prête pour toi.
                    </div>
                  )}

                  {!locked && hidden > 0 && (
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 10 }}>
                      … et {plural(hidden, "autre", "autres")} dans l&apos;annuaire.
                    </div>
                  )}
                </section>
              );
            })}

            {!locked && (
              <a href="/dashboard/concurrence" className="btn-primary" style={{ display: "inline-block", marginTop: 4, marginBottom: 10 }}>
                Ouvrir mon espace Concurrence →
              </a>
            )}

            {locked && onUnlock && (
              <div className="panel" style={{ padding: "18px 20px", marginTop: 6, textAlign: "center" }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 6 }}>Vois qui est déjà installé près de chez toi</div>
                <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.6, marginBottom: 12 }}>
                  Noms, adresses et dates d&apos;ouverture, avec ton plan complet. Essai gratuit de 4 jours, sans carte
                  bancaire.
                </div>
                <button type="button" onClick={onUnlock} className="btn-primary">
                  Débloquer la liste complète →
                </button>
              </div>
            )}

            <p style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 10, lineHeight: 1.6 }}>
              Source : {market.source}. Recherche du {new Date(market.fetchedAt).toLocaleDateString("fr-FR")}. Seules les
              entreprises dont les informations sont publiques sont affichées, sans aucun nom de personne.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
