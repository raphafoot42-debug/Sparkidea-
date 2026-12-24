"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { NewsItem } from "@/lib/news-types";
import type { NewsRights, TierLevel } from "@/lib/plan-rights";
import { useSiteLang } from "./LangProvider";

// ---------------------------------------------------------------------------
// « Actus & règles » (24/12, repris sur le modèle de CompetitionSpace), en
// deux petites pages plutôt qu'une seule longue :
// - une entrée (view="hub") avec deux grandes tuiles, « Actus » et « Règles » ;
// - chaque tuile ouvre sa propre page (view="actus" ou "regles") : un
//   tableau propre, une fiche qui glisse depuis la droite au clic.
//
// La fiche d'une règle réutilise ce qui existe déjà pour la fiche du plan
// (aucun appel IA en plus) : sa photo et son « détail » servent d'image et de
// « comment faire ». Les actus officielles restent sans photo : il n'existe
// pas de photo légitime pour un texte de loi, on n'en invente pas.
//
// En bas de la fiche, deux boutons courts, avec le logo : « Spark » (en
// parler, pour tous les forfaits) et, à partir d'Élite seulement, « Spark
// s'en occupe » (il prépare ce qu'il faut dans la conversation — jamais une
// action automatique à ta place, ça reste une conversation).
//
// Essai (trial=true) : les règles des 3 premières fiches, et les actus du
// flux officiel sans tri IA. Au-delà, les lignes sont floutées avec un lien
// vers les forfaits — jamais pour un abonné payant.
// ---------------------------------------------------------------------------

export type RuleRow = {
  id: string;
  label: string;
  comment: string;
  detail?: string;
  photo?: string;
  sources: { label: string; url: string; source: string }[];
};

function photoUrl(url: string): string {
  // Image Pexels déjà choisie pour la fiche du plan : affichée telle quelle.
  return url;
}

function sparkLink(ideaId: string, q: string): string {
  return `/dashboard/ai?idea=${encodeURIComponent(ideaId)}&q=${encodeURIComponent(q.slice(0, 400))}`;
}

const I = {
  close: "M18 6 6 18M6 6l12 12",
  chev: "M9 18l6-6-6-6",
  back: "M15 18l-6-6 6-6",
  ext: "M7 17 17 7 M8 7h9v9",
  lock: "M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v10H5z",
};

function Icon({ d, size = 15 }: { d: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.split(" M").map((p, i) => (
        <path key={i} d={i === 0 ? p : "M" + p} />
      ))}
    </svg>
  );
}

const Mark = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M23.5 43c-4.6-3.6-8-8.6-8-15.2C15.5 18.5 23 11 32.3 11c2.9 0 5.6.7 8 2" />
    <path d="M49 27c.3 1.1.4 2.2.4 3.3 0 6.4-3.3 10.8-7.9 14.2" />
    <path d="M24 49h16.5M25.5 55h13.5" />
    <path d="M45 24 59 7" />
  </svg>
);

