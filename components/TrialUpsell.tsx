"use client";

import { useState } from "react";
import { PLAN_CATALOG, PLAN_CATALOG_EN, PLAN_PRICES } from "@/lib/plan-limits";
import { persoPlansFor } from "@/lib/perso-plans";
import { useSiteLang } from "./LangProvider";

// ---------------------------------------------------------------------------
// Bas de chaque page pendant l'essai gratuit (23/12, Raphaël) : « tout le
// reste, c'est de la vente ». D'abord ce que chaque forfait ajoute sur CETTE
// page (Starter → VIP), puis les 5 forfaits. Un appui ouvre la fiche
// complète du forfait (la même liste que la page des forfaits) ; on la ferme
// en touchant à côté. Couleurs sobres, aucun appel à l'IA.
// ---------------------------------------------------------------------------

export type TrialPage = "carte" | "actions" | "analyse" | "concurrence" | "plan" | "bilan";
type Key = "STARTER" | "PRO" | "STUDIO" | "VEILLE" | "VIP";
const ORDER: Key[] = ["STARTER", "PRO", "STUDIO", "VEILLE", "VIP"];

type Row = [Key, string, string];

const ROWS: Record<"fr" | "en", Record<TrialPage, Row[]>> = {
  fr: {
    carte: [
      ["STARTER", "Toutes les étapes de chaque fiche", "Dans le bon ordre, avec leurs chiffres et les liens officiels."],
      ["STARTER", "Ta carte avance avec toi", "Quand tu termines des étapes, Spark en ajoute de nouvelles."],
      ["STUDIO", "Spark s'en occupe", "Tu choisis une étape, Spark prépare tout : mails, fiches, demandes d'aide, comparatifs."],
      ["STUDIO", "Ton plan s'ajuste à tes résultats", "Chaque version est gardée, pour voir le chemin parcouru."],
      ["VIP", "Spark connaît chaque concurrent", "Par son nom et son adresse, et t'aide à te positionner face à eux."],
    ],
    actions: [
      ["STARTER", "Des actions concrètes chaque jour", "Tirées de ton plan, en marketing et en technique."],
      ["PRO", "Une action faite pour toi chaque mois", "Spark la réalise et te rend le résultat, offerte."],
      ["STUDIO", "Spark s'en occupe", "Tu choisis une action, Spark prépare tout : mails, fiches, demandes d'aide, comparatifs."],
      ["VEILLE", "Alertes par e-mail", "Nouveau concurrent, nouvelle règle ou nouvelle aide : tu sais quoi faire."],
    ],
    analyse: [
      ["STARTER", "L'analyse complète de ton projet", "Forces, risques, tests à faire et ton plan pour les 30 prochains jours."],
      ["PRO", "Le marché et les risques en détail", "5 tests à faire sur le terrain, et des modèles à copier."],
      ["STUDIO", "L'analyse la plus puissante", "Faite par Spark avec Claude Opus 5.5, et 8 tests à faire."],
      ["VEILLE", "Ton plan sur 90 jours", "La suite de ton plan, mois après mois."],
      ["VIP", "Signer tes 10 premiers clients", "La méthode exacte de Spark, adaptée à ton projet."],
    ],
    concurrence: [
      ["STARTER", "Tous tes concurrents, sur la carte de ta ville", "Classés par niveau de menace, depuis l'annuaire officiel, mis à jour chaque mois."],
      ["PRO", "Ce que chacun propose", "Spark lit leur fiche, et tu vois leurs annonces officielles : difficultés, ventes, fermetures."],
      ["STUDIO", "Leurs points faibles", "Relevés dans les avis publics, pour savoir où les battre."],
      ["VEILLE", "Alerté quand un concurrent s'installe", "Veille chaque semaine, et un e-mail même sans te connecter."],
      ["VIP", "Comment battre chaque concurrent", "La stratégie de Spark pour chacun, dans tout ton département."],
    ],
    bilan: [
      ["STARTER", "Tout ton plan ouvert", "Chaque fiche en entier, des actions chaque jour et toute ta concurrence sur la carte."],
      ["PRO", "Ton dossier pour la banque", "Prévisionnel sur 12 mois et export PDF du dossier complet."],
      ["STUDIO", "Spark s'en occupe", "Tu choisis une action, Spark prépare tout. Avec Claude Opus 5.5."],
      ["VEILLE", "Ta veille chaque semaine", "Alertes par e-mail : nouveau concurrent, nouvelle règle, nouvelle aide."],
      ["VIP", "Comment battre chaque concurrent", "La stratégie de Spark pour chacun, dans tout ton département."],
    ],
    plan: [
      ["STARTER", "Tes montants, poste par poste", "Ton budget de départ, tes charges du mois et 3 aides à vérifier."],
      ["PRO", "Prévisionnel sur 12 mois", "Ton seuil de rentabilité, et l'export PDF pour ta banque."],
      ["STUDIO", "Le business plan complet", "Scénarios, statut conseillé, démarches dans l'ordre et meilleur prix pour chaque achat."],
      ["VEILLE", "Les aides locales et régionales", "Et ton prévu comparé à ton réel."],
    ],
  },
  en: {
    carte: [
      ["STARTER", "Every step of every card", "In the right order, with their figures and the official links."],
      ["STARTER", "Your map grows with you", "When you finish steps, Spark adds new ones."],
      ["STUDIO", "Spark handles it", "You pick a step, Spark prepares everything: emails, forms, grant requests, comparisons."],
      ["STUDIO", "Your plan adjusts to your results", "Every version is kept, so you see how far you've come."],
      ["VIP", "Spark knows each competitor", "By name and address, and helps you position yourself against them."],
    ],
    actions: [
      ["STARTER", "Concrete actions every day", "Taken from your plan, in marketing and technical."],
      ["PRO", "One action done for you each month", "Spark does it and hands you the result, free."],
      ["STUDIO", "Spark handles it", "You pick an action, Spark prepares everything: emails, forms, grant requests, comparisons."],
      ["VEILLE", "Email alerts", "New competitor, new rule or new grant: you know what to do."],
    ],
    analyse: [
      ["STARTER", "Your project's full analysis", "Strengths, risks, tests to run and your plan for the next 30 days."],
      ["PRO", "Market and risks in detail", "5 field tests to run, and templates to copy."],
      ["STUDIO", "The most powerful analysis", "Done by Spark with Claude Opus 5.5, and 8 tests to run."],
      ["VEILLE", "Your 90-day plan", "What comes next, month after month."],
      ["VIP", "Sign your first 10 customers", "Spark's exact method, tailored to your project."],
    ],
    concurrence: [
      ["STARTER", "All your competitors, on your city map", "Ranked by threat level, from the official register, updated every month."],
      ["PRO", "What each one offers", "Spark reads their page, and you see their official notices: difficulties, sales, closures."],
      ["STUDIO", "Their weak spots", "Taken from public reviews, so you know where to beat them."],
      ["VEILLE", "Alerted when a competitor opens", "Weekly watch, and an email even when you're not logged in."],
      ["VIP", "How to beat each competitor", "Spark's strategy for each one, across your whole département."],
    ],
    bilan: [
      ["STARTER", "Your whole plan unlocked", "Every card in full, actions every day and all your competitors on the map."],
      ["PRO", "Your file for the bank", "12-month forecast and PDF export of the full file."],
      ["STUDIO", "Spark handles it", "You pick an action, Spark prepares everything. With Claude Opus 5.5."],
      ["VEILLE", "Your weekly market watch", "Email alerts: new competitor, new rule, new grant."],
      ["VIP", "How to beat each competitor", "Spark's strategy for each one, across your whole département."],
    ],
    plan: [
      ["STARTER", "Your amounts, line by line", "Your start-up budget, monthly costs and 3 grants to check."],
      ["PRO", "12-month forecast", "Your break-even point, and the PDF export for your bank."],
      ["STUDIO", "The full business plan", "Scenarios, recommended status, paperwork in order and best price for every purchase."],
      ["VEILLE", "Local and regional grants", "And your planned figures compared with your actual ones."],
    ],
  },
};

