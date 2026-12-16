"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { MarketBusiness, MarketScan } from "@/lib/market-types";
import { EVENT_LABELS, readFigures } from "@/lib/market-types";
import { isRecent, type MarketRights } from "@/lib/market-watch";

// Espace « Concurrence » du tableau de bord : toutes les entreprises trouvées
// dans l'annuaire officiel autour du projet, en tableaux, avec en tête les
// nouveautés (veille) et les ouvertures récentes. Chaque entreprise renvoie
// vers sa fiche publique officielle (annuaire-entreprises.data.gouv.fr).

function yearOf(date: string | null): string {
  return date && /^\d{4}/.test(date) ? date.slice(0, 4) : "—";
}

function fr(n: number): string {
  return n.toLocaleString("fr-FR");
}

function dateFr(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
}

function officialUrl(siret: string): string {
  return `https://annuaire-entreprises.data.gouv.fr/etablissement/${siret}`;
}

export function CompetitionSpace({
  ideaId,
  projectTitle,
  initialMarket,
  rights,
  initialNextRefreshAt,
}: {
  ideaId: string;
  projectTitle: string;
  initialMarket: MarketScan | null;
  rights: MarketRights;
  initialNextRefreshAt: string | null;
}) {
  const [market, setMarket] = useState<MarketScan | null>(initialMarket);
  const [nextAt, setNextAt] = useState<string | null>(initialNextRefreshAt);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const newSet = useMemo(() => new Set(market?.newSirets ?? []), [market]);
  const lockedCount = market?.lockedEventCount ?? market?.events?.length ?? 0;

  const allItems = useMemo(() => {
    const map = new Map<string, MarketBusiness>();
    market?.groups.forEach((g) => g.items.forEach((b) => map.set(b.siret, b)));
    return Array.from(map.values());
  }, [market]);

  const highlights = useMemo(
    () =>
      allItems
        .filter((b) => newSet.has(b.siret) || isRecent(b.created))
        .sort((a, b) => (b.created ?? "").localeCompare(a.created ?? "")),
    [allItems, newSet]
  );

  const needle = filter.trim().toLowerCase();
  const matches = (b: MarketBusiness) =>
    !needle || b.name.toLowerCase().includes(needle) || b.address.toLowerCase().includes(needle);

  const canRefresh = market === null || (rights.refreshEveryDays !== null && !nextAt);

  async function refresh() {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/market/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ideaId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "La recherche a échoué, réessaie dans un instant.");
        if (data.nextRefreshAt) setNextAt(data.nextRefreshAt);
        return;
      }
      const next: MarketScan = data.market;
      setMarket(next);
      if (rights.refreshEveryDays !== null) {
        setNextAt(new Date(Date.now() + rights.refreshEveryDays * 86400000).toISOString());
      }
      const count = next.newSirets?.length ?? 0;
      setMessage(
        next.previousFetchedAt
          ? count > 0
            ? `${count} nouvelle${count > 1 ? "s" : ""} entreprise${count > 1 ? "s" : ""} repérée${count > 1 ? "s" : ""} depuis le ${dateFr(next.previousFetchedAt)}.`
            : `Aucune nouvelle ouverture depuis le ${dateFr(next.previousFetchedAt)}.`
          : "Recherche terminée."
      );
    } catch {
      setMessage("La recherche a échoué, réessaie dans un instant.");
    } finally {
      setLoading(false);
    }
  }

  const watchLabel = rights.label;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "80px 20px 60px" }}>
      <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>
        Concurrence réelle · {projectTitle}
      </div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>
        {market ? `Qui est déjà installé autour de ${market.city}` : "Ta concurrence réelle"}
      </h1>
      <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, marginBottom: 22 }}>
        Les entreprises en activité trouvées dans l&apos;annuaire officiel des entreprises pour ton activité et ta zone.
        Toutes ne sont pas forcément des concurrents directs : sers-t&apos;en pour savoir qui est déjà là, puis va voir sur
        place.
      </p>

      {/* Barre de veille : état, bouton, message */}
      <div className="panel" style={{ padding: "16px 18px", marginBottom: 18, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>
          {market ? (
            <>
              Dernière recherche le <strong>{dateFr(market.fetchedAt)}</strong>
              {watchLabel ? <div style={{ color: "var(--line)", fontSize: 12.5 }}>{watchLabel}</div> : null}
              {nextAt ? (
                <div style={{ color: "var(--muted)", fontSize: 12.5 }}>Prochaine vérification automatique le {dateFr(nextAt)}</div>
              ) : null}
            </>
          ) : (
            "Aucune recherche pour ce projet pour l'instant."
          )}
        </div>
        {canRefresh && (
          <button type="button" className="btn-primary" onClick={refresh} disabled={loading} style={{ fontSize: 13 }}>
            {loading ? "Recherche en cours…" : market ? "Actualiser maintenant" : "Lancer la recherche"}
          </button>
        )}
        {message && <div style={{ width: "100%", fontSize: 13, color: "var(--text-soft)" }}>{message}</div>}
      </div>

      {market && (
        <>
          {/* Chiffres clés */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 22 }}>
            {market.groups.map((g) => (
              <div key={g.label} className="panel" style={{ padding: "14px 16px" }}>
                <div style={{ fontSize: 26, fontWeight: 700, color: "var(--line)" }}>{fr(g.total)}</div>
                <div style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.45 }}>{g.label}</div>
              </div>
            ))}
          </div>

          {/* Ton marché en chiffres (INSEE + annuaire, gratuit, sans IA) */}
          {market.figures && <FiguresPanel market={market} />}

          {/* Événements officiels chez les concurrents (BODACC) */}
          {market.eventsCheckedAt && (
            <section className="panel" style={{ padding: "18px 20px", marginBottom: 18 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>Ce qui se passe chez tes concurrents</h2>
              <p style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 12, lineHeight: 1.55 }}>
                Annonces officielles des 12 derniers mois pour les entreprises de ta liste : difficultés, ventes ou achats de
                fonds de commerce, radiations. Ouvre l&apos;annonce pour savoir exactement ce qui s&apos;est passé.
              </p>
              {rights.level < 1 ? (
                <div style={{ fontSize: 13, color: "var(--text-soft)", lineHeight: 1.55 }}>
                  {lockedCount > 0
                    ? `🔒 ${lockedCount} annonce${lockedCount > 1 ? "s" : ""} officielle${lockedCount > 1 ? "s" : ""} repérée${lockedCount > 1 ? "s" : ""} chez tes concurrents.`
                    : "🔒 Le suivi des annonces officielles de tes concurrents"}{" "}
                  Disponible dès le forfait Pro.{" "}
                  <Link href="/pricing" style={{ color: "var(--line)" }}>
                    Voir les forfaits →
                  </Link>
                </div>
              ) : (market.events?.length ?? 0) === 0 ? (
                <div style={{ fontSize: 13, color: "var(--muted)" }}>
                  Aucune annonce de ce type sur les 12 derniers mois. Vérifié le {dateFr(market.eventsCheckedAt)}.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {market.events!.map((e) => (
                    <div
                      key={`${e.siret}-${e.kind}-${e.date}`}
                      style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", alignItems: "baseline", justifyContent: "space-between", padding: "8px 0", borderTop: "1px solid var(--border)" }}
                    >
                      <div style={{ fontSize: 13.5 }}>
                        <a href={officialUrl(e.siret)} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "inherit" }}>
                          {e.name}
                        </a>
                        <span style={{ color: e.kind === "vente" ? "var(--line)" : "var(--warning)", marginLeft: 8, fontSize: 12.5 }}>
                          {EVENT_LABELS[e.kind]}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {dateFr(e.date)} ·{" "}
                        <a href={e.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--line)" }}>
                          annonce officielle →
                        </a>
                      </div>
                    </div>
                  ))}
                  <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                    Source : BODACC (Bulletin officiel des annonces civiles et commerciales). Vérifié le {dateFr(market.eventsCheckedAt)}.
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Nouveautés en tête */}
          {highlights.length > 0 && (
            <section className="panel" style={{ padding: "18px 20px", marginBottom: 18, borderColor: "rgba(var(--line-rgb), 0.45)" }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>Nouveautés et ouvertures récentes</h2>
              <p style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 12 }}>
                Entreprises repérées depuis ta dernière recherche, ou ouvertes il y a moins d&apos;un an.
              </p>
              <BusinessRows items={highlights.slice(0, 10)} newSet={newSet} />
            </section>
          )}

          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filtrer par nom ou par adresse (ex. une rue, un code postal)"
            style={{ width: "100%", marginBottom: 14, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border)", background: "rgba(var(--tint-rgb), 0.03)", color: "inherit", fontSize: 13.5 }}
          />

          {market.groups.map((g) => {
            const shown = g.items.filter(matches);
            const others = Math.max(0, g.total - g.items.length);
            return (
              <section key={g.label} className="panel" style={{ padding: "18px 20px", marginBottom: 14 }}>
                <h2 style={{ fontSize: 15.5, fontWeight: 600, marginBottom: 2 }}>{g.label}</h2>
                <div style={{ fontSize: 12.5, color: "var(--line)", marginBottom: 12 }}>
                  {fr(g.total)} entreprise{g.total > 1 ? "s" : ""} au total
                  {g.wide ? " · zone élargie (VIP)" : ""}
                </div>
                {shown.length > 0 ? (
                  <BusinessRows items={shown} newSet={newSet} />
                ) : (
                  <div style={{ fontSize: 13, color: "var(--muted)" }}>Aucune entreprise ne correspond à ce filtre.</div>
                )}
                {others > 0 && !needle && (
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 10 }}>
                    … et {fr(others)} autre{others > 1 ? "s" : ""} dans l&apos;annuaire officiel.
                  </div>
                )}
              </section>
            );
          })}

          <p style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 10, lineHeight: 1.6 }}>
            Source : {market.source}. Seules les entreprises dont les informations sont publiques sont affichées, sans
            aucun nom de personne. Chaque nom ouvre la fiche officielle de l&apos;entreprise.
          </p>
        </>
      )}

      {/* Ce que la veille apporte, pour les forfaits qui ne l'ont pas */}
      {rights.level < 4 && (
        <section className="panel" style={{ padding: "18px 20px", marginTop: 18 }}>
          <h2 style={{ fontSize: 15.5, fontWeight: 600, marginBottom: 8 }}>
            {rights.level === 0 ? "Sache quand un concurrent s'installe près de chez toi" : "Sois prévenu encore plus vite"}
          </h2>
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6, marginBottom: 12, fontSize: 13, color: "var(--text-soft)", lineHeight: 1.5 }}>
            {rights.level < 1 && (
              <li>
                <strong>Pro, 49 €/mois</strong> : veille automatique chaque mois, les nouveaux concurrents signalés sur
                ton tableau de bord.
              </li>
            )}
            {rights.level < 2 && (
              <li>
                <strong>Élite, 97 €/mois</strong> : veille toutes les 2 semaines, avec une alerte bien visible en haut de
                ton tableau de bord.
              </li>
            )}
            {rights.level < 3 && (
              <li>
                <strong>Sur mesure, dès 150 €/mois</strong> : veille chaque semaine et alertes par e-mail (concurrents,
                règles, aides), même quand tu ne te connectes pas.
              </li>
            )}
            <li>
              <strong>VIP, dès 250 €/mois</strong> : tout ton département, et Spark qui connaît chaque
              concurrent par son nom.
            </li>
          </ul>
          <Link href={rights.level < 2 ? "/pricing" : "/sur-mesure"} className="btn-secondary" style={{ fontSize: 13 }}>
            {rights.level < 2 ? "Voir les forfaits →" : "Voir l'abonnement sur mesure →"}
          </Link>
        </section>
      )}
    </div>
  );
}

