"use client";

import { useState } from "react";
import Link from "next/link";
import type { NewsFeed } from "@/lib/news-types";
import { NEWS_RIGHTS, type NewsRights, type TierLevel } from "@/lib/plan-rights";

// Onglet « Actus & règles » : les actualités officielles (service-public.gouv.fr)
// qui concernent le projet, avec « ce que ça change pour toi » à partir du
// forfait Pro. Chaque actu renvoie vers la page officielle, qui fait foi.

function dateFr(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function dateTimeFr(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR")} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

export function NewsSpace({
  ideaId,
  projectTitle,
  initialNews,
  level,
  tierName,
  rights,
  initialNextRefreshAt,
}: {
  ideaId: string;
  projectTitle: string;
  initialNews: NewsFeed | null;
  level: TierLevel;
  tierName: string;
  rights: NewsRights;
  initialNextRefreshAt: string | null;
}) {
  const [news, setNews] = useState<NewsFeed | null>(initialNews);
  const [nextAt, setNextAt] = useState<string | null>(initialNextRefreshAt);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/news/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ideaId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "L'actualisation a échoué, réessaie dans un instant.");
        if (data.nextRefreshAt) setNextAt(data.nextRefreshAt);
        return;
      }
      setNews(data.news);
      setNextAt(new Date(Date.now() + rights.refreshEveryHours * 3600 * 1000).toISOString());
      setMessage(
        data.news.items.length > 0
          ? "Actualités mises à jour."
          : "Aucune actualité officielle récente ne concerne ton projet pour l'instant."
      );
    } catch {
      setMessage("L'actualisation a échoué, réessaie dans un instant.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ maxWidth: 820, margin: "0 auto", padding: "80px 20px 60px" }}>
      <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>
        Actus & règles · {projectTitle}
      </div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Ce qui change pour ton entreprise</h1>
      <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, marginBottom: 22 }}>
        Les nouvelles règles, aides, obligations et échéances publiées par l&apos;administration, triées pour ton
        projet. Chaque actualité renvoie vers la page officielle, qui fait foi.
      </p>

      <div
        className="panel"
        style={{ padding: "16px 18px", marginBottom: 18, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}
      >
        <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>
          Forfait {tierName} : actualisation <strong>{rights.label}</strong>
          {news ? <div style={{ color: "var(--muted)", fontSize: 12.5 }}>Dernière mise à jour le {dateTimeFr(news.fetchedAt)}</div> : null}
          {nextAt ? <div style={{ color: "var(--muted)", fontSize: 12.5 }}>Prochaine possible le {dateTimeFr(nextAt)}</div> : null}
        </div>
        {!nextAt && (
          <button type="button" className="btn-primary" onClick={refresh} disabled={loading} style={{ fontSize: 13 }}>
            {loading ? "Recherche en cours…" : news ? "Voir les dernières actus" : "Voir mes actus"}
          </button>
        )}
        {message && <div style={{ width: "100%", fontSize: 13, color: "var(--text-soft)" }}>{message}</div>}
      </div>

      {news && news.items.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {news.items.map((n) => (
            <article key={n.link} className="panel" style={{ padding: "16px 18px" }}>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 4 }}>{dateFr(n.date)}</div>
              <a href={n.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: 15.5, fontWeight: 600, color: "inherit", lineHeight: 1.4 }}>
                {n.title} ↗
              </a>
              <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.6, marginTop: 6 }}>{n.summary}</p>
              {n.why ? (
                <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, background: "rgba(var(--line-rgb), 0.07)", border: "1px solid rgba(var(--line-rgb), 0.3)", fontSize: 13, lineHeight: 1.55, color: "var(--text-soft)" }}>
                  <strong style={{ color: "var(--line)" }}>Ce que ça change pour toi : </strong>
                  {n.why}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      {news && (
        <p style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 14, lineHeight: 1.6 }}>
          Source : {news.source}. « Ce que ça change pour toi » est une explication générée par Spark pour t&apos;aider
          à repérer ce qui te concerne : ce n&apos;est pas un conseil juridique. En cas de doute, la page officielle et un
          professionnel (expert-comptable, CCI) font foi.
        </p>
      )}

      {level < 3 && (
        <section className="panel" style={{ padding: "18px 20px", marginTop: 18 }}>
          <h2 style={{ fontSize: 15.5, fontWeight: 600, marginBottom: 8 }}>Sois prévenu plus vite</h2>
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6, marginBottom: 12, fontSize: 13, color: "var(--text-soft)", lineHeight: 1.5 }}>
            {level < 1 && (
              <li>
                <strong>Pro</strong> : {NEWS_RIGHTS[1].items} actus {NEWS_RIGHTS[1].label}, avec ce que chacune change pour ton projet.
              </li>
            )}
            {level < 2 && (
              <li>
                <strong>Élite</strong> : {NEWS_RIGHTS[2].items} actus, mises à jour {NEWS_RIGHTS[2].label}.
              </li>
            )}
            <li>
              <strong>VIP</strong> : les actus {NEWS_RIGHTS[3].label}, et Spark les connaît pour répondre à tes questions.
            </li>
          </ul>
          <Link href="/sur-mesure" className="btn-secondary" style={{ fontSize: 13 }}>
            Voir les forfaits →
          </Link>
        </section>
      )}
    </div>
  );
}
