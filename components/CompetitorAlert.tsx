"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { MarketScan } from "@/lib/market-types";
import type { NewsFeed, NewsItem } from "@/lib/news-types";
import { unseenNewcomers } from "@/lib/market-watch";

// Alerte « Du nouveau pour ton projet », en haut du tableau de bord
// (forfaits Pro et plus). Elle regroupe tout ce qui a bougé depuis la
// dernière visite, uniquement depuis des sources officielles :
// - les nouveaux concurrents déclarés dans l'annuaire des entreprises ;
// - les nouvelles règles, aides, obligations et échéances publiées par
//   l'administration (service-public.gouv.fr) qui concernent le projet.
// Quand une vérification est due, elle se lance toute seule à l'ouverture
// de la page : le client n'a rien à cliquer.

type Newcomer = { name: string; address: string; siret: string };

function dateFr(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("fr-FR") : "";
}

// Même règle que lib/news.ts (unseenNews), recopiée ici : lib/news.ts
// importe le SDK Anthropic, qui ne doit pas partir dans le navigateur.
function unseenNewsItems(feed: NewsFeed | null): NewsItem[] {
  if (!feed || feed.newSeen || !feed.newLinks || feed.newLinks.length === 0) return [];
  const wanted = new Set(feed.newLinks);
  return feed.items.filter((n) => wanted.has(n.link));
}

async function post<T>(url: string, ideaId: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId }),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export function ProjectUpdates({
  ideaId,
  initialMarket,
  marketWatch,
  initialNews,
  newsWatch,
}: {
  ideaId: string;
  initialMarket: MarketScan | null;
  marketWatch: { refreshEveryDays: number; due: boolean } | null;
  initialNews: NewsFeed | null;
  newsWatch: { label: string; due: boolean } | null;
}) {
  const [market, setMarket] = useState<MarketScan | null>(initialMarket);
  const [news, setNews] = useState<NewsFeed | null>(initialNews);
  const [checking, setChecking] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const jobs: Promise<unknown>[] = [];
    // L'une après l'autre côté serveur n'est pas nécessaire : chaque route
    // relit le projet juste avant d'écrire.
    if (marketWatch?.due) {
      jobs.push(
        post<{ market?: MarketScan }>("/api/market/refresh", ideaId).then((d) => {
          if (d?.market) setMarket(d.market);
        })
      );
    }
    if (newsWatch?.due) {
      jobs.push(
        post<{ news?: NewsFeed }>("/api/news/refresh", ideaId).then((d) => {
          if (d?.news) setNews(d.news);
        })
      );
    }
    if (jobs.length === 0) return;
    setChecking(true);
    Promise.all(jobs).finally(() => setChecking(false));
  }, [ideaId, marketWatch?.due, newsWatch?.due]);

  async function markSeen() {
    setDismissed(true);
    await post("/api/market/seen", ideaId);
  }

  const newcomers: Newcomer[] = unseenNewcomers(market);
  const freshNews = unseenNewsItems(news);
  const total = newcomers.length + freshNews.length;

  if (total > 0 && !dismissed) {
    return (
      <div
        className="panel"
        role="alert"
        style={{
          width: "100%",
          padding: "16px 18px",
          marginBottom: 14,
          border: "1px solid rgba(var(--warning-rgb), 0.55)",
          boxShadow: "0 0 24px rgba(var(--warning-rgb), 0.10)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <span style={{ fontSize: 18 }}>✨</span>
          <strong style={{ fontSize: 15 }}>Du nouveau pour ton projet</strong>
          <span
            style={{
              marginLeft: "auto",
              fontSize: 11,
              fontWeight: 700,
              padding: "2px 8px",
              borderRadius: 999,
              background: "rgba(var(--warning-rgb), 0.18)",
              color: "var(--warning)",
            }}
          >
            {total}
          </span>
        </div>

        {newcomers.length > 0 && market && (
          <section style={{ marginBottom: freshNews.length > 0 ? 14 : 10 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
              ⚠️ {newcomers.length} nouveau{newcomers.length > 1 ? "x" : ""} concurrent{newcomers.length > 1 ? "s" : ""} à{" "}
              {market.city}
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
              Déclaré{newcomers.length > 1 ? "s" : ""} dans l&apos;annuaire officiel des entreprises
              {market.previousFetchedAt ? ` depuis le ${dateFr(market.previousFetchedAt)}` : ""}, sur ton activité.
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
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
              {newcomers.length > 3 && (
                <li style={{ fontSize: 12.5, color: "var(--muted)" }}>
                  … et {newcomers.length - 3} autre{newcomers.length - 3 > 1 ? "s" : ""}
                </li>
              )}
            </ul>
            <Link
              href={`/dashboard/concurrence?idea=${ideaId}`}
              style={{ display: "inline-block", marginTop: 6, fontSize: 12.5, color: "var(--line)" }}
            >
              Voir ma concurrence →
            </Link>
          </section>
        )}

        {freshNews.length > 0 && (
          <section style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
              📜 {freshNews.length} nouveauté{freshNews.length > 1 ? "s" : ""} officielle{freshNews.length > 1 ? "s" : ""} pour
              ton entreprise
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
              Règles, aides, obligations ou échéances publiées par l&apos;administration (service-public.gouv.fr).
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
              {freshNews.slice(0, 3).map((n) => (
                <li key={n.link} style={{ fontSize: 13, lineHeight: 1.45 }}>
                  <a href={n.link} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "inherit" }}>
                    {n.title}
                  </a>
                  {n.why && <div style={{ color: "var(--muted)", fontSize: 12.5 }}>{n.why}</div>}
                </li>
              ))}
              {freshNews.length > 3 && (
                <li style={{ fontSize: 12.5, color: "var(--muted)" }}>
                  … et {freshNews.length - 3} autre{freshNews.length - 3 > 1 ? "s" : ""}
                </li>
              )}
            </ul>
            <Link
              href={`/dashboard/actus?idea=${ideaId}`}
              style={{ display: "inline-block", marginTop: 6, fontSize: 12.5, color: "var(--line)" }}
            >
              Voir toutes mes actus →
            </Link>
          </section>
        )}

        <button type="button" className="btn-secondary" onClick={markSeen} style={{ fontSize: 12.5, padding: "6px 14px" }}>
          OK, vu
        </button>
      </div>
    );
  }

  const parts: string[] = [];
  if (marketWatch && market) {
    const next = new Date(new Date(market.fetchedAt).getTime() + marketWatch.refreshEveryDays * 86400000).toISOString();
    parts.push(`concurrence vérifiée le ${dateFr(market.fetchedAt)}, prochaine le ${dateFr(next)}`);
  }
  if (newsWatch) parts.push(`règles et aides officielles suivies ${newsWatch.label}`);
  if (parts.length === 0) return null;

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
        <span>Veille en cours : on regarde ce qui a bougé pour ton projet…</span>
      ) : (
        <span>Veille active · {parts.join(" · ")}</span>
      )}
    </div>
  );
}