function FiguresPanel({ market }: { market: MarketScan }) {
  const f = market.figures!;
  const r = readFigures(f);
  const verdictText =
    r.verdict === "less"
      ? "Moins de concurrence que la moyenne du département : plutôt un bon signe."
      : r.verdict === "more"
        ? "Plus de concurrence que la moyenne du département. C'est fréquent en ville, qui attire aussi les clients des alentours ; il faudra quand même bien te démarquer."
        : r.verdict === "same"
          ? "Dans la moyenne du département."
          : null;
  const cards: { value: string; label: string }[] = [];
  if (f.population) cards.push({ value: fr(f.population), label: `habitants à ${market.city}` });
  if (r.cityPerBusiness) cards.push({ value: `1 pour ${fr(r.cityPerBusiness)}`, label: `habitants à ${market.city} (${f.activityLabel.toLowerCase()})` });
  if (r.deptPerBusiness) cards.push({ value: `1 pour ${fr(r.deptPerBusiness)}`, label: `habitants en moyenne dans le département (${market.department})` });
  if (f.population && f.areaKm2) cards.push({ value: fr(Math.round(f.population / f.areaKm2)), label: "habitants au km² (densité)" });
  if (cards.length === 0) return null;
  return (
    <section className="panel" style={{ padding: "18px 20px", marginBottom: 18 }}>
      <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 12 }}>Ton marché en chiffres</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: verdictText ? 12 : 4 }}>
        {cards.map((c) => (
          <div key={c.label}>
            <div style={{ fontSize: 20, fontWeight: 700, color: "var(--line)" }}>{c.value}</div>
            <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.45 }}>{c.label}</div>
          </div>
        ))}
      </div>
      {verdictText && <div style={{ fontSize: 13.5, color: "var(--text-soft)", marginBottom: 8 }}>{verdictText}</div>}
      <div style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.55 }}>
        Indicateur simple : il compte les entreprises enregistrées sous ton activité, pas leur taille ni leur clientèle.
        Source : {f.source}.
      </div>
    </section>
  );
}

function BusinessRows({ items, newSet }: { items: MarketBusiness[]; newSet: Set<string> }) {
  return (
    <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
      {items.map((b) => (
        <li
          key={b.siret}
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "4px 14px",
            alignItems: "baseline",
            padding: "10px 12px",
            borderRadius: 10,
            background: "rgba(var(--tint-rgb), 0.04)",
          }}
        >
          <a
            href={officialUrl(b.siret)}
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: 14, fontWeight: 600, color: "inherit", flex: "1 1 220px" }}
          >
            {b.name}
          </a>
          <span style={{ fontSize: 12.5, color: "var(--muted)", flex: "2 1 260px" }}>{b.address}</span>
          <span style={{ fontSize: 12, color: "var(--muted)", flex: "0 0 auto" }}>Ouvert en {yearOf(b.created)}</span>
          {newSet.has(b.siret) ? (
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--bg)", background: "var(--line)", borderRadius: 999, padding: "2px 8px" }}>
              Nouveau
            </span>
          ) : isRecent(b.created) ? (
            <span style={{ fontSize: 11, color: "var(--line)", border: "1px solid var(--line)", borderRadius: 999, padding: "1px 8px" }}>
              Moins d&apos;un an
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
