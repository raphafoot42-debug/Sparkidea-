"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import type { MarketScan } from "@/lib/market-types";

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
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<Card | null>(null);

  const nodes = schema.nodes as Node[];
  const steps = nodes.reduce((n, x) => n + (x.lockedSteps ?? 0), 0);
  const links = nodes.reduce((n, x) => n + (x.lockedLinks ?? 0), 0);
  const firstTodo = nodes.find((n) => n.type === "todo") ?? nodes[0];
  const group = market?.groups?.[0];
  const names = group?.items?.slice(0, 3) ?? [];

  const cards: Card[] = [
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
        Ce qui t&apos;attend
      </button>

      {open && (
        <div className="fs-page" style={{ pointerEvents: "auto" }}>
          <div className="fs-in">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary" style={{ marginBottom: 22 }}>
              ← Revenir à mon plan
            </button>
            <div className="fs-k">Déjà prêt pour {schema.projectTitle}</div>
            <h1 className="fs-h1">Ce qui t&apos;attend à l&apos;intérieur</h1>
            <p className="fs-sub">Tout est préparé pour ton projet. Touche une carte pour voir ce qu&apos;elle contient.</p>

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
              <div className="fs-title" style={{ fontSize: 21 }}>Débloque ton plan complet</div>
              <p className="fs-sub" style={{ margin: "4px 0 14px" }}>4 jours gratuits, sans carte bancaire. Ton plan est gardé tel quel.</p>
              <button type="button" onClick={onUnlock} className="btn-primary" style={{ width: "100%", maxWidth: 380 }}>
                Commencer mon essai gratuit
              </button>
              <div style={{ marginTop: 10 }}>
                <a href="/pricing" style={{ color: "var(--line)", fontSize: 13 }}>
                  Comparer les forfaits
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
              Essayer 4 jours gratuits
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
