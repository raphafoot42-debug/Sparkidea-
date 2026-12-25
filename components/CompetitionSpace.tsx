"use client";

import { TrialUpsell } from "./TrialUpsell";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type {
  CompetitorProfile,
  Differentiator,
  MarketScan,
  PlaceInfo,
  UniqueIdea,
} from "@/lib/market-types";
import { EVENT_LABELS, readFigures } from "@/lib/market-types";
import type { MarketRights } from "@/lib/market-watch";
import {
  THREAT_LABEL,
  THREAT_LABEL_EN,
  initialsOf,
  kmLabel,
  rankCompetitors,
  referencePoint,
  streetOf,
  walkLabel,
  type RankedBusiness,
  type Threat,
} from "@/lib/market-threat";
import { CompetitorMap, type MapPoint } from "@/components/CompetitorMap";
import { useSiteLang } from "./LangProvider";

// ---------------------------------------------------------------------------
// Espace « Concurrence » : qui est installé autour du projet, à quelle
// distance, ce qui le rend dangereux, et des idées pour se démarquer.
// Tout vient de sources vérifiables : annuaire officiel (liste, GPS, dates),
// BODACC (annonces), INSEE (chiffres), Google (photos, note, horaires, si la
// clé est configurée) et les pages publiques lues par Spark (dès Pro).
// ---------------------------------------------------------------------------

const THREAT_COLOR: Record<Threat, string> = { 3: "var(--danger)", 2: "var(--warning)", 1: "var(--success)" };
const SHORT_EVENT: Record<string, string> = {
  collective: "En difficulté",
  conciliation: "En difficulté",
  vente: "Fonds vendu ou racheté",
  radiation: "Radiée",
};
const SHORT_EVENT_EN: Record<string, string> = {
  collective: "In difficulty",
  conciliation: "In difficulty",
  vente: "Business sold",
  radiation: "Deregistered",
};
type Chip = "menace" | "proches" | "nouvelles" | "annonce";
const PLAN_NAMES = ["Starter", "Pro", "Élite", "Veille", "VIP"];

function fr(n: number, en?: boolean): string {
  return n.toLocaleString(en ? "en-GB" : "fr-FR");
}
function dateFr(iso: string, en?: boolean): string {
  return new Date(iso).toLocaleDateString(en ? "en-GB" : "fr-FR", { timeZone: "Europe/Paris" });
}
function officialUrl(siret: string): string {
  return `https://annuaire-entreprises.data.gouv.fr/etablissement/${siret}`;
}
function mapsSearch(b: { name: string; address: string }): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name}, ${b.address}`)}`;
}
function mapsRoute(b: { name: string; address: string }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${b.name}, ${b.address}`)}`;
}
function webSearch(b: { name: string; address: string }): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${b.name} ${b.address}`)}`;
}
function sparkLink(ideaId: string, q: string): string {
  return `/dashboard/ai?idea=${encodeURIComponent(ideaId)}&q=${encodeURIComponent(q.slice(0, 400))}`;
}
function photoUrl(name: string): string {
  return `/api/market/photo?n=${encodeURIComponent(name)}`;
}

async function post<T>(url: string, body: unknown, en?: boolean): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: en ? "Can't connect. Try again in a moment." : "Connexion impossible. Réessaie dans un instant." } as T & { error?: string } };
  }
}

// --- petites pièces d'affichage ------------------------------------------

const I = {
  close: "M18 6 6 18M6 6l12 12",
  pin: "M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z",
  doc: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5 M9 13h6 M9 17h6",
  route: "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M8 17h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
  mark: "M6 4h12v17l-6-4-6 4z",
  swap: "M20 11a8 8 0 0 0-14.3-4.9L4 8 M4 4v4h4 M4 13a8 8 0 0 0 14.3 4.9L20 16 M20 20v-4h-4",
  undo: "M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3",
  lock: "M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v10H5z",
  expand: "M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M21 21l-4.3-4.3",
  back: "M15 18l-6-6 6-6",
  check: "M5 12l5 5L20 7",
};

function Icon({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.split(" M").map((p, i) => (
        <path key={i} d={i === 0 ? p : "M" + p} />
      ))}
    </svg>
  );
}