// Icône décorative de la tuile « Actus » : pas de photo tierce — il n'existe
// pas de photo légitime pour illustrer un texte de loi, on n'en invente pas.
const NewsArt = () => (
  <svg viewBox="0 0 120 96" width="100%" height="100%" aria-hidden>
    <rect x="14" y="14" width="92" height="68" rx="10" fill="none" stroke="currentColor" strokeOpacity=".5" strokeWidth="2.5" />
    <path d="M28 34h40M28 44h64M28 54h64M28 64h48" stroke="currentColor" strokeOpacity=".65" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="92" cy="30" r="5" fill="currentColor" fillOpacity=".55" />
  </svg>
);
const RuleArt = () => (
  <svg viewBox="0 0 120 96" width="100%" height="100%" aria-hidden>
    <path d="M36 14h36l14 14v54a4 4 0 0 1-4 4H36a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z" fill="none" stroke="currentColor" strokeOpacity=".5" strokeWidth="2.5" />
    <path d="M72 14v14h14" stroke="currentColor" strokeOpacity=".5" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M44 48l8 8 16-16" stroke="currentColor" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M44 66h32" stroke="currentColor" strokeOpacity=".5" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

type Row = { kind: "rule"; rule: RuleRow } | { kind: "news"; news: NewsItem };
type View = "hub" | "actus" | "regles";

const T = {
  fr: {
    kicker: "Actus & règles",
    heroTitle: "Ce qui change pour ton entreprise",
    heroSub: "Deux endroits : les règles de ton activité, et les dernières actus de l'administration.",
    tileNewsK: "Actus",
    tileNewsT: "Les dernières actus",
    tileNewsSub: "Publiées par l'administration, choisies pour ton projet.",
    tileRulesK: "Règles",
    tileRulesT: "Les règles de ton activité",
    tileRulesSub: "Tirées des fiches de ton plan, avec leurs sources officielles.",
    newsCount: (n: number) => `${n} actus`,
    rulesCount: (n: number) => `${n} règle${n > 1 ? "s" : ""}`,
    outOf: (a: number, b: number) => `${a} sur ${b}`,
    back: "Actus & règles",
    rulesH2: "Les règles de ton activité",
    rulesSub: "Tirées des fiches de ton plan",
    rulesEmpty: "Ton plan n'a pas encore de règle associée à une fiche.",
    ruleCol: "Règle",
    lockedRule: "Les autres règles de ton plan",
    rulesShownFoot: (shown: number, locked: number) =>
      `${shown} règle${shown > 1 ? "s" : ""} affichée${shown > 1 ? "s" : ""} · ${locked} autre${locked > 1 ? "s" : ""} prête${locked > 1 ? "s" : ""} dans ton plan`,
    seeAllRules: "Voir toutes les règles · Starter",
    newsH2: "Les dernières actus",
    newsColTitle: "Actu",
    newsColDate: "Date",
    tierRefresh: (tier: string, label: string) => `Forfait ${tier} · actualisation ${label}`,
    lastOn: (d: string) => `dernière le ${d}`,
    trialNewsSub: "Publiées par l'administration · pas encore triées pour ton projet",
    searching: "Recherche en cours…",
    newsEmptyTrial: "Le flux officiel ne répond pas pour l'instant. Reviens dans un moment.",
    newsEmptyPaid: "Aucune actualité officielle récente ne concerne ton projet pour l'instant.",
    lockedNews: "D'autres actus officielles récentes",
    newsKept: (n: number) => `${n} actu${n > 1 ? "s" : ""} retenue${n > 1 ? "s" : ""} pour ton projet`,
    newsShownFoot: (shown: number, total: number) => `${shown} affichée${shown > 1 ? "s" : ""} sur ${total} publiées pour les entreprises`,
    pickedForYou: "Des actus choisies pour ton projet · Starter",
    updated: "Actualités mises à jour.",
    refreshFailed: "L'actualisation a échoué, réessaie dans un instant.",
    source: (s: string) => `Source : ${s}. « Ce que ça change pour toi » est une explication générée par Spark, pas un conseil juridique. En cas de doute, la page officielle et un professionnel (expert-comptable, CCI) font foi.`,
    ruleDetail: "Règle de ton activité",
    sourcesH4: "Les sources officielles",
    howToH4: "Comment faire",
    officialPage: "La page officielle fait foi.",
    whyH4: "Ce que ça change pour toi",
    sourceH4: "Source",
    officialPageLabel: "Page officielle",
    officialPageSource: "Service Public Entreprendre",
    isNew: "Nouveau",
    autoCheck: "Spark relit le flux officiel à chaque visite : une actu tout juste publiée porte l'étiquette « Nouveau ».",
    sparkBtn: "Spark",
    sparkDoBtn: "Spark s'en occupe",
    close: "Fermer",
    explainRule: (l: string, c: string) => `Explique-moi cette règle pour mon projet : « ${l} ». ${c}`,
    doRule: (l: string, c: string) => `Prépare ce qu'il faut pour cette règle, pour mon projet : « ${l} ». ${c}`,
    explainNews: (t: string, s: string) => `Explique-moi cette actu pour mon projet : « ${t} ». ${s}`,
    doNews: (t: string, s: string) => `Prépare ce qu'il faut pour cette actu, pour mon projet : « ${t} ». ${s}`,
  },
  en: {
    kicker: "News & rules",
    heroTitle: "What's changing for your business",
    heroSub: "Two places: the rules for your activity, and the latest news from the administration.",
    tileNewsK: "News",
    tileNewsT: "Latest news",
    tileNewsSub: "Published by the administration, picked for your project.",
    tileRulesK: "Rules",
    tileRulesT: "Rules for your activity",
    tileRulesSub: "Taken from your plan's cards, with their official sources.",
    newsCount: (n: number) => `${n} news`,
    rulesCount: (n: number) => `${n} rule${n > 1 ? "s" : ""}`,
    outOf: (a: number, b: number) => `${a} of ${b}`,
    back: "News & rules",
    rulesH2: "Rules for your activity",
    rulesSub: "Taken from your plan's cards",
    rulesEmpty: "Your plan has no rule tied to a card yet.",
    ruleCol: "Rule",
    lockedRule: "The other rules of your plan",
    rulesShownFoot: (shown: number, locked: number) =>
      `${shown} rule${shown > 1 ? "s" : ""} shown · ${locked} more ready in your plan`,
    seeAllRules: "See all rules · Starter",
    newsH2: "Latest news",
    newsColTitle: "News",
    newsColDate: "Date",
    tierRefresh: (tier: string, label: string) => `${tier} plan · refreshed ${label}`,
    lastOn: (d: string) => `last on ${d}`,
    trialNewsSub: "Published by the administration · not yet sorted for your project",
    searching: "Searching…",
    newsEmptyTrial: "The official feed isn't responding right now. Come back in a moment.",
    newsEmptyPaid: "No recent official news concerns your project for now.",
    lockedNews: "More recent official news",
    newsKept: (n: number) => `${n} news item${n > 1 ? "s" : ""} kept for your project`,
    newsShownFoot: (shown: number, total: number) => `${shown} shown out of ${total} published for businesses`,
    pickedForYou: "News picked for your project · Starter",
    updated: "News updated.",
    refreshFailed: "The refresh failed, try again in a moment.",
    source: (s: string) => `Source: ${s}. "What it changes for you" is an explanation generated by Spark, not legal advice. When in doubt, the official page and a professional (accountant, chamber of commerce) are the reference.`,
    ruleDetail: "Rule for your activity",
    sourcesH4: "Official sources",
    howToH4: "How to do it",
    officialPage: "The official page is the reference.",
    whyH4: "What it changes for you",
    sourceH4: "Source",
    officialPageLabel: "Official page",
    officialPageSource: "Service Public Entreprendre",
    isNew: "New",
    autoCheck: "Spark checks the official feed on every visit: a news item just published carries a \u201cNew\u201d tag.",
    sparkBtn: "Spark",
    sparkDoBtn: "Spark handles it",
    close: "Close",
    explainRule: (l: string, c: string) => `Explain this rule for my project: "${l}". ${c}`,
    doRule: (l: string, c: string) => `Prepare what's needed for this rule, for my project: "${l}". ${c}`,
    explainNews: (t: string, s: string) => `Explain this news for my project: "${t}". ${s}`,
    doNews: (t: string, s: string) => `Prepare what's needed for this news, for my project: "${t}". ${s}`,
  },
};

export function NewsSpace({
  ideaId,
  projectTitle,
  rules,
  lockedRulesCount,
  initialNews,
  trialNewsTotal,
  news,
  newLinks,
  needsRefresh,
  level,
  tierName,
  rights,
  trial,
  view,
}: {
  ideaId: string;
  projectTitle: string;
  rules: RuleRow[];
  lockedRulesCount: number;
  // Essai : actus brutes (flux officiel), aucun tri. Non essai : géré en dessous.
  initialNews?: NewsItem[];
  // Nombre d'actus officielles trouvées au total (essai) : pour afficher un
  // chiffre exact, jamais un flou vague.
  trialNewsTotal?: number;
  // Abonné : le fil déjà trié et enregistré pour ce projet.
  news?: { items: NewsItem[]; fetchedAt: string; source: string } | null;
  // Liens des actus publiées depuis la dernière visite, pas encore vues.
  newLinks?: string[];
  // Le projet a changé depuis le dernier tri, ou le délai du forfait est
  // passé : à retrier tout de suite, sans bouton (calculé par la page).
  needsRefresh?: boolean;
  level: TierLevel;
  tierName: string;
  rights: NewsRights;
  trial: boolean;
  view: View;
}) {
  const lang = useSiteLang() === "en" ? "en" : "fr";
  const t = T[lang];
  const [feed, setFeed] = useState(news ?? null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState<Row | null>(null);
  const triedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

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
        setMessage(data.error ?? t.refreshFailed);
        return;
      }
      setFeed(data.news);
      setMessage(null);
    } catch {
      setMessage(t.refreshFailed);
    } finally {
      setLoading(false);
    }
  }

  // Automatique, comme l'Analyse : pas de bouton. On montre d'abord ce qui
  // est enregistré, puis on retrie en arrière-plan une seule fois si le
  // projet a changé ou que le délai du forfait est passé.
  useEffect(() => {
    if (view !== "actus" || trial || !needsRefresh || triedRef.current) return;
    triedRef.current = true;
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, trial, needsRefresh]);

  const newsItems = trial ? (initialNews ?? []) : feed?.items ?? [];
  const hubHref = `/dashboard/actus?idea=${encodeURIComponent(ideaId)}`;
  // Spark peut « s'en occuper » (préparer un brouillon dans la conversation,
  // jamais une action automatique) à partir d'Élite seulement : Starter et
  // Pro n'ont pas accès à l'IA pour ça (décidé le 24/12 avec Raphaël).
  const canSparkDo = !trial && level >= 2;

  const dateFmt = lang === "en" ? "en-GB" : "fr-FR";
  function dateFr(iso: string): string {
    return new Date(iso).toLocaleDateString(dateFmt, { day: "numeric", month: "short", year: "numeric" });
  }
  function dateTimeFr(iso: string): string {
    const d = new Date(iso);
    return `${d.toLocaleDateString(dateFmt)} ${lang === "en" ? "at" : "à"} ${d.toLocaleTimeString(dateFmt, { hour: "2-digit", minute: "2-digit" })}`;
  }

  return (
    <div className="nw">
      <style>{CSS}</style>

      {view === "hub" && (
        <div className="nw-hub">
          <div className="nw-kicker">
            {t.kicker} · {projectTitle}
          </div>
          <h1 className="nw-h1">{t.heroTitle}</h1>
          <p className="nw-sub">{t.heroSub}</p>
          <div className="nw-tiles">
            <Link href={`${hubHref}&view=actus`} className="nw-tile nw-tile-news">
              <span className="nw-tile-art">
                <NewsArt />
              </span>
              <span className="nw-tile-body">
                <span className="nw-tile-k">{t.tileNewsK}</span>
                <b>{t.tileNewsT}</b>
                <small>{t.tileNewsSub}</small>
                <span className="nw-tile-count">
                  {trial ? t.outOf(newsItems.length, trialNewsTotal ?? newsItems.length) : t.newsCount(feed?.items.length ?? newsItems.length)}
                </span>
              </span>
            </Link>
            <Link href={`${hubHref}&view=regles`} className="nw-tile nw-tile-rules">
              <span className="nw-tile-art">
                <RuleArt />
              </span>
              <span className="nw-tile-body">
                <span className="nw-tile-k">{t.tileRulesK}</span>
                <b>{t.tileRulesT}</b>
                <small>{t.tileRulesSub}</small>
                <span className="nw-tile-count">
                  {trial ? t.outOf(rules.length, rules.length + lockedRulesCount) : t.rulesCount(rules.length)}
                </span>
              </span>
            </Link>
          </div>
        </div>
      )}

      {view === "regles" && (
        <div className="nw-page">
          <Link href={hubHref} className="nw-back">
            <Icon d={I.back} size={14} /> {t.back}
          </Link>
          <div className="nw-sec-h">
            <h2>{t.rulesH2}</h2>
            <span className="nw-mut">{t.rulesSub}</span>
          </div>
          {rules.length === 0 && lockedRulesCount === 0 && <p className="nw-empty">{t.rulesEmpty}</p>}
          {rules.length > 0 && (
            <table className="nw-table">
              <thead>
                <tr>
                  <th>{t.ruleCol}</th>
                  <th className="nw-chevcol" />
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id} onClick={() => setOpen({ kind: "rule", rule: r })}>
                    <td>
                      <b>{r.label}</b>
                    </td>
                    <td className="nw-chevcol">
                      <Icon d={I.chev} size={14} />
                    </td>
                  </tr>
                ))}
                {trial &&
                  Array.from({ length: Math.min(3, lockedRulesCount) }).map((_, i) => (
                    <tr key={`lk-r-${i}`} className="nw-lk" onClick={() => (window.location.href = "/pricing")}>
                      <td>
                        <b>{t.lockedRule}</b>
                      </td>
                      <td className="nw-chevcol">
                        <Icon d={I.lock} size={13} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
          {trial && lockedRulesCount > 0 && (
            <div className="nw-foot">
              <span>{t.rulesShownFoot(rules.length, lockedRulesCount)}</span>
              <Link href="/pricing" className="btn-secondary nw-sm" style={{ textDecoration: "none" }}>
                {t.seeAllRules}
              </Link>
            </div>
          )}
        </div>
      )}

      {view === "actus" && (
        <div className="nw-page">
          <Link href={hubHref} className="nw-back">
            <Icon d={I.back} size={14} /> {t.back}
          </Link>
          <div className="nw-sec-h">
            <h2>{t.newsH2}</h2>
            {!trial && (
              <span className="nw-mut">
                {t.tierRefresh(tierName, rights.label)}
                {feed ? ` · ${t.lastOn(dateTimeFr(feed.fetchedAt))}` : ""}
              </span>
            )}
            {trial && <span className="nw-mut">{t.trialNewsSub}</span>}
          </div>

          {!trial && !feed && loading && <p className="nw-empty">{t.searching}</p>}

          {(trial || !!feed) && (
            <>
              {newsItems.length === 0 && <p className="nw-empty">{trial ? t.newsEmptyTrial : loading ? t.searching : t.newsEmptyPaid}</p>}
              {newsItems.length > 0 && (
                <table className="nw-table">
                  <thead>
                    <tr>
                      <th>{t.newsColTitle}</th>
                      <th className="nw-datecol">{t.newsColDate}</th>
                      <th className="nw-chevcol" />
                    </tr>
                  </thead>
                  <tbody>
                    {newsItems.map((n) => (
                      <tr key={n.link} onClick={() => setOpen({ kind: "news", news: n })}>
                        <td>
                          <b>{n.title}</b>
                          {!trial && newLinks?.includes(n.link) && <em className="nw-new">{t.isNew}</em>}
                        </td>
                        <td className="nw-datecol">{dateFr(n.date)}</td>
                        <td className="nw-chevcol">
                          <Icon d={I.chev} size={14} />
                        </td>
                      </tr>
                    ))}
                    {trial &&
                      Array.from({ length: Math.min(2, Math.max(0, (trialNewsTotal ?? newsItems.length) - newsItems.length)) }).map(
                        (_, i) => (
                          <tr key={`lk-n-${i}`} className="nw-lk" onClick={() => (window.location.href = "/pricing")}>
                            <td>
                              <b>{t.lockedNews}</b>
                            </td>
                            <td className="nw-datecol">—</td>
                            <td className="nw-chevcol">
                              <Icon d={I.lock} size={13} />
                            </td>
                          </tr>
                        )
                      )}
                  </tbody>
                </table>
              )}
              {!trial && feed && (
                <div className="nw-foot">
                  <span>{t.newsKept(feed.items.length)}</span>
                  {loading && <span>{t.searching}</span>}
                </div>
              )}
              {trial && (
                <div className="nw-foot">
                  <span>{t.newsShownFoot(newsItems.length, trialNewsTotal ?? newsItems.length)}</span>
                  <Link href="/pricing" className="btn-secondary nw-sm" style={{ textDecoration: "none" }}>
                    {t.pickedForYou}
                  </Link>
                </div>
              )}
              {message && <p className="nw-msg">{message}</p>}
            </>
          )}

          {!trial && feed && (
            <>
              <p className="nw-src">{t.source(feed.source)}</p>
              <p className="nw-src">{t.autoCheck}</p>
            </>
          )}
        </div>
      )}

      {open && (
        <div className="nw-dr-bg" onClick={() => setOpen(null)}>
          <aside className="nw-dr" onClick={(e) => e.stopPropagation()} aria-label="Détail">
            {open.kind === "rule" && open.rule.photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl(open.rule.photo)} alt="" className="nw-dr-photo" />
            )}
            <div className="nw-dr-top">
              <div className="nw-dr-t">
                <span className="nw-mut">{open.kind === "rule" ? t.ruleDetail : dateFr(open.news.date)}</span>
                <h3>{open.kind === "rule" ? open.rule.label : open.news.title}</h3>
              </div>
              <button className="nw-x" onClick={() => setOpen(null)} aria-label={t.close}>
                <Icon d={I.close} />
              </button>
            </div>

            <div className="nw-dr-body">
              {open.kind === "rule" ? (
                <>
                  <section>
                    <p>{open.rule.comment}</p>
                  </section>
                  {open.rule.detail && (
                    <section>
                      <h4>{t.howToH4}</h4>
                      <p>{open.rule.detail}</p>
                    </section>
                  )}
                  {open.rule.sources.length > 0 && (
                    <section>
                      <h4>{t.sourcesH4}</h4>
                      {open.rule.sources.map((s) => (
                        <a key={s.url} className="nw-src-row" href={s.url} target="_blank" rel="noopener noreferrer">
                          <span>
                            {s.label}
                            <small>{s.source}</small>
                          </span>
                          <Icon d={I.ext} size={14} />
                        </a>
                      ))}
                      <p className="nw-fineprint">{t.officialPage}</p>
                    </section>
                  )}
                </>
              ) : (
                <>
                  <section>
                    <p>{open.news.summary}</p>
                  </section>
                  {open.news.why && (
                    <section>
                      <h4>{t.whyH4}</h4>
                      <p>{open.news.why}</p>
                    </section>
                  )}
                  <section>
                    <h4>{t.sourceH4}</h4>
                    <a className="nw-src-row" href={open.news.link} target="_blank" rel="noopener noreferrer">
                      <span>
                        {t.officialPageLabel}
                        <small>{t.officialPageSource}</small>
                      </span>
                      <Icon d={I.ext} size={14} />
                    </a>
                    <p className="nw-fineprint">{t.officialPage}</p>
                  </section>
                </>
              )}
            </div>

            <div className="nw-dr-acts">
              <Link
                className="nw-dr-spark"
                href={sparkLink(
                  ideaId,
                  open.kind === "rule" ? t.explainRule(open.rule.label, open.rule.comment) : t.explainNews(open.news.title, open.news.summary)
                )}
              >
                <Mark /> {t.sparkBtn}
              </Link>
              {canSparkDo && (
                <Link
                  className="nw-dr-spark nw-dr-spark-do"
                  href={sparkLink(
                    ideaId,
                    open.kind === "rule" ? t.doRule(open.rule.label, open.rule.comment) : t.doNews(open.news.title, open.news.summary)
                  )}
                >
                  <Mark /> {t.sparkDoBtn}
                </Link>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

const CSS = `
.nw{max-width:880px;margin:0 auto;padding:80px 20px 60px}
.nw-kicker{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px}
.nw-h1{font-size:28px;font-weight:700;margin-bottom:8px;letter-spacing:-.01em}
.nw-sub{font-size:14px;color:var(--muted);line-height:1.6;max-width:640px;margin-bottom:26px}

.nw-tiles{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.nw-tile{display:flex;flex-direction:column;justify-content:flex-end;gap:0;min-height:230px;padding:22px;border-radius:24px;border:1px solid var(--border);text-decoration:none;color:var(--text);position:relative;overflow:hidden;transition:transform .15s,border-color .15s}
.nw-tile:hover{transform:translateY(-2px);border-color:rgba(var(--line-rgb),.5)}
.nw-tile-news{background:linear-gradient(155deg,rgba(var(--line-rgb),.22),rgba(var(--panel-rgb),.95) 65%)}
.nw-tile-rules{background:linear-gradient(155deg,rgba(var(--line2-rgb),.22),rgba(var(--panel-rgb),.95) 65%)}
.nw-tile-art{position:absolute;top:14px;right:14px;width:84px;height:68px;color:var(--text);opacity:.5}
.nw-tile-body{display:flex;flex-direction:column;gap:3px;position:relative;z-index:1}
.nw-tile-k{font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:var(--muted);text-shadow:0 1px 8px rgba(0,0,0,.5)}
.nw-tile-body b{font-size:19px;letter-spacing:-.01em;margin-top:2px;text-shadow:0 1px 8px rgba(0,0,0,.5)}
.nw-tile-body small{font-size:13px;color:var(--text-soft,var(--text));line-height:1.45;margin-top:2px;text-shadow:0 1px 8px rgba(0,0,0,.5)}
.nw-tile-count{margin-top:12px;font-size:12px;font-weight:700;color:var(--line)}

.nw-back{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted);text-decoration:none;margin-bottom:18px}
.nw-back:hover{color:var(--text)}

.nw-sec-h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.nw-sec-h h2{font-size:22px;font-weight:700;margin:0;letter-spacing:-.01em}
.nw-mut{font-size:12.5px;color:var(--muted)}
.nw-empty{font-size:13.5px;color:var(--muted);padding:4px 0}
.nw-table{width:100%;border-collapse:collapse;border:1px solid var(--border);border-radius:14px;overflow:hidden;background:rgba(var(--panel-rgb),.88)}
.nw-table th{text-align:left;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:10px 16px;border-bottom:1px solid var(--border);font-weight:700}
.nw-table td{padding:13px 16px;border-bottom:1px solid var(--border);font-size:14.5px;vertical-align:middle}
.nw-table tr:last-child td{border-bottom:none}
.nw-table tbody tr{cursor:pointer}
.nw-table tbody tr:hover td{background:rgba(var(--line-rgb),.06)}
.nw-datecol{white-space:nowrap;color:var(--muted);font-size:13px;width:110px}
.nw-new{margin-left:8px;font-style:normal;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#05070a;background:var(--line);border-radius:999px;padding:2px 7px;vertical-align:1px}
.nw-chevcol{width:24px;color:var(--muted);text-align:right}
.nw-lk td{filter:blur(4px);user-select:none}
.nw-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:10px;font-size:12.5px;color:var(--muted);flex-wrap:wrap}
.nw-sm{font-size:12.5px;padding:7px 12px}
.nw-msg{font-size:13px;color:var(--text-soft,var(--text));margin-top:8px}
.nw-src{font-size:11.5px;color:var(--muted);margin-top:12px;line-height:1.6}

.nw-dr-bg{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.35);display:flex;justify-content:flex-end}
.nw-dr{width:min(480px,100%);height:100%;background:var(--panel);border-left:1px solid var(--border);display:flex;flex-direction:column;animation:nw-in .18s ease-out;overflow-y:auto}
@keyframes nw-in{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}
.nw-dr-photo{width:100%;height:150px;object-fit:cover;flex:none;display:block}
.nw-dr-top{display:flex;gap:12px;align-items:flex-start;padding:20px 20px 14px;border-bottom:1px solid var(--border)}
.nw-dr-t{flex:1;min-width:0}
.nw-dr-t h3{font-size:19px;font-weight:700;margin:4px 0 0;line-height:1.3}
.nw-x{flex:none;border:none;background:none;color:var(--muted);cursor:pointer;padding:4px}
.nw-dr-body{flex:1;padding:16px 20px}
.nw-dr-body section{padding:14px 0;border-top:1px solid var(--border)}
.nw-dr-body section:first-child{border-top:none;padding-top:0}
.nw-dr-body h4{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:650;margin:0 0 8px}
.nw-dr-body p{font-size:14.5px;line-height:1.65;margin:0;color:var(--text-soft,var(--text));white-space:pre-line}
.nw-src-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;color:var(--text);text-decoration:none;font-size:14px;border-top:1px solid var(--border)}
.nw-src-row:first-of-type{border-top:none}
.nw-src-row small{display:block;color:var(--muted);font-size:12px;margin-top:2px}
.nw-fineprint{font-size:12px;color:var(--muted);margin-top:8px}
.nw-dr-acts{display:flex;gap:8px;margin:0 20px 20px;flex:none}
.nw-dr-spark{flex:1;display:flex;align-items:center;justify-content:center;gap:7px;padding:12px;border-radius:12px;border:1px solid var(--border);background:linear-gradient(135deg,rgba(var(--line-rgb),.10),rgba(var(--line2-rgb),.10));font-size:13.5px;font-weight:600;color:var(--text);text-decoration:none;white-space:nowrap}
.nw-dr-spark:hover{border-color:rgba(var(--line-rgb),.5)}
.nw-dr-spark-do{background:linear-gradient(135deg,var(--line),var(--line2));color:#05070a;border-color:transparent}
@media(max-width:640px){.nw-dr{width:100%}.nw-tiles{grid-template-columns:1fr}.nw-tile{min-height:180px}.nw-dr-acts{flex-direction:column}}
`;