const KEY_POINTS: Record<"fr" | "en", Record<Key, string[]>> = {
  fr: {
    STARTER: ["Toutes les étapes de ton plan", "Des actions chaque jour", "Toute ta concurrence sur la carte"],
    PRO: ["Prévisionnel sur 12 mois", "Export PDF pour ta banque", "Annonces officielles de tes concurrents"],
    STUDIO: ["Spark s'en occupe", "Meilleur prix pour chaque achat", "Claude Opus 5.5"],
    VEILLE: ["Veille chaque semaine", "Alertes par e-mail", "Aides locales et régionales"],
    VIP: ["Tout ton département", "Comment battre chaque concurrent", "Les actus dès leur publication"],
  },
  en: {
    STARTER: ["Every step of your plan", "Actions every day", "All your competitors on the map"],
    PRO: ["12-month forecast", "PDF export for your bank", "Your competitors' official notices"],
    STUDIO: ["Spark handles it", "Best price for every purchase", "Claude Opus 5.5"],
    VEILLE: ["Weekly market watch", "Email alerts", "Local and regional grants"],
    VIP: ["Your whole département", "How to beat each competitor", "News as soon as it's published"],
  },
};

// Forfait conseillé sous chaque page : celui qui débloque le plus ici.
const RECOMMENDED: Record<TrialPage, Key> = { bilan: "STARTER", carte: "STARTER", actions: "STUDIO", analyse: "STARTER", concurrence: "PRO", plan: "PRO" };