function Stars({ rating, count }: { rating: number; count: number | null }) {
  const en = useSiteLang() === "en";
  const pct = Math.max(0, Math.min(100, (rating / 5) * 100));
  return (
    <span className="cs-stars" title={en ? `${rating.toLocaleString("en-GB")} out of 5` : `${rating.toLocaleString("fr-FR")} sur 5`}>
      <b>{rating.toLocaleString(en ? "en-GB" : "fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>
      <span className="cs-st">
        <span className="cs-st-bg">★★★★★</span>
        <span className="cs-st-fg" style={{ width: `${pct}%` }}>
          ★★★★★
        </span>
      </span>
      {count !== null && <span className="cs-cnt">({fr(count, en)})</span>}
    </span>
  );
}

function ThreatDot({ t }: { t: Threat }) {
  const en = useSiteLang() === "en";
  return (
    <span className="cs-threat">
      <i style={{ background: THREAT_COLOR[t] }} />
      {en ? THREAT_LABEL_EN[t] : THREAT_LABEL[t]}
    </span>
  );
}

function Locked({ text, plan }: { text: string; plan: string }) {
  return (
    <Link href="/pricing" className="cs-locked">
      <Icon d={I.lock} size={14} />
      <span>{text}</span>
      <em>{plan}</em>
    </Link>
  );
}

// --- la page --------------------------------------------------------------

export function CompetitionSpace({
  ideaId,
  projectTitle,
  initialMarket,
  rights,
  initialNextRefreshAt,
  photosEnabled,
  initialDifferentiators,
  isTrial,
  trialNear = null,
}: {
  ideaId: string;
  projectTitle: string;
  initialMarket: MarketScan | null;
  rights: MarketRights;
  initialNextRefreshAt: string | null;
  photosEnabled: boolean;
  initialDifferentiators: Differentiator[];
  isTrial: boolean;
  // Essai : nombre réel de concurrents à moins de 1 km (seuls 3 sont envoyés).
  trialNear?: number | null;
}) {
  const en = useSiteLang() === "en";
  const [market, setMarket] = useState<MarketScan | null>(initialMarket);
  const [nextAt, setNextAt] = useState<string | null>(initialNextRefreshAt);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [chip, setChip] = useState<Chip>("menace");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(20);
  const [openSiret, setOpenSiret] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [places, setPlaces] = useState<Record<string, PlaceInfo>>(initialMarket?.places ?? {});
  const level = rights.level;

  const ranked = useMemo(() => rankCompetitors(market), [market]);
  const ref = useMemo(() => referencePoint(market), [market]);
  const refLabel = market?.home ? (en ? "Your location" : "Ton local") : market ? (en ? `Center of ${market.city}` : `Centre de ${market.city}`) : "";

  // --- recherche / veille -------------------------------------------------
  const refresh = useCallback(
    async (auto: boolean) => {
      setLoading(true);
      if (!auto) setMessage(null);
      const { ok, data } = await post<{ market?: MarketScan; nextRefreshAt?: string }>("/api/market/refresh", { ideaId }, en);
      setLoading(false);
      if (!ok || !data.market) {
        if (!auto) setMessage(data.error ?? (en ? "The search failed, try again in a moment." : "La recherche a échoué, réessaie dans un instant."));
        if (data.nextRefreshAt) setNextAt(data.nextRefreshAt);
        return;
      }
      setMarket(data.market);
      if (data.market.places) setPlaces((p) => ({ ...data.market!.places, ...p }));
      if (rights.refreshEveryDays !== null) setNextAt(new Date(Date.now() + rights.refreshEveryDays * 86400000).toISOString());
      const n = data.market.newSirets?.length ?? 0;
      if (data.market.previousFetchedAt) {
        setMessage(
          en
            ? n > 0
              ? `${n} new business${n > 1 ? "es" : ""} since ${dateFr(data.market.previousFetchedAt, true)}.`
              : `List up to date: no new opening since ${dateFr(data.market.previousFetchedAt, true)}.`
            : n > 0
              ? `${n} nouvelle${n > 1 ? "s" : ""} entreprise${n > 1 ? "s" : ""} depuis le ${dateFr(data.market.previousFetchedAt)}.`
              : `Liste à jour : aucune nouvelle ouverture depuis le ${dateFr(data.market.previousFetchedAt)}.`
        );
      }
    },
    [ideaId, rights.refreshEveryDays, en]
  );

  // Première recherche, ou mise à jour quand c'est le moment : toute seule.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current) return;
    autoStarted.current = true;
    if (market === null || (rights.refreshEveryDays !== null && !initialNextRefreshAt)) void refresh(true);
  }, [market, rights.refreshEveryDays, initialNextRefreshAt, refresh]);

  // --- tableau ------------------------------------------------------------
  const needle = search.trim().toLowerCase();
  const list = useMemo(() => {
    let l = ranked;
    if (chip === "proches") l = [...l].sort((a, b) => (a.dist ?? 99) - (b.dist ?? 99));
    if (chip === "nouvelles") l = l.filter((b) => b.isNew || b.recent);
    if (chip === "annonce") l = l.filter((b) => b.event);
    if (needle) l = l.filter((b) => b.name.toLowerCase().includes(needle) || b.address.toLowerCase().includes(needle));
    return l;
  }, [ranked, chip, needle]);
  const counts = useMemo(
    () => ({
      nouvelles: ranked.filter((b) => b.isNew || b.recent).length,
      annonce: ranked.filter((b) => b.event).length,
      near: ranked.filter((b) => b.dist !== null && b.dist < 1).length,
    }),
    [ranked]
  );

  const open = openSiret ? ranked.find((b) => b.siret === openSiret) ?? null : null;

  // Échap ferme ce qui est ouvert.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openSiret) setOpenSiret(null);
      else if (mapOpen) setMapOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSiret, mapOpen]);

  const loadPlace = useCallback(
    async (siret: string) => {
      if (!photosEnabled && !places[siret]) return;
      if (places[siret]) return;
      const { ok, data } = await post<{ place?: PlaceInfo | null }>("/api/market/place", { ideaId, siret });
      if (ok && data.place) setPlaces((p) => ({ ...p, [siret]: data.place as PlaceInfo }));
    },
    [ideaId, photosEnabled, places]
  );

  // --- chiffres -------------------------------------------------------------
  const fig = market?.figures ?? null;
  const reading = readFigures(fig);
  const cityTotal = market?.groups.find((g) => !g.wide)?.total ?? ranked.length;
  const lockedEvents = market?.lockedEventCount ?? 0;
  const eventCount = level >= 1 ? market?.events?.length ?? 0 : lockedEvents;

  const watchLine = isTrial
    ? en
      ? "Free trial: the starting list, with no automatic update."
      : "Essai gratuit : la liste de départ, sans mise à jour automatique."
    : rights.label
      ? `${rights.label}${nextAt ? (en ? ` · next on ${dateFr(nextAt, true)}` : ` · prochaine le ${dateFr(nextAt)}`) : ""}`
      : null;

  const mapPoints: MapPoint[] = useMemo(
    () =>
      ranked
        .filter((b) => typeof b.lat === "number" && typeof b.lng === "number" && (b.dist === null || b.dist < 6))
        .slice(0, 120)
        .map((b) => ({ siret: b.siret, name: b.name, lat: b.lat as number, lng: b.lng as number })),
    [ranked]
  );

  if (!market) {
    return (
      <div className="cs">
        <div className="cs-head">
          <div className="cs-kicker">{en ? "Real competition" : "Concurrence réelle"} · {projectTitle}</div>
          <h1>{en ? "Competitors around you" : "Concurrents autour de toi"}</h1>
          <p className="cs-sub">
            {loading
              ? en
                ? "Searching the official business register… (a few seconds)"
                : "Recherche dans l'annuaire officiel des entreprises… (quelques secondes)"
              : message ?? (en ? "No search yet." : "Aucune recherche pour l'instant.")}
          </p>
          {!loading && (
            <button className="btn-primary" onClick={() => void refresh(false)}>
              {en ? "Start the search" : "Lancer la recherche"}
            </button>
          )}
        </div>
        <style>{CSS}</style>
      </div>
    );
  }

  return (
    <div className="cs">
      {/* En-tête */}
      <div className="cs-head">
        <div className="cs-kicker">{en ? "Real competition" : "Concurrence réelle"} · {projectTitle}</div>
        <h1>{en ? "Competitors around you" : "Concurrents autour de toi"}</h1>
        <p className="cs-sub">
          {en
            ? `Businesses in your field registered in ${market.city}, ranked from most to least threatening for your project.`
            : `Les entreprises de ton activité déclarées à ${market.city}, classées de la plus menaçante à la moins menaçante pour ton projet.`}
        </p>
        {(watchLine || loading) && (
          <div className="cs-watch">
            <i className={loading ? "spin" : ""} />
            {loading ? (en ? "Updating the list…" : "Mise à jour de la liste…") : watchLine}
          </div>
        )}
        {message && <div className="cs-msg">{message}</div>}
      </div>

      {/* Chiffres */}
      <div className="cs-figs">
        <div className="cs-fig">
          <span>{en ? "Competitors" : "Concurrents"}</span>
          <b>{fr(cityTotal, en)}</b>
          <small>{en ? `registered in ${market.city}` : `déclarés à ${market.city}`}</small>
        </div>
        <div className="cs-fig">
          <span>{en ? "Density" : "Densité"}</span>
          <b>{reading.cityPerBusiness ? (en ? `1 / ${fr(reading.cityPerBusiness, true)} people` : `1 / ${fr(reading.cityPerBusiness)} hab.`) : "—"}</b>
          <small>{reading.deptPerBusiness ? (en ? `vs 1 / ${fr(reading.deptPerBusiness, true)} in the département` : `contre 1 / ${fr(reading.deptPerBusiness)} dans le département`) : en ? "INSEE figures unavailable" : "chiffres INSEE indisponibles"}</small>
        </div>
        <div className="cs-fig">
          <span>{en ? "Within 1 km" : "À moins de 1 km"}</span>
          <b>{ref ? fr(isTrial && trialNear !== null ? trialNear : counts.near, en) : "—"}</b>
          <small>{market.home ? (en ? "of your location" : "de ton local") : en ? `of the center of ${market.city}` : `du centre de ${market.city}`}</small>
        </div>
        <div className="cs-fig">
          <span>{en ? "Official notices" : "Annonces officielles"}</span>
          <b>{fr(eventCount, en)}</b>
          <small>{level >= 1 ? (en ? "sales, difficulties, closures (12 months)" : "ventes, difficultés, fermetures (12 mois)") : en ? "visible from the Pro plan" : "visibles dès le forfait Pro"}</small>
        </div>
      </div>
      {reading.verdict && (
        <div className="cs-verdict">
          <b>
            {en
              ? reading.verdict === "less"
                ? "Less competition than the département average."
                : reading.verdict === "more"
                  ? "More competition than the département average."
                  : "Competition in line with the département average."
              : reading.verdict === "less"
                ? "Moins de concurrence que la moyenne du département."
                : reading.verdict === "more"
                  ? "Plus de concurrence que la moyenne du département."
                  : "Concurrence dans la moyenne du département."}
          </b>{" "}
          {ref && counts.near > 0
            ? en
              ? `${counts.near} within 1 km ${market.home ? "of your location" : "of the center"}: that's where it's decided.`
              : `${counts.near} à moins de 1 km ${market.home ? "de ton local" : "du centre"} : c'est là que tout se joue.`
            : ""}
        </div>
      )}

      {/* Tableau + carte */}
      <div className="cs-grid">
        <section className="cs-card">
          <div className="cs-card-h">
            <h2>{en ? "Businesses around you" : "Les entreprises autour de toi"}</h2>
            <p>{en ? "Click a row to open its card." : "Clique sur une ligne pour ouvrir sa fiche."}</p>
          </div>
          <div className="cs-tools">
            <div className="cs-chips">
              {(
                en
                  ? ([
                      ["menace", "Most threatening", null],
                      ["proches", "Closest", null],
                      ["nouvelles", "New", counts.nouvelles],
                      ["annonce", "With a notice", counts.annonce],
                    ] as [Chip, string, number | null][])
                  : ([
                      ["menace", "Plus menaçantes", null],
                      ["proches", "Plus proches", null],
                      ["nouvelles", "Nouvelles", counts.nouvelles],
                      ["annonce", "Avec une annonce", counts.annonce],
                    ] as [Chip, string, number | null][])
              ).filter(([k]) => k !== "annonce" || level >= 1).map(([k, label, n]) => (
                <button key={k} className={`cs-chip${chip === k ? " on" : ""}`} onClick={() => { setChip(k); setShown(20); }}>
                  {label}
                  {n !== null && n > 0 && <em>{n}</em>}
                </button>
              ))}
            </div>
            <label className="cs-search">
              <Icon d={I.search} size={14} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={en ? "Name, street…" : "Nom, rue…"} />
            </label>
          </div>
          <div className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>{en ? "Business" : "Entreprise"}</th>
                  <th>{en ? "Threat" : "Menace"}</th>
                  {photosEnabled && <th>{en ? "Reviews" : "Avis"}</th>}
                  <th className="r">{en ? "Distance" : "Distance"}</th>
                </tr>
              </thead>
              <tbody>
                {list.slice(0, shown).map((b) => {
                  const pl = places[b.siret];
                  const tag = b.isNew
                    ? en ? "New" : "Nouvelle"
                    : b.event
                      ? (en ? SHORT_EVENT_EN : SHORT_EVENT)[b.event.kind]
                      : b.recent && b.created
                        ? en ? `Opened in ${b.created.slice(0, 4)}` : `Ouverte en ${b.created.slice(0, 4)}`
                        : null;
                  return (
                    <tr key={b.siret} onClick={() => { setOpenSiret(b.siret); void loadPlace(b.siret); }} className={openSiret === b.siret ? "sel" : ""}>
                      <td>
                        <div className="cs-ent">
                          <span className="cs-av">{initialsOf(b.name)}</span>
                          <span>
                            <b>{b.name}</b>
                            <small>
                              {streetOf(b.address)}
                              {tag && <em className={b.isNew ? "new" : b.event ? "ev" : ""}> · {tag}</em>}
                            </small>
                          </span>
                        </div>
                      </td>
                      <td><ThreatDot t={b.threat} /></td>
                      {photosEnabled && <td>{pl?.rating ? <Stars rating={pl.rating} count={pl.count} /> : <span className="cs-mut">—</span>}</td>}
                      <td className="r">{kmLabel(b.dist, en)}</td>
                    </tr>
                  );
                })}
                {isTrial &&
                  !needle &&
                  Array.from({ length: Math.max(0, Math.min(5, cityTotal - ranked.length)) }).map((_, i) => (
                    <tr key={`lk${i}`} className="cs-lockrow" aria-hidden onClick={() => (window.location.href = "/pricing")}>
                      <td>
                        <div className="cs-ent">
                          <span className="cs-av">··</span>
                          <span>
                            <b>{en ? "Business already found" : "Entreprise déjà trouvée"}</b>
                            <small>{en ? "Address in your city" : "Adresse dans ta ville"}</small>
                          </span>
                        </div>
                      </td>
                      <td>{en ? "Medium" : "Moyenne"}</td>
                      {photosEnabled && <td>—</td>}
                      <td className="r">0.0 km</td>
                    </tr>
                  ))}
                {list.length === 0 && (
                  <tr className="empty">
                    <td colSpan={photosEnabled ? 4 : 3}>{en ? "No business matches." : "Aucune entreprise ne correspond."}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {isTrial ? (
            <div className="cs-foot">
              <span>
                {en
                  ? `${fr(ranked.length, true)} shown out of ${fr(cityTotal, true)} · the other ${fr(Math.max(0, cityTotal - ranked.length), true)} are already found`
                  : `${fr(ranked.length)} affichées sur ${fr(cityTotal)} · les ${fr(Math.max(0, cityTotal - ranked.length))} autres sont déjà trouvées`}
              </span>
              <a href="/pricing" className="btn-secondary cs-sm" style={{ textDecoration: "none" }}>
                {en ? `See all ${fr(cityTotal, true)} · Starter` : `Voir les ${fr(cityTotal)} · Starter`}
              </a>
            </div>
          ) : (
          <div className="cs-foot">
            <span>
              {en
                ? `${fr(Math.min(shown, list.length), true)} shown out of ${fr(list.length, true)}`
                : `${Math.min(shown, list.length)} affichées sur ${fr(list.length)}`}
              {cityTotal > ranked.length && chip === "menace" && !needle
                ? en
                  ? ` (sample of the register: ${fr(cityTotal, true)} total)`
                  : ` (échantillon de l'annuaire : ${fr(cityTotal)} au total)`
                : ""}
            </span>
            {shown < list.length && (
              <button className="btn-secondary cs-sm" onClick={() => setShown((s) => s + 20)}>
                {en ? "Show 20 more" : "Afficher 20 de plus"}
              </button>
            )}
          </div>
          )}
        </section>

        <section className="cs-card cs-mapcard">
          <div className="cs-card-h">
            <h2>{en ? "On the map" : "Sur la carte"}</h2>
            <p>{market.home ? (en ? "Your location and the businesses around it." : "Ton local et les entreprises autour.") : en ? `Center of ${market.city} and the businesses around it.` : `Centre de ${market.city} et les entreprises autour.`}</p>
          </div>
          {mapPoints.length > 0 ? (
            <div
              className="cs-mini"
              onClick={() => (isTrial ? (window.location.href = "/pricing") : setMapOpen(true))}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && (isTrial ? (window.location.href = "/pricing") : setMapOpen(true))}
            >
              {!mapOpen && <CompetitorMap points={mapPoints} reference={ref} referenceLabel={refLabel} interactive={false} height={300} />}
              <span className="cs-mini-btn">
                <Icon d={I.expand} size={14} /> {isTrial ? (en ? "Open the city map · Starter" : "Ouvrir la carte de la ville · Starter") : en ? "Open the map" : "Ouvrir la carte"}
              </span>
            </div>
          ) : (
            <div className="cs-nomap">{en ? "GPS positions not yet available for this search." : "Positions GPS pas encore disponibles pour cette recherche."}</div>
          )}
          <div className="cs-legend">
            <span><i className="me" />{market.home ? (en ? "Your location" : "Ton local") : en ? "City center" : "Centre-ville"}</span>
            <span><i className="pin" />{en ? "Competitor" : "Concurrent"}</span>
          </div>
        </section>
      </div>

      {!isTrial && <UniqueIdeas ideaId={ideaId} market={market} initialDifferentiators={initialDifferentiators} />}

      {isTrial ? <TrialUpsell page="concurrence" /> : <PlansStrip level={level} />}

      <p className="cs-src">
        {en ? (
          <>
            Data from the official business register, INSEE and BODACC
            {photosEnabled ? ", photos, ratings and hours from Google" : ""}. Each competitor&apos;s offer is drawn from its public pages.
          </>
        ) : (
          <>
            Données issues de l&apos;annuaire officiel des entreprises, de l&apos;INSEE et du BODACC
            {photosEnabled ? ", photos, notes et horaires de Google" : ""}. L&apos;offre de chaque concurrent est tirée de ses pages publiques.
          </>
        )}
      </p>

      {open && (
        <CompetitorDrawer
          key={open.siret}
          b={open}
          ideaId={ideaId}
          level={level}
          place={places[open.siret] ?? null}
          photosEnabled={photosEnabled}
          home={!!market.home}
          events={(market.events ?? []).filter((e) => e.siret === open.siret)}
          onClose={() => setOpenSiret(null)}
        />
      )}

      {mapOpen && (
        <BigMap
          ideaId={ideaId}
          market={market}
          ranked={ranked}
          points={mapPoints}
          reference={ref}
          referenceLabel={refLabel}
          places={places}
          loadPlace={loadPlace}
          onClose={() => setMapOpen(false)}
          onOpenCard={(s) => {
            setMapOpen(false);
            setOpenSiret(s);
          }}
          onHome={(home) => setMarket((m) => (m ? { ...m, home: home ?? undefined } : m))}
        />
      )}

      <style>{CSS}</style>
    </div>
  );
}

