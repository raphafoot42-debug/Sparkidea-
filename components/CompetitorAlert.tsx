"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { MarketScan } from "@/lib/market-types";
import { unseenNewcomers } from "@/lib/market-watch";

// Alerte « nouveaux concurrents » en haut du tableau de bord (forfaits avec
// veille). Si la veille est due, elle se lance toute seule à l'ouverture de
// la page : le client n'a rien à cliquer. L'annuaire officiel est gratuit,
// cette vérification ne coûte rien en IA.

type Newcomer = { name: string; address: string; siret: string };

function dateFr(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("fr-FR") : "";
}

export function CompetitorAlert({
  ideaId,
  watchLabel,
  refreshEveryDays,
  due,
  initialMarket,
}: {
  ideaId: string;
  watchLabel: string;
  refreshEveryDays: number;
  due: boolean;
  initialMarket: MarketScan;
}) {
  const [market, setMarket] = useState<MarketScan>(initialMarket);
  const [newcomers, setNewcomers] = useState<Newcomer[]>(unseenNewcomers(initialMarket));
  const [checking, setChecking] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!due || started.current) return;
    started.current = true;
    setChecking(true);
    fetch("/api/market/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { market?: MarketScan } | null) => {
        if (data?.market) {
          setMarket(data.market);
          setNewcomers(unseenNewcomers(data.market));
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [due, ideaId]);

  async function markSeen() {
    setDismissed(true);
    await fetch("/api/market/seen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId }),
    }).catch(() => {});
  }

  const next = new Date(new Date(market.fetchedAt).getTime() + refreshEveryDays * 86400000).toISOString();

  if (newcomers.length > 0 && !dismissed) {
    const n = newcomers.length;
    return (
      <div
        className="panel"
        role="alert"
        style={{
          width: "100%",
          padding: "16px 18px",
          marginBottom: 14,
          border: "1px solid rgba(245,158,11,0.55)",
          boxShadow: "0 0 24px rgba(245,158,11,0.10)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <span style={{ fontSize: 18 }}>⚠️</span>
          <strong style={{ fontSize: 15 }}>
            {n} nouveau{n > 1 ? "x" : ""} concurrent{n > 1 ? "s" : ""} à {market.city}
          </strong>
        </div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 10, lineHeight: 1.5 }}>
          Déclaré{n > 1 ? "s" : ""} dans l&apos;annuaire officiel des entreprises
          {market.previousFetchedAt ? ` depuis le ${dateFr(market.previousFetchedAt)}` : ""}, sur ton activité.
        </div>
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
          {newcomers.slice(0, 3).map((b) => (
            <li key={b.siret} style={{ fontSize: 13, lineHeight: 1.45 }}>
              <a
                href={`https://annuaire-entreprises.data.gouv.fr/etablissement/${b.siret}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontWeight: 600, color: "inherit" }}
              >
                {b.name}
              </a>
              <span style={{ color: "var(--muted)" }}> · {b.address}</span>
            </li>
          ))}
          {n > 3 && <li style={{ fontSize: 12.5, color: "var(--muted)" }}>… et {n - 3} autre{n - 3 > 1 ? "s" : ""}</li>}
        </ul>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href={`/dashboard/concurrence?idea=${ideaId}`} className="btn-primary" style={{ fontSize: 12.5, padding: "6px 14px" }}>
            Voir ma concurrence →
          </Link>
          <button type="button" className="btn-secondary" onClick={markSeen} style={{ fontSize: 12.5, padding: "6px 14px" }}>
            OK, vu
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        flexWrap: "wrap",
        fontSize: 12,
        color: "var(--muted)",
        marginBottom: 10,
        textAlign: "center",
      }}
    >
      <span style={{ width: 7, height: 7, borderRadius: 999, background: "var(--success)", display: "inline-block" }} />
      {checking ? (
        <span>Veille concurrence : vérification en cours dans l&apos;annuaire officiel…</span>
      ) : (
        <span>
          {watchLabel} · dernière vérification le {dateFr(market.fetchedAt)} · prochaine le {dateFr(next)}
        </span>
      )}
    </div>
  );
}