export function TrialUpsell({ page }: { page: TrialPage }) {
  const lang = useSiteLang() === "en" ? "en" : "fr";
  const en = lang === "en";
  const [open, setOpen] = useState<Key | null>(null);
  const catalog = en ? PLAN_CATALOG_EN : PLAN_CATALOG;
  const perso = persoPlansFor(lang);

  const info = (k: Key) => {
    if (k === "VEILLE" || k === "VIP") {
      const p = perso.find((x) => x.key === k)!;
      return { name: p.name, price: p.euros, tagline: p.tagline, features: p.features, perso: true, href: `/sur-mesure?euros=${p.euros}` };
    }
    const p = catalog[k];
    return { name: p.name, price: PLAN_PRICES[k].monthly, tagline: p.tagline, features: p.features, perso: false, href: "/pricing" };
  };
  const rec = RECOMMENDED[page];
  const sheet = open ? info(open) : null;

  return (
    <section className="tu">
      <style>{CSS}</style>
      <h2 className="tu-h">{en ? "What each plan adds here" : "Ce que chaque forfait ajoute ici"}</h2>
      <div className="tu-rows">
        {ROWS[lang][page].map(([k, title, text]) => (
          <button key={title} className="tu-row" onClick={() => setOpen(k)}>
            <span className="tu-tag">{info(k).name}</span>
            <span className="tu-txt">
              <b>{title}</b>
              <small>{text}</small>
            </span>
            <span className="tu-chev" aria-hidden>
              ›
            </span>
          </button>
        ))}
      </div>

      <div className="tu-k">{en ? "Choose your plan" : "Choisis ton forfait"}</div>
      <div className="tu-plans">
        {ORDER.map((k) => {
          const p = info(k);
          return (
            <button key={k} className={`tu-plan${k === rec ? " rec" : ""}`} onClick={() => setOpen(k)}>
              <span className="tu-ps">
                {p.perso ? (en ? "Custom plan" : "Formule perso") : en ? "Plan" : "Forfait"}
                {k === rec ? (en ? " · best here" : " · conseillé ici") : ""}
              </span>
              <span className="tu-n">{p.name}</span>
              <span className="tu-pr">
                {p.price} €<small>{en ? " / month" : " / mois"}</small>
              </span>
              <ul>
                {KEY_POINTS[lang][k].map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <span className="tu-more">{en ? "See everything" : "Tout voir"}</span>
            </button>
          );
        })}
      </div>
      <p className="tu-note">
        {en
          ? "Your project, your map and everything you did during the trial stay on your account."
          : "Ton projet, ta carte et tout ce que tu as fait pendant l'essai restent sur ton compte."}
      </p>

      {sheet && (
        <div className="tu-veil" onClick={() => setOpen(null)}>
          <div className="tu-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="tu-ps">{sheet.perso ? (en ? "Custom plan" : "Formule perso") : en ? "Plan" : "Forfait"}</div>
            <div className="tu-sh">
              <b>{sheet.name}</b>
              <b>
                {sheet.price} €<small>{en ? " / month" : " / mois"}</small>
              </b>
            </div>
            <div className="tu-tl">{sheet.tagline}</div>
            <ul className="tu-feat">
              {sheet.features.map((f) => (
                <li key={f} className={f.trim().endsWith(":") ? "h" : ""}>
                  {f}
                </li>
              ))}
            </ul>
            <div className="tu-foot">
              <a className="btn-primary" href={sheet.href}>
                {en ? `Choose ${sheet.name}` : `Choisir ${sheet.name}`}
              </a>
              <small>{en ? "No commitment · your project is kept as it is" : "Sans engagement · ton projet est gardé tel quel"}</small>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

const CSS = `
.tu{width:100%;max-width:1100px;margin:34px auto 10px}
.tu-h{font-size:20px;font-weight:650;letter-spacing:-.01em;margin:0 0 12px}
.tu-rows{display:grid;gap:8px}
.tu-row{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border:1px solid var(--border);border-radius:14px;background:var(--panel);transition:border-color .2s}
.tu-row:hover{border-color:rgba(var(--tint-rgb),.28)}
.tu-tag{flex:none;min-width:58px;text-align:center;font-size:10.5px;font-weight:700;color:var(--text-soft,var(--text));border:1px solid var(--border);background:var(--surface-subtle);border-radius:7px;padding:3px 8px;margin-top:1px;white-space:nowrap}
.tu-txt{flex:1;min-width:0;display:grid;gap:3px}
.tu-txt b{font-size:14.5px;font-weight:600}
.tu-txt small{font-size:13px;color:var(--muted);line-height:1.45}
.tu-chev{color:var(--muted);font-size:18px;line-height:1}
.tu-k{font-size:11px;letter-spacing:.09em;text-transform:uppercase;font-weight:700;color:var(--muted);margin:28px 0 0}
.tu-plans{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:12px}
.tu-plan{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;border:1px solid var(--border);border-radius:14px;padding:16px 15px 14px;background:var(--panel);transition:border-color .2s,transform .2s}
.tu-plan:hover{border-color:rgba(var(--tint-rgb),.28);transform:translateY(-2px)}
.tu-plan.rec{border-color:rgba(var(--line-rgb),.55)}
.tu-ps{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:700}
.tu-plan.rec .tu-ps{color:var(--line)}
.tu-n{font-size:17px;font-weight:700;margin-top:6px}
.tu-pr{font-size:22px;font-weight:700;margin-top:2px}.tu-pr small,.tu-sh small{font-size:12px;color:var(--muted);font-weight:400}
.tu-plan ul{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:7px;flex:1}
.tu-plan li{font-size:12.5px;line-height:1.4;color:var(--text-soft,var(--text));padding-left:13px;position:relative}
.tu-plan li::before{content:"";position:absolute;left:0;top:7px;width:5px;height:5px;border-radius:50%;background:var(--muted)}
.tu-more{margin-top:14px;font-size:12.5px;font-weight:600;padding-top:11px;border-top:1px solid var(--border)}
.tu-note{font-size:12.5px;color:var(--muted);margin:14px 0 0}
.tu-veil{position:fixed;inset:0;z-index:95;background:rgba(0,0,0,.45);backdrop-filter:blur(10px);display:flex;align-items:flex-end;justify-content:center;padding:16px}
@media(min-width:700px){.tu-veil{align-items:center}}
.tu-sheet{width:min(560px,100%);max-height:88vh;overflow-y:auto;background:var(--panel);border:1px solid var(--border);border-radius:22px;padding:22px 22px 0;color:var(--text)}
.tu-sh{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-top:4px;font-size:24px}
.tu-tl{font-size:13px;color:var(--muted);margin-top:4px}
.tu-feat{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:9px}
.tu-feat li{font-size:14px;line-height:1.45;padding-left:22px;position:relative}
.tu-feat li::before{content:"✓";position:absolute;left:0;color:var(--muted)}
.tu-feat li.h{padding-left:0;font-weight:650;margin-top:4px}.tu-feat li.h::before{content:none}
.tu-foot{position:sticky;bottom:0;background:var(--panel);padding:14px 0 16px;margin-top:12px;display:grid;gap:8px;text-align:center}
.tu-foot .btn-primary{display:block;padding:13px;font-size:14px;text-align:center;text-decoration:none}
.tu-foot small{font-size:11.5px;color:var(--muted)}
@media(max-width:1000px){.tu-plans{grid-template-columns:repeat(5,220px);overflow-x:auto;padding:4px 2px 8px;scroll-snap-type:x mandatory}.tu-plan{scroll-snap-align:start}}
`;