// --- fiche d'un concurrent (panneau à droite) ------------------------------

function CompetitorDrawer({
  b,
  ideaId,
  level,
  place,
  photosEnabled,
  home,
  events,
  onClose,
}: {
  b: RankedBusiness;
  ideaId: string;
  level: number;
  place: PlaceInfo | null;
  photosEnabled: boolean;
  home: boolean;
  events: { kind: string; date: string; url: string }[];
  onClose: () => void;
}) {
  const en = useSiteLang() === "en";
  const [profile, setProfile] = useState<Partial<CompetitorProfile> | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  const [state, setState] = useState<"idle" | "checking" | "running" | "error">(level >= 1 ? "checking" : "idle");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (level < 1) return;
    let alive = true;
    post<{ profile?: Partial<CompetitorProfile> | null; incomplete?: boolean }>("/api/market/profile", { ideaId, siret: b.siret }).then(({ data }) => {
      if (!alive) return;
      setProfile(data.profile ?? null);
      setIncomplete(!!data.incomplete);
      setState("idle");
    });
    return () => {
      alive = false;
    };
  }, [b.siret, ideaId, level]);

  async function run() {
    setState("running");
    setErr(null);
    const { ok, data } = await post<{ profile?: Partial<CompetitorProfile> | null }>("/api/market/profile", { ideaId, siret: b.siret, run: true }, en);
    if (!ok || !data.profile) {
      setErr(data.error ?? (en ? "Spark couldn't read its pages right now." : "Spark n'a pas pu lire ses pages pour l'instant."));
      setState("error");
      return;
    }
    setProfile(data.profile);
    setIncomplete(false);
    setState("idle");
  }

  const site = place?.website ?? profile?.website ?? null;
  const walk = walkLabel(b.dist, en);
  const from = en ? (home ? "your location" : "the center") : home ? "de ton local" : "du centre";

  return (
    <div className="cs-dr-bg" onClick={onClose}>
      <aside className="cs-dr" onClick={(e) => e.stopPropagation()} aria-label={en ? `${b.name} profile` : `Fiche de ${b.name}`}>
        <div className="cs-dr-top">
          <span className="cs-av lg">{initialsOf(b.name)}</span>
          <div className="cs-dr-t">
            <h3>{b.name}</h3>
            <div className="cs-dr-meta">
              {place?.rating ? <Stars rating={place.rating} count={place.count} /> : null}
              <ThreatDot t={b.threat} />
              {b.dist !== null && <span className="cs-mut">{kmLabel(b.dist, en)} {from}</span>}
            </div>
          </div>
          <button className="cs-x" onClick={onClose} aria-label={en ? "Close" : "Fermer"}>
            <Icon d={I.close} />
          </button>
        </div>

        {place && place.photos.length > 0 && (
          <div className="cs-pics">
            {place.photos.slice(0, 3).map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p} src={photoUrl(p)} alt={en ? `Photo of ${b.name}` : `Photo de ${b.name}`} loading="lazy" />
            ))}
          </div>
        )}

        <div className="cs-quick">
          <a href={place?.mapsUrl ?? mapsSearch(b)} target="_blank" rel="noopener noreferrer">
            <Icon d={I.pin} /> Google Maps
          </a>
          <a href={site ?? webSearch(b)} target="_blank" rel="noopener noreferrer">
            <Icon d={I.globe} /> {site ? (en ? "Their site" : "Son site") : en ? "Search their site" : "Chercher son site"}
          </a>
          <a href={officialUrl(b.siret)} target="_blank" rel="noopener noreferrer">
            <Icon d={I.doc} /> {en ? "Official register" : "Registre officiel"}
          </a>
        </div>

        <div className="cs-dr-body">
          <section>
            <h4>{en ? "At a glance" : "En bref"}</h4>
            <ul className="cs-facts">
              <li><Icon d={I.pin} size={14} /> {streetOf(b.address)} · {b.address.replace(/^.*?(\d{5})\s/, "$1 ")}</li>
              {b.dist !== null && (
                <li><Icon d={I.route} size={14} /> {en ? `${kmLabel(b.dist, true)} ${from}${walk ? ` · ${walk}` : ""}` : `À ${kmLabel(b.dist)} ${from}${walk ? ` · ${walk}` : ""}`}</li>
              )}
              {place && place.openNow !== null && (
                <li><Icon d={I.clock} size={14} /> {place.openNow ? (en ? "Open now" : "Ouvert en ce moment") : en ? "Closed now" : "Fermé en ce moment"}</li>
              )}
              {b.created && <li><Icon d={I.check} size={14} /> {en ? `Opened in ${b.created.slice(0, 4)}` : `Ouverte en ${b.created.slice(0, 4)}`}{b.isNew ? (en ? " · new since the last watch" : " · nouvelle depuis la dernière veille") : ""}</li>}
            </ul>
            {place && place.hours.length > 0 && (
              <details className="cs-hours">
                <summary>{en ? "Hours" : "Horaires"}</summary>
                <ul>{place.hours.map((h) => <li key={h}>{h}</li>)}</ul>
              </details>
            )}
            {!photosEnabled && <p className="cs-hint">{en ? "Photos, reviews and hours: Google Maps button above." : "Photos, avis et horaires : bouton Google Maps ci-dessus."}</p>}
          </section>

          {level >= 1 ? (
            <section>
              <h4>{en ? "What Spark read about it" : "Ce que Spark a lu sur elle"}</h4>
              {state === "checking" && <p className="cs-mut">{en ? "Loading…" : "Chargement…"}</p>}
              {state !== "checking" && !profile && (
                <div className="cs-run">
                  <p>
                    {en
                      ? `Spark reads its public pages (site, reviews, social media) and sums up what it offers${level >= 2 ? ", its weaknesses" : ""}${level >= 4 ? " and how to beat it" : ""}.`
                      : `Spark lit ses pages publiques (site, avis, réseaux) et te résume ce qu'elle propose${level >= 2 ? ", ses points faibles" : ""}${level >= 4 ? " et comment la battre" : ""}.`}
                  </p>
                  <button className="btn-primary cs-sm" onClick={run} disabled={state === "running"}>
                    {state === "running" ? (en ? "Spark is reading its pages… (about 30 s)" : "Spark lit ses pages… (30 s environ)") : en ? "Read its profile" : "Lire sa fiche"}
                  </button>
                  {err && <p className="cs-err">{err}</p>}
                </div>
              )}
              {profile && profile.noInfo && <p className="cs-mut">{en ? "Spark found nothing reliable online about this business. Check in person or on Google Maps." : "Spark n'a rien trouvé de fiable en ligne sur cet établissement. Va voir sur place ou sur Google Maps."}</p>}
              {profile && !profile.noInfo && (
                <>
                  {profile.offer && (<><h5>{en ? "What it offers customers" : "Ce qu'elle propose aux clients"}</h5><p>{profile.offer}</p></>)}
                  {profile.distinct && (<><h5>{en ? "What sets it apart" : "Ce qui la distingue"}</h5><p>{profile.distinct}</p></>)}
                  {level >= 2 ? (
                    profile.weak && profile.weak.length > 0 && (
                      <>
                        <h5>{en ? "Its weaknesses" : "Ses points faibles"}</h5>
                        <ul className="cs-weak">{profile.weak.map((w) => <li key={w}>{w}</li>)}</ul>
                      </>
                    )
                  ) : (
                    <Locked text={en ? "Its weaknesses, found in reviews" : "Ses points faibles, relevés dans les avis"} plan={en ? "from Élite" : "dès Élite"} />
                  )}
                  {level >= 4 ? (
                    profile.beat && (
                      <div className="cs-beat">
                        <h5>{en ? "How to beat it" : "Comment la battre"}</h5>
                        <p>{profile.beat}</p>
                      </div>
                    )
                  ) : (
                    <Locked text={en ? "How to beat it: Spark's strategy for you" : "Comment la battre : la stratégie de Spark pour toi"} plan="VIP" />
                  )}
                  {incomplete && (
                    <button className="btn-secondary cs-sm" onClick={run} disabled={state === "running"}>
                      {state === "running" ? (en ? "Spark is completing the profile…" : "Spark complète la fiche…") : en ? "Complete with your plan" : "Compléter avec ton forfait"}
                    </button>
                  )}
                  {err && <p className="cs-err">{err}</p>}
                  {profile.sources && profile.sources.length > 0 && (
                    <p className="cs-srcs">
                      {en ? "Read on:" : "Lu sur :"}{" "}
                      {profile.sources.slice(0, 3).map((u, i) => (
                        <a key={u} href={u} target="_blank" rel="noopener noreferrer">
                          {(() => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "source"; } })()}
                          {i < Math.min(3, profile.sources!.length) - 1 ? ", " : ""}
                        </a>
                      ))}
                    </p>
                  )}
                </>
              )}
            </section>
          ) : (
            <section>
              <h4>{en ? "What Spark can read about it" : "Ce que Spark peut lire sur elle"}</h4>
              <Locked text={en ? "What it offers and what sets it apart" : "Ce qu'elle propose et ce qui la distingue"} plan={en ? "from Pro" : "dès Pro"} />
              <Locked text={en ? "Its weaknesses, found in reviews" : "Ses points faibles, relevés dans les avis"} plan={en ? "from Élite" : "dès Élite"} />
              <Locked text={en ? "How to beat it" : "Comment la battre"} plan="VIP" />
            </section>
          )}

          <section>
            <h4>{en ? "Official profile" : "Fiche officielle"}</h4>
            <dl className="cs-dl">
              <dt>SIRET</dt><dd>{b.siret}</dd>
              <dt>{en ? "Address" : "Adresse"}</dt><dd>{b.address}</dd>
              {b.naf && (<><dt>{en ? "Activity code" : "Code d'activité"}</dt><dd>{b.naf}</dd></>)}
              {b.created && (<><dt>{en ? "Created" : "Création"}</dt><dd>{dateFr(b.created, en)}</dd></>)}
            </dl>
          </section>

          {level >= 1 ? (
            events.length > 0 && (
              <section>
                <h4>{en ? "Official notices (12 months)" : "Annonces officielles (12 mois)"}</h4>
                <ul className="cs-evs">
                  {events.map((e) => (
                    <li key={e.url + e.date}>
                      <span>{dateFr(e.date, en)}</span>
                      <a href={e.url} target="_blank" rel="noopener noreferrer">{EVENT_LABELS[e.kind as keyof typeof EVENT_LABELS] ?? e.kind}</a>
                    </li>
                  ))}
                </ul>
              </section>
            )
          ) : (
            <Locked text={en ? "Official notices: sales, difficulties, closures" : "Annonces officielles : ventes, difficultés, fermetures"} plan={en ? "from Pro" : "dès Pro"} />
          )}
        </div>

        <Link className="cs-dr-spark" href={sparkLink(ideaId, en ? `How can I stand out from ${b.name} (${streetOf(b.address)}), ${kmLabel(b.dist, true)} from my project?` : `Comment me démarquer de ${b.name} (${streetOf(b.address)}), à ${kmLabel(b.dist)} de mon projet ?`)}>
          <Icon d={I.chat} size={15} /> {en ? `How can I stand out from ${b.name}` : `Comment me démarquer de ${b.name}`}
        </Link>
      </aside>
    </div>
  );
}

