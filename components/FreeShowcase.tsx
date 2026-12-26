"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import type { MarketScan } from "@/lib/market-types";
import { useSiteLang } from "./LangProvider";

// ---------------------------------------------------------------------------
// Vitrine du résultat gratuit (23/12, validée par Raphaël sur la démo) :
// « Ce qui t'attend à l'intérieur ». Tout est fait avec le PROJET du visiteur
// (ses fiches, sa vraie concurrence), sans aucun appel IA : zéro coût.
// Chaque carte dit à partir de quel forfait elle est incluse.
// ---------------------------------------------------------------------------

type Node = SchemaResult["nodes"][number] & { lockedSteps?: number; lockedLinks?: number };

type Card = { key: string; kicker: string; tag: string; tier: 0 | 1 | 2 | 3 | 4; title: string; sub: string; body?: ReactNode; points: string[] };

const TIER_COLOR = ["var(--muted)", "#c084fc", "#fbbf24", "#22d3ee", "#f472b6"];

export function FreeShowcase({
  schema,
  market,
  onUnlock,
  buttonStyle,
}: {
  schema: SchemaResult;
  market: MarketScan | null | undefined;
  onUnlock: () => void;
  buttonStyle?: CSSProperties;
}) {
  const en = useSiteLang() === "en";
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<Card | null>(null);

  const nodes = schema.nodes as Node[];
  const steps = nodes.reduce((n, x) => n + (x.lockedSteps ?? 0), 0);
  const links = nodes.reduce((n, x) => n + (x.lockedLinks ?? 0), 0);
  const firstTodo = nodes.find((n) => n.type === "todo") ?? nodes[0];
  const group = market?.groups?.[0];
  const names = group?.items?.slice(0, 3) ?? [];

  const cards: Card[] = en
    ? [
        {
          key: "plan",
          kicker: "Your full plan",
          tag: "From Starter",
          tier: 0,
          title: `${nodes.length} cards, ${steps} detailed steps`,
          sub: links > 0 ? `With ${links} official links, already ready` : "Each step in the right order",
          points: ["Every step of each card, for your situation", "One concrete example per card", "Your interactive project map"],
        },
        {
          key: "conc",
          kicker: "Competition",
          tag: "From Starter",
          tier: 0,
          title: group ? `${group.total} business${group.total > 1 ? "es" : ""} in ${market?.city}` : "Your real competition",
          sub: "Official register, on a real map",
          body:
            names.length > 0 ? (
              <div className="fs-rows">
                {names.map((b) => (
                  <div key={b.siret} className="fs-row">
                    <span>{b.name}</span>
                  </div>
                ))}
              </div>
            ) : undefined,
          points: ["Every nearby business, with its address", "Its threat level for you", "Ideas to stand out, to add to your plan"],
        },
        {
          key: "act",
          kicker: "Today's actions",
          tag: "From Starter",
          tier: 0,
          title: "Your first action is ready",
          sub: firstTodo?.label ?? "",
          points: ["Concrete actions every day, marketing and technical", "In the real order you need to act", "Who to contact and useful links"],
        },
        {
          key: "bp",
          kicker: "Business plan",
          tag: "From Starter",
          tier: 0,
          title: "Your starting budget",
          sub: "Line by line, with grants to check",
          body: (
            <div className="fs-rows">
              <div className="fs-row"><span>Starting budget</span><span className="fs-blur">00,000 €</span></div>
              <div className="fs-row"><span>Monthly costs</span><span className="fs-blur">0,000 €</span></div>
            </div>
          ),
          points: ["Starting budget and monthly costs, for your project", "Possible grants, with where to apply", "12-month forecast and PDF for the bank with Pro"],
        },
        {
          key: "fc",
          kicker: "12-month forecast",
          tag: "From Pro",
          tier: 1,
          title: "The month you turn profitable",
          sub: "Your revenue and costs, month by month",
          points: ["Your break-even point", "What changes if you sell more or less", "Your file in PDF for the bank"],
        },
        {
          key: "spark",
          kicker: "Spark handles it",
          tag: "From Élite",
          tier: 2,
          title: "You choose, Spark prepares",
          sub: "Emails, forms, grant requests, comparisons",
          points: ["You choose an action, Spark prepares everything", "You review and send", "Spark's most powerful mode for your hard questions"],
        },
        {
          key: "veille",
          kicker: "Watch",
          tag: "Custom plan · Veille",
          tier: 3,
          title: "Alerted when a competitor opens",
          sub: "Every week, by email, with no need to log in",
          points: ["Your competition watched every week", "Email alerts: competitors, rules, grants", "Priority support within 48 business hours"],
        },
        {
          key: "vip",
          kicker: "VIP",
          tag: "Custom plan · VIP",
          tier: 4,
          title: "How to beat each competitor",
          sub: "Spark's strategy, competitor by competitor",
          points: ["Your competition across the whole département", "\"How to beat it\" for each competitor", "Official news as soon as it's published"],
        },
      ]
    : [
        {
          key: "plan",
          kicker: "Ton plan complet",
          tag: "Dès Starter",
          tier: 0,
          title: `${nodes.length} fiches, ${steps} étapes détaillées`,
          sub: links > 0 ? `Avec ${links} liens officiels, déjà prêts` : "Chaque étape dans le bon ordre",
          points: ["Toutes les étapes de chaque fiche, pour ta situation", "Un exemple concret par fiche", "Ta carte mentale interactive"],
        },
        {
          key: "conc",
          kicker: "Concurrence",
          tag: "Dès Starter",
          tier: 0,
          title: group ? `${group.total} entreprise${group.total > 1 ? "s" : ""} à ${market?.city}` : "Ta concurrence réelle",
          sub: "Annuaire officiel, sur une vraie carte",
          body:
            names.length > 0 ? (
              <div className="fs-rows">
                {names.map((b) => (
                  <div key={b.siret} className="fs-row">
                    <span>{b.name}</span>
                  </div>
                ))}
              </div>
            ) : undefined,
          points: ["Toutes les entreprises proches, avec leur adresse", "Leur niveau de menace pour toi", "Des idées pour te démarquer, à ajouter à ton plan"],
        },
        {
          key: "act",
          kicker: "Actions du jour",
          tag: "Dès Starter",
          tier: 0,
          title: "Ta première action est prête",
          sub: firstTodo?.label ?? "",
          points: ["Des actions concrètes chaque jour, marketing et technique", "Dans l'ordre réel où il faut agir", "Qui contacter et les liens utiles"],
        },
        {
          key: "bp",
          kicker: "Business plan",
          tag: "Dès Starter",
          tier: 0,
          title: "Ton budget de départ",
          sub: "Poste par poste, avec les aides à vérifier",
          body: (
            <div className="fs-rows">
              <div className="fs-row"><span>Budget de départ</span><span className="fs-blur">00 000 €</span></div>
              <div className="fs-row"><span>Charges du mois</span><span className="fs-blur">0 000 €</span></div>
            </div>
          ),
          points: ["Budget de départ et charges du mois, pour ton projet", "Les aides possibles, avec où aller", "Prévisionnel 12 mois et PDF pour la banque avec Pro"],
        },
        {
          key: "fc",
          kicker: "Prévisionnel 12 mois",
          tag: "Dès Pro",
          tier: 1,
          title: "Le mois où tu deviens rentable",
          sub: "Ton chiffre et tes charges, mois par mois",
          points: ["Ton seuil de rentabilité", "Ce qui change si tu vends plus ou moins", "Ton dossier en PDF pour la banque"],
        },
        {
          key: "spark",
          kicker: "Spark s'en occupe",
          tag: "Dès Élite",
          tier: 2,
          title: "Tu choisis, Spark prépare",
          sub: "Mails, fiches, demandes d'aide, comparatifs",
          points: ["Tu choisis une action, Spark prépare tout", "Tu relis et tu envoies", "Spark le plus puissant pour tes questions difficiles"],
        },
        {
          key: "veille",
          kicker: "Veille",
          tag: "Formule perso · Veille",
          tier: 3,
          title: "Alerté quand un concurrent s'installe",
          sub: "Chaque semaine, par e-mail, sans te connecter",
          points: ["Veille de ta concurrence chaque semaine", "Alertes par e-mail : concurrents, règles, aides", "Support prioritaire sous 48 h ouvrées"],
        },
        {
          key: "vip",
          kicker: "VIP",
          tag: "Formule perso · VIP",
          tier: 4,
          title: "Comment battre chaque concurrent",
          sub: "La stratégie de Spark, concurrent par concurrent",
          points: ["Ta concurrence dans tout le département", "« Comment la battre » pour chaque concurrent", "Les actus officielles dès leur publication"],
        },
      ];

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-secondary" style={{ borderRadius: 999, fontSize: 12.5, ...buttonStyle }}>
        {en ? "What's waiting for you" : "Ce qui t'attend"}
      </button>

      {open && (
        <div className="fs-page" style={{ pointerEvents: "auto" }}>
          <div className="fs-in">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary" style={{ marginBottom: 22 }}>
              {en ? "← Back to my plan" : "← Revenir à mon plan"}
            </button>
            <div className="fs-k">{en ? `Already ready for ${schema.projectTitle}` : `Déjà prêt pour ${schema.projectTitle}`}</div>
            <h1 className="fs-h1">{en ? "What's waiting for you inside" : "Ce qui t'attend à l'intérieur"}</h1>
            <p className="fs-sub">{en ? "Everything is prepared for your project. Tap a card to see what's inside." : "Tout est préparé pour ton projet. Touche une carte pour voir ce qu'elle contient."}</p>

            <div className="fs-grid">
              {cards.map((c) => (
                <button key={c.key} type="button" className="fs-card" onClick={() => setCard(c)}>
                  <div className="fs-top">
                    <span className="fs-k">{c.kicker}</span>
                    <span className="fs-tag" style={{ color: TIER_COLOR[c.tier], borderColor: c.tier ? TIER_COLOR[c.tier] : "var(--border)" }}>
                      {c.tag}
                    </span>
                  </div>
                  <div className="fs-title">{c.title}</div>
                  <div className="fs-s">{c.sub}</div>
                  {c.body}
                </button>
              ))}
            </div>

            <div className="fs-cta">
              <div className="fs-title" style={{ fontSize: 21 }}>{en ? "Unlock your full plan" : "Débloque ton plan complet"}</div>
              <p className="fs-sub" style={{ margin: "4px 0 14px" }}>{en ? "4 days free, no credit card. Your plan is kept as is." : "4 jours gratuits, sans carte bancaire. Ton plan est gardé tel quel."}</p>
              <button type="button" onClick={onUnlock} className="btn-primary" style={{ width: "100%", maxWidth: 380 }}>
                {en ? "Start my free trial" : "Commencer mon essai gratuit"}
              </button>
              <div style={{ marginTop: 10 }}>
                <a href="/pricing" style={{ color: "var(--line)", fontSize: 13 }}>
                  {en ? "Compare plans" : "Comparer les forfaits"}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {card && (
        <div className="fs-veil" style={{ pointerEvents: "auto" }} onClick={() => setCard(null)}>
          <div className="fs-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="fs-k" style={{ color: TIER_COLOR[card.tier] }}>{card.tag}</div>
            <div className="fs-title" style={{ fontSize: 20, margin: "6px 0 10px" }}>{card.kicker}</div>
            <ul className="fs-ul">
              {card.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <button
              type="button"
              className="btn-primary"
              style={{ width: "100%", marginTop: 14 }}
              onClick={() => {
                setCard(null);
                onUnlock();
              }}
            >
              {en ? "Try 4 days free" : "Essayer 4 jours gratuits"}
            </button>
          </div>
        </div>
      )}

      <style>{`
.fs-page{position:fixed;inset:0;z-index:80;background:var(--bg);overflow-y:auto;padding:24px 20px 60px}
.fs-in{max-width:760px;margin:0 auto}
.fs-k{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.fs-h1{font-size:26px;font-weight:700;letter-spacing:-.02em;margin:6px 0}
.fs-sub{font-size:14px;color:var(--text-soft);line-height:1.55}
.fs-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-top:18px}
.fs-card{all:unset;box-sizing:border-box;cursor:pointer;background:var(--panel);border:1px solid var(--border);border-radius:20px;padding:15px;display:flex;flex-direction:column;gap:4px;transition:border-color .2s,transform .2s}
.fs-card:hover{border-color:rgba(var(--line-rgb),.45);transform:translateY(-2px)}
.fs-top{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}
.fs-tag{font-size:10.5px;font-weight:700;border:1px solid var(--border);border-radius:999px;padding:2px 8px;white-space:nowrap}
.fs-title{font-size:16.5px;font-weight:650;letter-spacing:-.01em;color:var(--text)}
.fs-s{font-size:13px;color:var(--muted);line-height:1.45}
.fs-rows{display:grid;gap:6px;margin-top:8px}
.fs-row{display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:7px 10px;border-radius:10px;background:rgba(var(--tint-rgb),.05);color:var(--text-soft)}
.fs-blur{filter:blur(5px);user-select:none}
.fs-cta{margin-top:20px;text-align:center;padding:22px 18px;border-radius:22px;background:linear-gradient(135deg,rgba(var(--line-rgb),.12),rgba(var(--line2-rgb),.12)),var(--panel);border:1px solid rgba(var(--line-rgb),.3)}
.fs-veil{position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.45);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px}
.fs-sheet{width:min(420px,100%);background:var(--panel);border:1px solid var(--border);border-radius:22px;padding:22px}
.fs-ul{list-style:none;display:grid;gap:8px}
.fs-ul li{font-size:14.5px;line-height:1.5;color:var(--text-soft);padding-left:16px;position:relative}
.fs-ul li::before{content:"";position:absolute;left:0;top:9px;width:6px;height:6px;border-radius:50%;background:var(--line)}
@media(max-width:640px){.fs-grid{grid-template-columns:1fr}}
`}</style>
    </>
  );
}