// --- grande carte (façon Google Maps) --------------------------------------

function BigMap({
  ideaId,
  market,
  ranked,
  points,
  reference,
  referenceLabel,
  places,
  loadPlace,
  onClose,
  onOpenCard,
  onHome,
}: {
  ideaId: string;
  market: MarketScan;
  ranked: RankedBusiness[];
  points: MapPoint[];
  reference: { lat: number; lng: number } | null;
  referenceLabel: string;
  places: Record<string, PlaceInfo>;
  loadPlace: (siret: string) => Promise<void>;
  onClose: () => void;
  onOpenCard: (siret: string) => void;
  onHome: (home: MarketScan["home"] | null) => void;
}) {
  const en = useSiteLang() === "en";
  const [sel, setSel] = useState<string | null>(null);
  const [n, setN] = useState(12);
  const [q, setQ] = useState("");
  const [addr, setAddr] = useState("");
  const [addrOpen, setAddrOpen] = useState(false);
  const [addrErr, setAddrErr] = useState<string | null>(null);
  const [addrBusy, setAddrBusy] = useState(false);

  const onMap = useMemo(() => new Set(points.map((p) => p.siret)), [points]);
  const near = useMemo(
    () =>
      [...ranked]
        .filter((b) => onMap.has(b.siret))
        .sort((a, b) => (a.dist ?? 99) - (b.dist ?? 99))
        .filter((b) => !q.trim() || b.name.toLowerCase().includes(q.trim().toLowerCase())),
    [ranked, onMap, q]
  );
  const b = sel ? ranked.find((x) => x.siret === sel) ?? null : null;
  const pl = b ? places[b.siret] ?? null : null;
  const focus = b && typeof b.lat === "number" && typeof b.lng === "number" ? { lat: b.lat, lng: b.lng } : null;

  function pick(siret: string) {
    setSel(siret);
    void loadPlace(siret);
  }

  async function saveHome(clear: boolean) {
    setAddrBusy(true);
    setAddrErr(null);
    const { ok, data } = await post<{ home?: MarketScan["home"] | null }>("/api/market/home", clear ? { ideaId, clear: true } : { ideaId, address: addr }, en);
    setAddrBusy(false);
    if (!ok) {
      setAddrErr(data.error ?? (en ? "Address not found." : "Adresse introuvable."));
      return;
    }
    onHome(data.home ?? null);
    setAddrOpen(false);
    setAddr("");
  }

  return (
    <div className="cs-gm" role="dialog" aria-label={en ? "Competitors map" : "Carte des concurrents"}>
      <aside className="cs-gm-l">
        <div className="cs-gm-top">
          <button className="cs-x" onClick={onClose} aria-label={en ? "Close the map" : "Fermer la carte"}>
            <Icon d={I.back} />
          </button>
          <b>{en ? "Competitors around you" : "Concurrents autour de toi"}</b>
          <span className="cs-mut">{en ? `${points.length} on the map` : `${points.length} sur la carte`}</span>
        </div>
        <label className="cs-search wide">
          <Icon d={I.search} size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={en ? "Search the map" : "Rechercher sur la carte"} />
        </label>
        <div className="cs-gm-home">
          <span className="dot" />
          {market.home ? (
            <span>
              {en ? "Your location:" : "Ton local :"} {market.home.label}{" "}
              <button className="cs-link" onClick={() => setAddrOpen((o) => !o)}>{en ? "Edit" : "Modifier"}</button>
            </span>
          ) : (
            <span>
              {en ? `Blue dot: center of ${market.city}.` : `Point bleu : centre de ${market.city}.`}{" "}
              <button className="cs-link" onClick={() => setAddrOpen((o) => !o)}>{en ? "Enter my location's address" : "Indiquer l'adresse de mon local"}</button>
            </span>
          )}
        </div>
        {addrOpen && (
          <form className="cs-addr" onSubmit={(e) => { e.preventDefault(); void saveHome(false); }}>
            <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="12 rue de Strasbourg, Nantes" autoFocus />
            <button className="btn-primary cs-sm" disabled={addrBusy || addr.trim().length < 5}>OK</button>
            {market.home && (
              <button type="button" className="cs-link" onClick={() => void saveHome(true)} disabled={addrBusy}>{en ? "Back to center" : "Revenir au centre"}</button>
            )}
            {addrErr && <p className="cs-err">{addrErr}</p>}
          </form>
        )}
        <div className="cs-gm-list">
          {near.slice(0, n).map((x) => {
            const p = places[x.siret];
            return (
              <button key={x.siret} className={`cs-gm-i${sel === x.siret ? " sel" : ""}`} onClick={() => pick(x.siret)}>
                <span>
                  <b>{x.name}</b>
                  {p?.rating ? <Stars rating={p.rating} count={p.count} /> : null}
                  <small>{streetOf(x.address)} · {kmLabel(x.dist, en)}</small>
                  {p && p.openNow !== null && <small className={p.openNow ? "open" : "shut"}>{p.openNow ? (en ? "Open" : "Ouvert") : en ? "Closed" : "Fermé"}</small>}
                </span>
                {p && p.photos[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoUrl(p.photos[0])} alt="" loading="lazy" />
                ) : (
                  <span className="cs-av">{initialsOf(x.name)}</span>
                )}
              </button>
            );
          })}
          {n < near.length && (
            <button className="cs-more" onClick={() => setN((v) => v + 12)}>
              {en ? `Load more (${near.length - n} more)` : `Charger plus (${near.length - n} autres)`}
            </button>
          )}
        </div>
      </aside>
      <div className="cs-gm-map">
        <CompetitorMap
          points={points}
          reference={reference}
          referenceLabel={referenceLabel}
          selected={sel}
          onSelect={pick}
          interactive
          height="100%"
          focus={focus}
        />
        {b && (
          <div className="cs-gm-card">
            <button className="cs-x sm" onClick={() => setSel(null)} aria-label={en ? "Close" : "Fermer"}>
              <Icon d={I.close} size={14} />
            </button>
            <div className="cs-gm-card-h">
              <b>{b.name}</b>
              {pl?.rating ? <Stars rating={pl.rating} count={pl.count} /> : null}
            </div>
            {pl && pl.photos.length > 0 && (
              <div className="cs-pics sm">
                {pl.photos.slice(0, 3).map((p) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={p} src={photoUrl(p)} alt="" loading="lazy" />
                ))}
              </div>
            )}
            <ul className="cs-facts">
              <li><Icon d={I.pin} size={14} /> {b.address}</li>
              {pl && pl.openNow !== null && <li><Icon d={I.clock} size={14} /> {pl.openNow ? (en ? "Open now" : "Ouvert en ce moment") : en ? "Closed now" : "Fermé en ce moment"}</li>}
              {b.dist !== null && <li><Icon d={I.route} size={14} /> {en ? `${kmLabel(b.dist, true)} ${market.home ? "of your location" : "of the center"}${walkLabel(b.dist, true) ? ` · ${walkLabel(b.dist, true)}` : ""}` : `À ${kmLabel(b.dist)} ${market.home ? "de ton local" : "du centre"}${walkLabel(b.dist) ? ` · ${walkLabel(b.dist)}` : ""}`}</li>}
            </ul>
            <div className="cs-gm-acts">
              <a href={mapsRoute(b)} target="_blank" rel="noopener noreferrer"><Icon d={I.route} size={14} />{en ? "Directions" : "Itinéraire"}</a>
              <a href={pl?.website ?? webSearch(b)} target="_blank" rel="noopener noreferrer"><Icon d={I.globe} size={14} />{en ? "Site" : "Site"}</a>
              <a href={pl?.mapsUrl ?? mapsSearch(b)} target="_blank" rel="noopener noreferrer"><Icon d={I.pin} size={14} />Google Maps</a>
              <button onClick={() => onOpenCard(b.siret)}><Icon d={I.doc} size={14} />{en ? "Profile" : "Fiche"}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// --- « Ce qui te rendra unique » ------------------------------------------

function UniqueIdeas({ ideaId, market, initialDifferentiators }: { ideaId: string; market: MarketScan; initialDifferentiators: Differentiator[] }) {
  const en = useSiteLang() === "en";
  const [ideas, setIdeas] = useState<UniqueIdea[]>(market.ideas ?? []);
  const [kept, setKept] = useState<string[]>(market.keptIdeas ?? []);
  const [diffs, setDiffs] = useState<Differentiator[]>(initialDifferentiators);
  const [slots, setSlots] = useState<string[]>([]);
  const [history, setHistory] = useState<Record<number, string[]>>({});
  const [toast, setToast] = useState<{ slot: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 4 idées affichées : celles gardées d'abord.
  const initSlots = useCallback((list: UniqueIdea[], keptIds: string[]) => {
    const order = [...list.filter((i) => keptIds.includes(i.id)), ...list.filter((i) => !keptIds.includes(i.id))];
    setSlots(order.slice(0, Math.max(4, keptIds.length)).map((i) => i.id));
  }, []);

  useEffect(() => {
    let alive = true;
    if (ideas.length > 0) {
      initSlots(ideas, kept);
      return;
    }
    setBusy(true);
    post<{ ideas?: UniqueIdea[]; keptIdeas?: string[]; differentiators?: Differentiator[] }>("/api/market/ideas", { ideaId, action: "load" }).then(({ ok, data }) => {
      if (!alive) return;
      setBusy(false);
      if (data.ideas) {
        setIdeas(data.ideas);
        setKept(data.keptIdeas ?? []);
        if (data.differentiators) setDiffs(data.differentiators);
        initSlots(data.ideas, data.keptIdeas ?? []);
      }
      if (!ok) setErr(data.error ?? (en ? "Spark couldn't prepare the ideas." : "Spark n'a pas pu préparer les idées."));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideaId]);

  const byId = useMemo(() => new Map(ideas.map((i) => [i.id, i])), [ideas]);
  const used = useMemo(() => new Set([...slots, ...Object.values(history).flat()]), [slots, history]);
  const pool = ideas.filter((i) => !used.has(i.id));
  const rows = slots
    .map((id, slot) => ({ idea: byId.get(id), slot }))
    .filter((r): r is { idea: UniqueIdea; slot: number } => !!r.idea)
    .sort((a, b) => Number(kept.includes(b.idea.id)) - Number(kept.includes(a.idea.id)));

  function showToast(slot: number) {
    setToast({ slot });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 8000);
  }

  async function swap(slot: number) {
    setErr(null);
    let next: UniqueIdea | undefined = pool[0];
    if (!next) {
      setBusy(true);
      const { ok, data } = await post<{ ideas?: UniqueIdea[]; keptIdeas?: string[] }>("/api/market/ideas", {
        ideaId,
        action: "regen",
        shown: Array.from(used),
      });
      setBusy(false);
      if (!ok || !data.ideas) {
        setErr(data.error ?? (en ? "No other idea available right now." : "Plus d'autre idée pour l'instant."));
        return;
      }
      const fresh = data.ideas.filter((i) => !byId.has(i.id));
      setIdeas((prev) => [...prev, ...fresh]);
      next = fresh.find((i) => !used.has(i.id));
      if (!next) {
        setErr(en ? "No other idea available right now." : "Plus d'autre idée pour l'instant.");
        return;
      }
    }
    const prev = slots[slot];
    const chosen: UniqueIdea = next;
    setSlots((s) => s.map((id, i) => (i === slot ? chosen.id : id)));
    setHistory((h) => ({ ...h, [slot]: [...(h[slot] ?? []), prev] }));
    showToast(slot);
  }

  // Revenir à l'idée d'avant (en cas de clic par erreur).
  function undo(slot: number) {
    const stack = history[slot] ?? [];
    const prev = stack[stack.length - 1];
    if (!prev) return;
    setSlots((s) => s.map((id, i) => (i === slot ? prev : id)));
    setHistory((h) => ({ ...h, [slot]: stack.slice(0, -1) }));
    setToast(null);
  }

  async function toggleKeep(id: string) {
    const action = kept.includes(id) ? "unkeep" : "keep";
    const before = kept;
    setKept((k) => (action === "keep" ? [...k, id] : k.filter((x) => x !== id)));
    const { ok, data } = await post<{ keptIdeas?: string[] }>("/api/market/ideas", { ideaId, action, id });
    if (ok && data.keptIdeas) setKept(data.keptIdeas);
    else {
      setKept(before);
      setErr(data.error ?? (en ? "Can't save right now." : "Impossible d'enregistrer pour l'instant."));
    }
  }

  async function togglePlan(id: string) {
    const inPlan = diffs.some((d) => d.id === id);
    setPlanBusy(true);
    setErr(null);
    const { ok, data } = await post<{ differentiators?: Differentiator[] }>("/api/market/ideas", { ideaId, action: inPlan ? "unplan" : "plan", id });
    setPlanBusy(false);
    if (!ok) {
      setErr(data.error ?? (en ? "Not possible right now." : "Impossible pour l'instant."));
      return;
    }
    if (data.differentiators) setDiffs(data.differentiators);
    if (!inPlan) setKept((k) => (k.includes(id) ? k : [...k, id]));
  }

  const opened = openId ? byId.get(openId) ?? null : null;

  return (
    <section className="cs-card cs-ideas">
      <div className="cs-card-h">
        <h2>{en ? "What will make you unique" : "Ce qui te rendra unique"}</h2>
        <p>{en ? "Ideas your competitors don't have yet. Keep the ones you like, add the best to your plan." : "Des idées que tes concurrents n'ont pas encore. Garde celles qui te plaisent, ajoute la meilleure à ton plan."}</p>
      </div>
      {busy && ideas.length === 0 && <p className="cs-mut cs-pad">{en ? "Spark is preparing ideas for your project…" : "Spark prépare des idées pour ton projet…"}</p>}
      {rows.length > 0 && (
        <div className="cs-table-wrap">
          <table className="cs-table cs-itable">
            <thead>
              <tr>
                <th>{en ? "Idea" : "Idée"}</th>
                <th>{en ? "Type" : "Type"}</th>
                <th>{en ? "Cost" : "Coût"}</th>
                <th>{en ? "Expected effect" : "Effet attendu"}</th>
                <th>{en ? "Difficulty" : "Difficulté"}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ idea: i, slot }) => {
                const isKept = kept.includes(i.id);
                const inPlan = diffs.some((d) => d.id === i.id);
                const canUndo = (history[slot] ?? []).length > 0;
                return (
                  <tr key={i.id} onClick={() => setOpenId(i.id)}>
                    <td>
                      <b className="cs-it">
                        {i.title}
                        {inPlan ? <em className="cs-tag plan">{en ? "In your plan" : "Dans ton plan"}</em> : isKept ? <em className="cs-tag">{en ? "Kept" : "Gardée"}</em> : null}
                      </b>
                      <small className="cs-is">{i.summary}</small>
                    </td>
                    <td>{i.type}</td>
                    <td className="cs-cost">{"€".repeat(i.cost)}<span>{"€".repeat(3 - i.cost)}</span></td>
                    <td>
                      <span className="cs-gauge" aria-label={en ? `${i.effect} out of 5` : `${i.effect} sur 5`}>
                        {[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= i.effect ? "on" : ""} />)}
                      </span>
                    </td>
                    <td>{i.difficulty}</td>
                    <td className="cs-acts" onClick={(e) => e.stopPropagation()}>
                      <Link href={sparkLink(ideaId, en ? `Help me put this idea in place for my project: "${i.title}". ${i.summary}` : `Aide-moi à mettre en place cette idée pour mon projet : « ${i.title} ». ${i.summary}`)} title={en ? "Talk about it with Spark" : "En parler avec Spark"} className="cs-ib">
                        <Icon d={I.chat} size={15} />
                      </Link>
                      <button className={`cs-ib${isKept ? " on" : ""}`} title={isKept ? (en ? "Stop keeping" : "Ne plus garder") : en ? "Keep this idea" : "Garder cette idée"} onClick={() => void toggleKeep(i.id)}>
                        <Icon d={I.mark} size={15} />
                      </button>
                      {canUndo && (
                        <button className="cs-ib" title={en ? "Go back to the previous idea" : "Revenir à l'idée d'avant"} onClick={() => undo(slot)}>
                          <Icon d={I.undo} size={15} />
                        </button>
                      )}
                      {!isKept && !inPlan && (
                        <button className="cs-ib" title={en ? "Another idea" : "Autre idée"} onClick={() => void swap(slot)} disabled={busy}>
                          <Icon d={I.swap} size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {err && <p className="cs-err cs-pad">{err}</p>}

      {toast && (
        <div className="cs-toast">
          {en ? "Idea changed." : "Idée changée."}
          <button onClick={() => undo(toast.slot)}>
            <Icon d={I.undo} size={14} /> {en ? "Undo" : "Annuler"}
          </button>
        </div>
      )}

      {opened && (
        <div className="cs-dr-bg" onClick={() => setOpenId(null)}>
          <aside className="cs-dr cs-idea" onClick={(e) => e.stopPropagation()} aria-label={opened.title}>
            <div className="cs-dr-top">
              <div className="cs-dr-t">
                <div className="cs-kicker">{en ? `Idea to stand out · ${opened.type}` : `Idée pour te démarquer · ${opened.type}`}</div>
                <h3>{opened.title}</h3>
                <p className="cs-mut">{opened.summary}</p>
              </div>
              <button className="cs-x" onClick={() => setOpenId(null)} aria-label={en ? "Close" : "Fermer"}>
                <Icon d={I.close} />
              </button>
            </div>
            <div className="cs-ifacts">
              <div><span>{en ? "Cost" : "Coût"}</span><b>{"€".repeat(opened.cost)}</b></div>
              <div><span>{en ? "Expected effect" : "Effet attendu"}</span><b>{opened.effect} / 5</b></div>
              <div><span>{en ? "Difficulty" : "Difficulté"}</span><b>{opened.difficulty}</b></div>
            </div>
            <div className="cs-dr-body">
              {opened.why && (<section><h4>{en ? "Why it works here" : "Pourquoi ça marche ici"}</h4><p>{opened.why}</p></section>)}
              {opened.steps.length > 0 && (
                <section>
                  <h4>{en ? "The steps" : "Les étapes"}</h4>
                  <ol className="cs-steps">{opened.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                </section>
              )}
              {opened.risks.length > 0 && (
                <section>
                  <h4>{en ? "What could go wrong" : "Ce qui peut coincer"}</h4>
                  <ul className="cs-weak">{opened.risks.map((s) => <li key={s}>{s}</li>)}</ul>
                </section>
              )}
              {opened.conclusion && (
                <section className="cs-beat">
                  <h5>{en ? "Summary" : "En résumé"}</h5>
                  <p>{opened.conclusion}</p>
                </section>
              )}
              <section>
                <button className={diffs.some((d) => d.id === opened.id) ? "btn-secondary" : "btn-primary"} onClick={() => void togglePlan(opened.id)} disabled={planBusy}>
                  {diffs.some((d) => d.id === opened.id) ? (en ? "Remove from my plan" : "Retirer de mon plan") : en ? "Add to my plan and my actions" : "Ajouter à mon plan et à mes actions"}
                </button>
                <p className="cs-hint">
                  {en
                    ? diffs.some((d) => d.id === opened.id)
                      ? "This idea is in your plan: your next actions and Spark take it into account."
                      : "Your next actions will help you put it in place, and Spark will take it into account in its replies."
                    : diffs.some((d) => d.id === opened.id)
                      ? "Cette idée est dans ton plan : tes prochaines actions et Spark en tiennent compte."
                      : "Tes prochaines actions t'aideront à la mettre en place, et Spark en tiendra compte dans ses réponses."}
                </p>
                {err && <p className="cs-err">{err}</p>}
              </section>
            </div>
            <Link className="cs-dr-spark" href={sparkLink(ideaId, en ? `Help me put this idea in place for my project: "${opened.title}". ${opened.summary}` : `Aide-moi à mettre en place cette idée pour mon projet : « ${opened.title} ». ${opened.summary}`)}>
              <Icon d={I.chat} size={15} /> {en ? "Talk about it with Spark" : "En parler avec Spark"}
            </Link>
          </aside>
        </div>
      )}
    </section>
  );
}

// --- ce que chaque forfait apporte côté concurrence ------------------------

const PLAN_POINTS: string[][] = [
  ["Liste mise à jour chaque mois", "Carte et fiches officielles", "Idées pour te démarquer"],
  ["Alerte dès qu'un concurrent ouvre", "Ce qu'ils proposent, ce qui les distingue", "Annonces officielles"],
  ["Veille toutes les 2 semaines", "Leurs points faibles", "Spark le plus puissant"],
  ["Veille chaque semaine", "Alerte par e-mail", "Tout l'Élite"],
  ["Tout le département", "Comment battre chaque concurrent", "Spark connaît chacun par son nom"],
];

const PLAN_POINTS_EN: string[][] = [
  ["List updated every month", "Map and official profiles", "Ideas to stand out"],
  ["Alert as soon as a competitor opens", "What they offer, what sets them apart", "Official notices"],
  ["Watch every 2 weeks", "Their weaknesses", "Spark's most powerful mode"],
  ["Watch every week", "Email alert", "Everything in Élite"],
  ["The whole département", "How to beat each competitor", "Spark knows each one by name"],
];

function PlansStrip({ level }: { level: number }) {
  const en = useSiteLang() === "en";
  const points = en ? PLAN_POINTS_EN : PLAN_POINTS;
  return (
    <section className="cs-plans">
      <div className="cs-plans-h">
        <h2>{en ? "What each plan sees of your competition" : "Ce que chaque forfait voit de ta concurrence"}</h2>
        <Link href="/pricing" className="cs-link">{en ? "See the plans →" : "Voir les forfaits →"}</Link>
      </div>
      <div className="cs-plans-g">
        {points.map((pts, i) => (
          <div key={PLAN_NAMES[i]} className={`cs-plan${i === level ? " cur" : ""}`}>
            <b>
              {PLAN_NAMES[i]}
              {i === level && <em>{en ? "Your plan" : "Ton forfait"}</em>}
            </b>
            <ul>{pts.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

const CSS = `
.cs{max-width:1180px;margin:0 auto;padding:80px 20px 60px;color:var(--text)}
.cs-head{margin-bottom:18px}
.cs-kicker{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px}
.cs h1{font-size:28px;font-weight:700;margin:0 0 6px}
.cs-sub{font-size:14px;color:var(--muted);line-height:1.6;margin:0 0 10px;max-width:720px}
.cs-watch{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text-soft);padding:5px 11px;border:1px solid var(--border);border-radius:999px;background:var(--surface-subtle)}
.cs-watch i{width:7px;height:7px;border-radius:50%;background:var(--success)}
.cs-watch i.spin{background:var(--line);animation:cs-p 1s infinite alternate}
@keyframes cs-p{to{opacity:.3}}
.cs-msg{margin-top:10px;font-size:13px;color:var(--text-soft)}
.cs-figs{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0 10px}
.cs-fig{border:1px solid var(--border);border-radius:12px;background:rgba(var(--panel-rgb),.8);padding:12px 14px;display:flex;flex-direction:column;gap:3px}
.cs-fig span{font-size:11.5px;color:var(--muted)}
.cs-fig b{font-size:20px;font-weight:700}
.cs-fig small{font-size:11.5px;color:var(--muted)}
.cs-verdict{font-size:13.5px;color:var(--text-soft);margin:0 0 18px;padding:10px 14px;border-left:2px solid var(--line);background:var(--surface-subtle);border-radius:0 10px 10px 0}
.cs-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:14px;align-items:start}
.cs-card{border:1px solid var(--border);border-radius:14px;background:rgba(var(--panel-rgb),.88);padding:16px 0 10px;margin-bottom:14px}
.cs-card-h{padding:0 16px 10px}
.cs-card-h h2,.cs-plans h2{font-size:16px;font-weight:650;margin:0 0 3px}
.cs-card-h p{font-size:12.5px;color:var(--muted);margin:0}
.cs-tools{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:0 16px 10px;flex-wrap:wrap}
.cs-chips{display:flex;gap:6px;flex-wrap:wrap}
.cs-chip{font-size:12px;padding:5px 11px;border-radius:999px;border:1px solid var(--border);background:none;color:var(--text-soft);cursor:pointer;display:inline-flex;gap:6px;align-items:center}
.cs-chip.on{background:var(--text);color:var(--bg);border-color:var(--text)}
.cs-chip em{font-style:normal;font-size:11px;opacity:.7}
.cs-search{display:flex;align-items:center;gap:6px;border:1px solid var(--border);border-radius:9px;padding:5px 9px;color:var(--muted)}
.cs-search input{background:none;border:none;outline:none;color:var(--text);font:inherit;font-size:12.5px;width:140px}
.cs-search.wide{margin:0 14px 10px}
.cs-search.wide input{width:100%}
.cs-table-wrap{overflow-x:auto}
.cs-table{width:100%;border-collapse:collapse;font-size:13px}
.cs-table th{text-align:left;font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;padding:8px 16px;border-bottom:1px solid var(--border)}
.cs-table td{padding:9px 16px;border-bottom:1px solid var(--border);vertical-align:middle}
.cs-table tbody tr{cursor:pointer;transition:background .12s}
.cs-table tbody tr:hover,.cs-table tbody tr.sel{background:var(--surface-subtle)}
.cs-table tr.empty td{color:var(--muted);text-align:center;cursor:default}
.cs-table .r{text-align:right;white-space:nowrap}
.cs-ent{display:flex;gap:10px;align-items:center}
.cs-ent b{display:block;font-weight:600}
.cs-ent small{display:block;font-size:11.5px;color:var(--muted);margin-top:1px}
.cs-ent em{font-style:normal}
.cs-ent em.new{color:var(--line)}
.cs-ent em.ev{color:var(--warning)}
.cs-av{flex:none;width:32px;height:32px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:700;background:var(--surface-subtle);border:1px solid var(--border);color:var(--text-soft)}
.cs-av.lg{width:44px;height:44px;border-radius:12px;font-size:14px}
.cs-threat{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;white-space:nowrap}
.cs-threat i{width:8px;height:8px;border-radius:50%}
.cs-stars{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;white-space:nowrap}
.cs-st{position:relative;display:inline-block;font-size:12px;letter-spacing:1px;line-height:1}
.cs-st-bg{color:var(--border)}
.cs-st-fg{position:absolute;left:0;top:0;overflow:hidden;white-space:nowrap;color:#fbbc04}
.cs-cnt,.cs-mut{color:var(--muted)}
.cs-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 16px 2px;font-size:12px;color:var(--muted);flex-wrap:wrap}
.cs-sm{font-size:12.5px!important;padding:6px 12px!important}
.cs-mini{position:relative;margin:0 16px;cursor:pointer;border-radius:12px}
.cs-mini .cm-wrap{pointer-events:none}
.cs-lockrow td{filter:blur(5px);user-select:none}.cs-lockrow{cursor:pointer}
.cs-mini-btn{position:absolute;right:10px;top:10px;z-index:500;display:inline-flex;gap:6px;align-items:center;font-size:12px;padding:6px 10px;border-radius:9px;background:rgba(var(--panel-rgb),.92);border:1px solid var(--border)}
.cs-nomap{margin:0 16px;padding:40px 16px;text-align:center;font-size:13px;color:var(--muted);border:1px dashed var(--border);border-radius:12px}
.cs-legend{display:flex;gap:16px;padding:10px 16px 4px;font-size:12px;color:var(--muted)}
.cs-legend span{display:inline-flex;align-items:center;gap:6px}
.cs-legend i{width:10px;height:10px;border-radius:50%}
.cs-legend i.me{background:#1a73e8;box-shadow:0 0 0 3px rgba(26,115,232,.25)}
.cs-legend i.pin{background:var(--text-soft)}
.cs-src{font-size:12px;color:var(--muted);margin-top:16px;line-height:1.6}
.cs-err{font-size:12.5px;color:var(--danger-text)}
.cs-hint{font-size:12px;color:var(--muted);margin-top:8px}
.cs-pad{padding:0 16px}
.cs-link{background:none;border:none;padding:0;color:var(--line);cursor:pointer;font:inherit;font-size:12.5px;text-decoration:none}
.cs-locked{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--muted);padding:9px 11px;border:1px solid var(--border);border-radius:10px;margin-top:8px;text-decoration:none}
.cs-locked span{flex:1}
.cs-locked em{font-style:normal;font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid var(--border);color:var(--text-soft)}
.cs-locked:hover{border-color:var(--text-soft)}
/* panneau */
.cs-dr-bg{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.35);display:flex;justify-content:flex-end}
.cs-dr{width:min(460px,100%);height:100%;background:var(--panel);border-left:1px solid var(--border);display:flex;flex-direction:column;animation:cs-in .18s ease-out}
@keyframes cs-in{from{transform:translateX(24px);opacity:.5}}
.cs-dr-top{display:flex;gap:12px;align-items:flex-start;padding:18px 18px 12px}
.cs-dr-t{flex:1;min-width:0}
.cs-dr-t h3{font-size:18px;font-weight:700;margin:0 0 5px}
.cs-dr-meta{display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:12.5px}
.cs-x{flex:none;width:32px;height:32px;border-radius:9px;border:1px solid var(--border);background:none;color:var(--text);display:flex;align-items:center;justify-content:center;cursor:pointer}
.cs-x.sm{position:absolute;right:8px;top:8px;width:26px;height:26px;background:var(--panel)}
.cs-pics{display:grid;grid-template-columns:2fr 1fr 1fr;gap:3px;height:130px;margin:0 18px 12px;border-radius:12px;overflow:hidden}
.cs-pics img{width:100%;height:100%;object-fit:cover;background:var(--surface-subtle)}
.cs-pics.sm{height:96px;margin:0 0 10px;border-radius:9px}
.cs-quick{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:0 18px 12px}
.cs-quick a{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11.5px;padding:9px 4px;border-radius:10px;border:1px solid var(--border);color:var(--text-soft);text-decoration:none;text-align:center}
.cs-quick a:hover{border-color:var(--line);color:var(--text)}
.cs-dr-body{flex:1;overflow-y:auto;padding:0 18px 18px}
.cs-dr-body section{padding:14px 0;border-top:1px solid var(--border)}
.cs-dr-body h4{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600;margin:0 0 8px}
.cs-dr-body h5{font-size:13px;font-weight:650;margin:10px 0 4px}
.cs-dr-body p{font-size:13.5px;line-height:1.6;margin:0;color:var(--text-soft)}
.cs-facts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--text-soft)}
.cs-facts li{display:flex;gap:8px;align-items:flex-start}
.cs-facts svg{flex:none;margin-top:2px;color:var(--muted)}
.cs-hours{margin-top:8px;font-size:12.5px;color:var(--text-soft)}
.cs-hours summary{cursor:pointer;color:var(--line)}
.cs-hours ul{margin:6px 0 0;padding-left:16px;line-height:1.7}
.cs-run p{margin-bottom:10px}
.cs-weak{margin:0;padding-left:18px;font-size:13.5px;line-height:1.6;color:var(--text-soft)}
.cs-beat{margin-top:12px;padding:12px 14px!important;border:1px solid rgba(var(--line-rgb),.35)!important;border-radius:12px;background:rgba(var(--line-rgb),.06)}
.cs-beat h5{margin-top:0}
.cs-srcs{font-size:11.5px!important;color:var(--muted)!important;margin-top:10px!important}
.cs-srcs a{color:var(--muted)}
.cs-dl{display:grid;grid-template-columns:auto 1fr;gap:5px 14px;font-size:13px;margin:0}
.cs-dl dt{color:var(--muted)}
.cs-dl dd{margin:0;color:var(--text-soft)}
.cs-evs{list-style:none;margin:0;padding:0;font-size:13px;display:flex;flex-direction:column;gap:6px}
.cs-evs span{color:var(--muted);margin-right:8px}
.cs-evs a{color:var(--text-soft)}
.cs-dr-spark{display:flex;align-items:center;justify-content:center;gap:8px;margin:0 18px 18px;padding:10px;border-radius:10px;border:1px solid var(--border);font-size:13px;color:var(--text);text-decoration:none}
.cs-dr-spark:hover{border-color:var(--line);color:var(--line)}
/* grande carte */
.cs-gm{position:fixed;inset:0;z-index:90;display:grid;grid-template-columns:360px 1fr;background:var(--bg)}
.cs-gm-l{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--border);background:var(--panel)}
.cs-gm-top{display:flex;align-items:center;gap:10px;padding:14px}
.cs-gm-top b{flex:1;font-size:14px}
.cs-gm-top .cs-mut{font-size:11.5px}
.cs-gm-home{display:flex;gap:8px;align-items:flex-start;font-size:12px;color:var(--text-soft);padding:0 14px 10px;line-height:1.5}
.cs-gm-home .dot{flex:none;width:10px;height:10px;margin-top:4px;border-radius:50%;background:#1a73e8;box-shadow:0 0 0 3px rgba(26,115,232,.25)}
.cs-addr{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:0 14px 10px}
.cs-addr input{flex:1;min-width:160px;background:var(--surface-subtle);border:1px solid var(--border);border-radius:9px;padding:7px 10px;color:var(--text);font:inherit;font-size:12.5px;outline:none}
.cs-addr .cs-err{width:100%;margin:0}
.cs-gm-list{flex:1;overflow-y:auto;border-top:1px solid var(--border)}
.cs-gm-i{display:flex;width:100%;gap:10px;justify-content:space-between;align-items:center;text-align:left;padding:11px 14px;border:none;border-bottom:1px solid var(--border);background:none;color:var(--text);cursor:pointer;font:inherit}
.cs-gm-i:hover,.cs-gm-i.sel{background:var(--surface-subtle)}
.cs-gm-i > span:first-child{display:flex;flex-direction:column;gap:3px;min-width:0}
.cs-gm-i b{font-size:13.5px;font-weight:600}
.cs-gm-i small{font-size:12px;color:var(--muted)}
.cs-gm-i small.open{color:var(--success-text)}
.cs-gm-i small.shut{color:var(--danger-text)}
.cs-gm-i img{flex:none;width:64px;height:64px;border-radius:10px;object-fit:cover}
.cs-more{width:calc(100% - 28px);margin:12px 14px;padding:9px;border-radius:10px;border:1px solid var(--border);background:none;color:var(--text-soft);cursor:pointer;font:inherit;font-size:12.5px}
.cs-gm-map{position:relative;min-height:0}
.cs-gm-map .cm-wrap{border:none;border-radius:0}
.cs-gm-card{position:absolute;left:16px;bottom:16px;z-index:600;width:340px;max-width:calc(100% - 32px);background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:14px;box-shadow:0 14px 40px rgba(0,0,0,.35)}
.cs-gm-card-h{display:flex;flex-direction:column;gap:4px;margin:0 30px 10px 0}
.cs-gm-card-h b{font-size:15px}
.cs-gm-acts{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px}
.cs-gm-acts a,.cs-gm-acts button{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;padding:8px 2px;border-radius:9px;border:1px solid var(--border);background:none;color:var(--text-soft);text-decoration:none;cursor:pointer;font-family:inherit}
.cs-gm-acts a:hover,.cs-gm-acts button:hover{border-color:var(--line);color:var(--text)}
/* idées */
.cs-ideas{margin-top:4px}
.cs-itable td{vertical-align:top}
.cs-it{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-weight:600}
.cs-is{display:block;font-size:12px;color:var(--muted);margin-top:3px;line-height:1.5;max-width:460px}
.cs-tag{font-style:normal;font-size:10.5px;font-weight:600;padding:2px 7px;border-radius:999px;border:1px solid var(--border);color:var(--text-soft)}
.cs-tag.plan{border-color:rgba(var(--line-rgb),.5);color:var(--line)}
.cs-cost{white-space:nowrap;font-weight:600}
.cs-cost span{color:var(--border)}
.cs-gauge{display:inline-flex;gap:3px}
.cs-gauge i{width:12px;height:6px;border-radius:2px;background:var(--border)}
.cs-gauge i.on{background:var(--line)}
.cs-acts{white-space:nowrap;text-align:right}
.cs-ib{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:8px;border:1px solid transparent;background:none;color:var(--muted);cursor:pointer;margin-left:2px}
.cs-ib:hover{border-color:var(--border);color:var(--text)}
.cs-ib.on{color:var(--line)}
.cs-ib:disabled{opacity:.4;cursor:default}
.cs-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:95;display:flex;gap:12px;align-items:center;padding:9px 12px 9px 16px;border-radius:12px;background:var(--text);color:var(--bg);font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.3)}
.cs-toast button{display:inline-flex;gap:5px;align-items:center;background:none;border:none;color:inherit;font:inherit;font-weight:650;cursor:pointer;text-decoration:underline}
.cs-idea .cs-kicker{margin-bottom:4px}
.cs-ifacts{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:0 18px 14px}
.cs-ifacts div{border:1px solid var(--border);border-radius:10px;padding:9px 11px;display:flex;flex-direction:column;gap:2px}
.cs-ifacts span{font-size:11px;color:var(--muted)}
.cs-ifacts b{font-size:14px}
.cs-steps{margin:0;padding-left:20px;font-size:13.5px;line-height:1.7;color:var(--text-soft)}
/* forfaits */
.cs-plans{margin-top:18px}
.cs-plans-h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:10px}
.cs-plans-g{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
.cs-plan{border:1px solid var(--border);border-radius:12px;padding:12px;background:rgba(var(--panel-rgb),.7)}
.cs-plan.cur{border-color:var(--text-soft)}
.cs-plan b{display:flex;justify-content:space-between;gap:6px;font-size:13px;margin-bottom:6px}
.cs-plan b em{font-style:normal;font-size:10.5px;font-weight:600;color:var(--muted)}
.cs-plan ul{margin:0;padding-left:16px;font-size:12px;line-height:1.6;color:var(--muted)}
@media (max-width:980px){
  .cs-grid{grid-template-columns:1fr}
  .cs-figs{grid-template-columns:repeat(2,1fr)}
  .cs-plans-g{grid-template-columns:repeat(2,1fr)}
  .cs-gm{grid-template-columns:1fr;grid-template-rows:42vh 1fr}
  .cs-gm-l{order:2;border-right:none;border-top:1px solid var(--border)}
  .cs-gm-map{order:1}
  .cs-gm-card{left:8px;right:8px;bottom:8px;width:auto}
}
@media (max-width:600px){
  .cs{padding:72px 12px 40px}
  .cs h1{font-size:23px}
  .cs-table th,.cs-table td{padding:8px 10px}
  .cs-itable th:nth-child(2),.cs-itable td:nth-child(2),.cs-itable th:nth-child(5),.cs-itable td:nth-child(5){display:none}
}
`;
