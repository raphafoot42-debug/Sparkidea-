"use client";

import { TrialUpsell } from "./TrialUpsell";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  EFFORT_TOKENS,
  domainOfUrl,
  formatTokens,
  minutesLabel,
  sparkCanDo,
  type ActionData,
  type ActionResult,
} from "@/lib/action-types";

// Page Actions (23/12) : les actions du jour en cartes, une fiche façon Apple
// au toucher (étapes, guide complet, liens), « Laisser Spark faire » selon le
// forfait, les trouvailles de Spark et les actions faites, repliées.

export type ActionItem = {
  id: string;
  title: string;
  detail: string;
  track: "marketing" | "technique";
  status: "PENDING" | "DONE" | "FOUND";
  completedAt: string | null;
  data: ActionData | null;
};

type Props = {
  ideaId: string;
  projectTitle: string;
  level: number;
  gift: { label: string } | null;
  foundDue: boolean;
  actions: ActionItem[];
  // Essai gratuit (23/12) : 3 actions tirées du plan, sans IA ; les
  // suivantes apparaissent floutées, avec un forfait.
  trial?: boolean;
  nextLocked?: { title: string; track: "marketing" | "technique" }[];
  language?: string | null;
};

const EMPTY: ActionData = { v: 2, why: "", minutes: 0, steps: [], links: [], ok: "", spark: "", effort: "medium", label: "", result: null };

const TRACK: Record<string, string> = { marketing: "Marketing", technique: "Technique" };
const FOUND_WHEN: Record<number, string> = { 2: "ce mois-ci", 3: "ces 2 semaines", 4: "cette semaine" };
const FOUND_WHEN_EN: Record<number, string> = { 2: "this month", 3: "these 2 weeks", 4: "this week" };

function askSpark(a: ActionItem, en: boolean) {
  const marker = "PROMPT À UTILISER AVEC TON IA :";
  const i = a.detail.indexOf(marker);
  const text = i === -1 ? (en ? `Help me do this action: "${a.title}".` : `Aide-moi à faire cette action : « ${a.title} ».`) : a.detail.slice(i + marker.length).trim().replace(/^"|"$/g, "");
  window.dispatchEvent(new CustomEvent("spark:ask-ai", { detail: text }));
}

function guideParas(detail: string): string[] {
  const marker = "PROMPT À UTILISER AVEC TON IA :";
  const i = detail.indexOf(marker);
  const body = i === -1 ? detail : detail.slice(0, i);
  return body.split(/\n+/).map((p) => p.trim()).filter(Boolean);
}

function whenDone(iso: string | null, en: boolean): string {
  if (!iso) return "";
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return en ? "today" : "aujourd'hui";
  if (days === 1) return en ? "yesterday" : "hier";
  if (days < 7) return en ? `${days} days ago` : `il y a ${days} jours`;
  return d.toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "short" });
}

const Spark = () => (
  <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden>
    <path d="M8 1.5l1.6 4.9 4.9 1.6-4.9 1.6L8 14.5l-1.6-4.9L1.5 8l4.9-1.6z" fill="currentColor" />
  </svg>
);
const Check = () => (
  <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden>
    <path d="M2.5 6.2l2.3 2.3 4.7-5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Ext = () => (
  <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden>
    <path d="M4 2h6v6M10 2L3 9" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
  </svg>
);

export function ActionsClient({ ideaId, projectTitle, level, gift, foundDue, actions: initial, trial = false, nextLocked = [], language }: Props) {
  const en = language === "en";
  const router = useRouter();
  const [actions, setActions] = useState(initial);
  const [filter, setFilter] = useState<"all" | "marketing" | "technique">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [showAllDone, setShowAllDone] = useState(false);
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [giftLeft, setGiftLeft] = useState(!!gift);

  useEffect(() => setActions(initial), [initial]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Les trouvailles de Spark se préparent en arrière-plan quand c'est le moment.
  useEffect(() => {
    if (!foundDue) return;
    fetch("/api/actions/found", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ideaId }) })
      .then((r) => r.json().catch(() => ({})))
      .then((j) => j?.fresh && router.refresh())
      .catch(() => undefined);
  }, [foundDue, ideaId, router]);

  const canSpark = sparkCanDo(level);
  const today = actions.filter((a) => a.status === "PENDING");
  const found = actions.filter((a) => a.status === "FOUND");
  const done = useMemo(
    () => actions.filter((a) => a.status === "DONE").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    [actions]
  );
  const bySpark = actions.filter((a) => a.data?.result).length;
  const giftId = !canSpark && giftLeft ? today.find((a) => !a.data?.result)?.id ?? null : null;
  const open = actions.find((a) => a.id === openId) ?? null;

  function patch(id: string, fn: (a: ActionItem) => ActionItem) {
    setActions((list) => list.map((a) => (a.id === id ? fn(a) : a)));
  }

  function openSheet(id: string) {
    setShowGuide(false);
    setOpenId(id);
  }

  async function post(url: string, body: object) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error || (en ? "Something went wrong." : "Une erreur est survenue."));
    return json;
  }

  async function complete(a: ActionItem) {
    setBusy(a.id);
    try {
      await post("/api/quests/complete", { questId: a.id });
      patch(a.id, (x) => ({ ...x, status: "DONE", completedAt: new Date().toISOString() }));
      setOpenId(null);
      setToast(en ? "Action completed" : "Action terminée");
      router.refresh();
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function setStatus(a: ActionItem, status: "PENDING" | "DISMISSED", message: string) {
    setBusy(a.id);
    try {
      await post("/api/actions/status", { questId: a.id, status });
      if (status === "DISMISSED") setActions((list) => list.filter((x) => x.id !== a.id));
      else patch(a.id, (x) => ({ ...x, status: "PENDING", completedAt: null }));
      setOpenId(null);
      setToast(message);
      router.refresh();
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function letSpark(a: ActionItem) {
    setRunning((s) => new Set(s).add(a.id));
    try {
      const json = (await post("/api/actions/spark", { questId: a.id })) as { result?: ActionResult; busy?: boolean };
      if (json.result) {
        const result = json.result;
        if (result.gift) setGiftLeft(false);
        patch(a.id, (x) => ({
          ...x,
          status: x.status === "FOUND" ? "PENDING" : x.status,
          data: { ...(x.data ?? EMPTY), result },
        }));
        setToast(en ? "Spark is done" : "Spark a terminé");
      }
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setRunning((s) => {
        const n = new Set(s);
        n.delete(a.id);
        return n;
      });
    }
  }

  const tile = (a: ActionItem, isFound: boolean) => {
    const d = a.data;
    return (
      <button key={a.id} className="ac-tile" onClick={() => openSheet(a.id)}>
        <span className="ac-pill">
          {isFound ? <Spark /> : <span className="ac-dot" />}
          {isFound ? d?.label || (en ? "Opportunity" : "Occasion") : TRACK[a.track]}
        </span>
        <span className="ac-tt">{a.title}</span>
        <span className="ac-meta">
          <span>{isFound ? d?.why.split(".")[0] : minutesLabel(d?.minutes ?? 0)}</span>
          {running.has(a.id) ? (
            <span className="ac-pill">
              <span className="ac-spin sm" />
              {en ? "Spark is working" : "Spark travaille"}
            </span>
          ) : d?.result ? (
            <span className="ac-pill">{en ? "Done by Spark" : "Fait par Spark"}</span>
          ) : a.id === giftId && gift ? (
            <span className="ac-pill">
              <Spark />
              {gift.label}
            </span>
          ) : null}
        </span>
      </button>
    );
  };

  const shownToday = today.filter((a) => filter === "all" || a.track === filter);
  const shownDone = showAllDone ? done : done.slice(0, 4);

  return (
    <div className="ac">
      <style>{CSS}</style>
      <div className="ac-eyebrow">{projectTitle}</div>
      <h1 className="ac-h1">{en ? "Your actions" : "Tes actions"}</h1>
      <p className="ac-lead">
        {trial
          ? en
            ? "3 actions from your plan, to get started."
            : "3 actions tirées de ton plan, pour démarrer."
          : canSpark
            ? en
              ? "Spark suggests actions. It can do some of them for you."
              : "Spark te propose des actions. Il peut en faire certaines pour toi."
            : en
              ? "New actions, every day."
              : "De nouvelles actions, chaque jour."}
      </p>

      <div className="ac-stats">
        <div className="ac-stat"><span>{en ? "Done" : "Faites"}</span><b>{done.length}</b></div>
        <div className="ac-stat"><span>{en ? "Today" : "Du jour"}</span><b>{today.length}</b></div>
        {canSpark && <div className="ac-stat"><span>{en ? "By Spark" : "Par Spark"}</span><b>{bySpark}</b></div>}
      </div>

      <div className="ac-h2">
        <b>{en ? "Today's actions" : "Tes actions du jour"}</b>
        <div className="ac-seg">
          {(["all", "marketing", "technique"] as const).map((f) => (
            <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f === "all" ? (en ? "All" : "Tout") : TRACK[f]}
            </button>
          ))}
        </div>
      </div>
      {shownToday.length > 0 || (trial && nextLocked.length > 0) ? (
        <div className="ac-grid">
          {shownToday.map((a) => tile(a, false))}
          {trial &&
            nextLocked
              .filter((n) => filter === "all" || n.track === filter)
              .map((n, i) => (
                <a key={i} href="/pricing" className="ac-tile ac-locked">
                  <span className="ac-pill">
                    <span className="ac-dot" />
                    {TRACK[n.track]}
                  </span>
                  <span className="ac-tt ac-blur" aria-hidden>
                    {n.title}
                  </span>
                  <span className="ac-meta">
                    <span>{en ? "Tomorrow, with Starter" : "Demain, avec Starter"}</span>
                  </span>
                </a>
              ))}
        </div>
      ) : (
        <p className="ac-empty">
          {trial
            ? en
              ? "You've done your trial actions. With a plan, new actions every day."
              : "Tu as fait les actions de ton essai. Avec un forfait, de nouvelles actions chaque jour."
            : en
              ? "Everything's done for today. New actions are coming."
              : "Tout est fait pour aujourd'hui. De nouvelles actions arrivent."}
        </p>
      )}

      {canSpark && found.length > 0 && (
        <>
          <div className="ac-h2">
            <b>{en ? "Spark found this for you" : "Spark a trouvé pour toi"}</b>
            <small>{(en ? FOUND_WHEN_EN : FOUND_WHEN)[level] ?? ""}</small>
          </div>
          <div className="ac-grid">{found.map((a) => tile(a, true))}</div>
        </>
      )}

      {done.length > 0 && (
        <>
          <div className="ac-h2">
            <b>{en ? "Done" : "Faites"}</b>
            <small>{done.length} {en ? (done.length > 1 ? "actions" : "action") : `action${done.length > 1 ? "s" : ""}`}</small>
          </div>
          <div className="ac-list">
            {shownDone.map((a) => (
              <button key={a.id} className="ac-row" onClick={() => openSheet(a.id)}>
                <span className="ac-ck"><Check /></span>
                <span className="ac-rt">{a.title}</span>
                <span className="ac-rd">{whenDone(a.completedAt, en)}</span>
              </button>
            ))}
            {done.length > 4 && (
              <button className="ac-more" onClick={() => setShowAllDone((v) => !v)}>
                {showAllDone ? (en ? "Collapse" : "Réduire") : en ? `See ${done.length - 4} more` : `Voir les ${done.length - 4} autres`}
              </button>
            )}
          </div>
        </>
      )}

      {trial && <TrialUpsell page="actions" />}

      {open && (
        <div className="ac-veil" onClick={(e) => e.target === e.currentTarget && setOpenId(null)}>
          <div className="ac-sheet" role="dialog" aria-label={open.title}>
            <Sheet
              a={open}
              ideaId={ideaId}
              level={level}
              isGift={open.id === giftId}
              giftLabel={gift?.label ?? ""}
              running={running.has(open.id)}
              busy={busy === open.id}
              showGuide={showGuide}
              en={en}
              onGuide={() => setShowGuide((v) => !v)}
              onSpark={() => letSpark(open)}
              onDone={() => complete(open)}
              onTake={() => setStatus(open, "PENDING", en ? "Added to your actions today" : "Ajoutée à tes actions du jour")}
              onUndo={() => setStatus(open, "PENDING", en ? "Put back in your actions" : "Remise dans tes actions")}
              onSkip={() => setStatus(open, "DISMISSED", open.status === "FOUND" ? (en ? "Got it" : "C'est noté") : en ? "Spark suggests something else" : "Spark te propose autre chose")}
              onAsk={() => {
                setOpenId(null);
                askSpark(open, en);
              }}
            />
          </div>
        </div>
      )}

      {toast && <div className="ac-toast">{toast}</div>}
    </div>
  );
}

function Sheet(p: {
  a: ActionItem;
  ideaId: string;
  level: number;
  isGift: boolean;
  giftLabel: string;
  running: boolean;
  busy: boolean;
  showGuide: boolean;
  en: boolean;
  onGuide: () => void;
  onSpark: () => void;
  onDone: () => void;
  onTake: () => void;
  onUndo: () => void;
  onSkip: () => void;
  onAsk: () => void;
}) {
  const { a, level, en } = p;
  const d = a.data;
  const isFound = a.status === "FOUND";
  const isDone = a.status === "DONE";
  const result = d?.result ?? null;
  const paras = guideParas(a.detail);
  const sparkAllowed = (sparkCanDo(level) || p.isGift) && !isDone && !result;

  return (
    <>
      <div className="ac-top">
        <div className="ac-k">
          <span className="ac-pill">
            {isFound ? <Spark /> : <span className="ac-dot" />}
            {isFound ? d?.label || (en ? "Opportunity" : "Occasion") : TRACK[a.track]}
          </span>
          {d?.minutes ? <span>{minutesLabel(d.minutes)}</span> : null}
        </div>
        <h3>{a.title}</h3>
        {d?.why && <p>{d.why}</p>}
      </div>

      <div className="ac-body">
        {result && (
          <section>
            <h4>{en ? "Done by Spark" : "Fait par Spark"}</h4>
            {result.summary && <p className="ac-sum">{result.summary}</p>}
            {result.items.length > 0 && (
              <div className="ac-res">
                {result.items.map((it, i) => {
                  const inner = (
                    <>
                      <span>
                        <b>{it.title}</b>
                        {it.sub && <span>{it.sub}</span>}
                      </span>
                      {it.status ? (
                        <span className={`ac-st ${it.status}`}>{it.status === "yes" ? (en ? "Yes" : "Oui") : en ? "No" : "Non"}</span>
                      ) : it.url ? (
                        <i>{domainOfUrl(it.url)} <Ext /></i>
                      ) : null}
                    </>
                  );
                  return it.url ? (
                    <a key={i} className="ac-link" href={it.url} target="_blank" rel="noopener noreferrer">{inner}</a>
                  ) : (
                    <div key={i} className="ac-link">{inner}</div>
                  );
                })}
              </div>
            )}
            {result.next && <p className="ac-sum">{result.next}</p>}
            <div className="ac-note">
              <Spark />
              <span>{en ? "Added to your analysis." : "Ajouté à ton analyse."}</span>
              <a href={`/dashboard/analyse?idea=${p.ideaId}`}>{en ? "View" : "Voir"}</a>
            </div>
          </section>
        )}

        <section>
          <h4>{en ? "How to do it" : "Comment faire"}</h4>
          {d && d.steps.length > 0 ? (
            <>
              <ol className="ac-steps">
                {d.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              {paras.length > 0 && (
                <>
                  {p.showGuide && (
                    <div className="ac-guide">
                      {paras.map((t, i) => (
                        <p key={i}>{t}</p>
                      ))}
                    </div>
                  )}
                  <button className="ac-toggle" onClick={p.onGuide}>
                    {p.showGuide ? (en ? "Collapse" : "Réduire") : en ? "See the full guide" : "Voir le guide complet"}
                  </button>
                </>
              )}
            </>
          ) : (
            <div className="ac-guide open">
              {paras.map((t, i) => (
                <p key={i}>{t}</p>
              ))}
            </div>
          )}
        </section>

        {d && d.links.length > 0 && (
          <section>
            <h4>{en ? "Where to go" : "Où aller"}</h4>
            {d.links.map((l, i) => (
              <a key={i} className="ac-link" href={l.url} target="_blank" rel="noopener noreferrer">
                <span>
                  <b>{l.name}</b>
                  {l.desc && <span>{l.desc}</span>}
                </span>
                <i>{domainOfUrl(l.url)} <Ext /></i>
              </a>
            ))}
          </section>
        )}

        {d?.ok && (
          <section>
            <h4>{en ? "It's done when" : "C'est fait quand"}</h4>
            <div className="ac-box">{d.ok}</div>
          </section>
        )}
      </div>

      <div className="ac-foot">
        {p.running ? (
          <>
            <div className="ac-b wait">
              <span className="ac-spin" />
              {en ? "Spark is on it…" : "Spark s'en occupe…"}
            </div>
            <div className="ac-cost">{en ? "About 1 minute. You can close this, it keeps going." : "Environ 1 minute. Tu peux fermer, il continue."}</div>
          </>
        ) : isDone ? (
          <div className="ac-btns">
            <button className="ac-b" disabled={p.busy} onClick={p.onUndo}>{en ? "Put back as to-do" : "Remettre à faire"}</button>
            <button className="ac-b" onClick={p.onAsk}>{en ? "Ask Spark" : "Demander à Spark"}</button>
          </div>
        ) : (
          <>
            <div className="ac-btns">
              {sparkAllowed && (
                <button className="ac-b main" onClick={p.onSpark}>{en ? "Let Spark do it" : "Laisser Spark faire"}</button>
              )}
              {isFound ? (
                <button className={`ac-b${sparkAllowed ? "" : " main"}`} disabled={p.busy} onClick={p.onTake}>{en ? "I'll take it" : "Je m'en occupe"}</button>
              ) : (
                <button className={`ac-b${sparkAllowed ? "" : " main"}`} disabled={p.busy} onClick={p.onDone}>{en ? "Done" : "C'est fait"}</button>
              )}
              <button className="ac-b" onClick={p.onAsk}>{en ? "Ask Spark" : "Demander à Spark"}</button>
            </div>
            {sparkAllowed && (
              <div className="ac-cost">
                {p.isGift
                  ? en
                    ? `${p.giftLabel} · doesn't count toward your tokens`
                    : `${p.giftLabel} · ne compte pas dans tes tokens`
                  : en
                    ? `${d?.spark || "Spark does this action for you"} · about ${formatTokens(EFFORT_TOKENS[d?.effort ?? "medium"])} tokens`
                    : `${d?.spark || "Spark fait cette action pour toi"} · environ ${formatTokens(EFFORT_TOKENS[d?.effort ?? "medium"])} tokens`}
              </div>
            )}
            <button className="ac-skip" disabled={p.busy} onClick={p.onSkip}>
              {isFound ? (en ? "Not interested" : "Pas intéressé") : en ? "Not for me, suggest something else" : "Pas pour moi, propose autre chose"}
            </button>
          </>
        )}
      </div>
    </>
  );
}

const CSS = `
.ac{width:100%;max-width:720px;margin:0 auto;color:var(--text)}
.ac button{font-family:inherit;color:inherit;cursor:pointer}
.ac a{color:inherit;text-decoration:none}
.ac-eyebrow{font-size:13px;color:var(--muted)}
.ac-h1{font-size:28px;letter-spacing:-.02em;margin:2px 0 0;font-weight:700}
.ac-lead{font-size:14px;color:var(--muted);margin:4px 0 0}
.ac-stats{display:flex;gap:10px;margin-top:16px}
.ac-stat{flex:1;background:var(--panel);border:1px solid var(--border);border-radius:16px;padding:11px 14px;display:flex;flex-direction:column}
.ac-stat span{font-size:12px;color:var(--muted)}.ac-stat b{font-size:21px;margin-top:2px}
.ac-h2{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:32px 0 10px}
.ac-h2 b{font-size:19px}.ac-h2 small{font-size:13px;color:var(--muted)}
.ac-seg{display:inline-flex;background:rgba(var(--tint-rgb),.06);border-radius:9px;padding:2px}
.ac-seg button{border:none;background:transparent;font-size:13px;font-weight:500;padding:5px 12px;border-radius:7px}
.ac-seg button.on{background:rgba(var(--tint-rgb),.14)}
.ac-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
.ac-locked{text-decoration:none;color:var(--text)}
.ac-blur{filter:blur(5px);user-select:none}
.ac-tile{text-align:left;background:var(--panel);border:1px solid var(--border);border-radius:18px;padding:14px 15px 13px;min-height:122px;display:flex;flex-direction:column;align-items:flex-start;transition:transform .15s,border-color .15s}
.ac-tile:hover{border-color:rgba(var(--tint-rgb),.18)}
.ac-tile:active{transform:scale(.97)}
.ac-tt{font-size:15px;font-weight:600;line-height:1.35;margin-top:7px;flex:1}
.ac-meta{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;margin-top:10px;font-size:12px;color:var(--muted)}
.ac-meta>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ac-pill{display:inline-flex;gap:5px;align-items:center;flex:none;font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:rgba(var(--tint-rgb),.07);color:var(--text-soft,var(--text))}
.ac-dot{width:6px;height:6px;border-radius:50%;background:currentColor}
.ac-empty{font-size:14px;color:var(--muted)}
.ac-list{background:var(--panel);border:1px solid var(--border);border-radius:18px;overflow:hidden}
.ac-row{display:flex;gap:12px;align-items:center;padding:13px 16px;width:100%;background:none;border:none;text-align:left}
.ac-row+.ac-row{border-top:1px solid var(--border)}
.ac-row:hover{background:rgba(var(--tint-rgb),.03)}
.ac-ck{flex:none;width:20px;height:20px;border-radius:50%;background:rgb(var(--success-rgb,52,211,153));color:#05070a;display:flex;align-items:center;justify-content:center}
.ac-rt{flex:1;font-size:14px;color:var(--text-soft,var(--text))}.ac-rd{font-size:12px;color:var(--muted);flex:none}
.ac-more{display:block;width:100%;border:none;border-top:1px solid var(--border);background:none;padding:12px;font-size:13.5px;font-weight:600;color:var(--muted)}
.ac-more:hover{color:var(--text)}
.ac-veil{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;animation:ac-fade .2s ease-out}
.ac-sheet{width:min(560px,100%);max-height:88vh;background:var(--panel);border:1px solid var(--border);border-radius:24px;box-shadow:0 30px 80px rgba(0,0,0,.45);display:flex;flex-direction:column;overflow:hidden;animation:ac-pop .26s cubic-bezier(.2,.9,.3,1.15)}
@keyframes ac-fade{from{opacity:0}}
@keyframes ac-pop{from{transform:scale(.94);opacity:.5}}
.ac-top{padding:22px 22px 4px}
.ac-k{display:flex;gap:8px;align-items:center;font-size:12px;color:var(--muted)}
.ac-top h3{font-size:21px;letter-spacing:-.01em;line-height:1.3;margin:7px 0 0}
.ac-top p{font-size:14.5px;color:var(--text-soft,var(--text));line-height:1.5;margin:6px 0 0}
.ac-body{overflow-y:auto;padding:4px 22px 8px}
.ac-body section{padding:15px 0;border-bottom:1px solid var(--border)}
.ac-body section:last-child{border-bottom:none}
.ac-body h4{font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);font-weight:600;margin:0 0 9px}
.ac-steps{list-style:none;counter-reset:s;margin:0;padding:0}
.ac-steps li{counter-increment:s;display:flex;gap:10px;font-size:14.5px;line-height:1.5;color:var(--text-soft,var(--text));padding:3px 0}
.ac-steps li::before{content:counter(s);flex:none;width:20px;height:20px;border-radius:50%;background:rgba(var(--tint-rgb),.08);font-size:11.5px;font-weight:700;display:flex;align-items:center;justify-content:center;margin-top:1px;color:var(--text)}
.ac-guide{margin-top:10px;font-size:14px;line-height:1.65;color:var(--text-soft,var(--text))}
.ac-guide.open{margin-top:0}
.ac-guide p{margin:0}.ac-guide p+p{margin-top:9px}
.ac-toggle{border:none;background:none;font-size:13.5px;font-weight:600;color:var(--muted);margin-top:8px;padding:0}
.ac-toggle:hover{color:var(--text)}
.ac-link{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--border)}
.ac-body h4+.ac-link,.ac-res .ac-link:first-child{border-top:none;padding-top:2px}
.ac-link>span:first-child{min-width:0}
.ac-link b{display:block;font-size:14px;font-weight:600}
.ac-link span span{display:block;font-size:12.5px;color:var(--muted);margin-top:1px;white-space:pre-line}
.ac-link i{font-style:normal;font-size:12px;color:var(--muted);flex:none;display:inline-flex;gap:4px;align-items:center}
a.ac-link:hover b{text-decoration:underline}
.ac-box{border:1px solid var(--border);background:var(--surface-subtle);border-radius:14px;padding:12px 14px;font-size:14px;color:var(--text-soft,var(--text))}
.ac-res{border-radius:14px;background:var(--surface-subtle);border:1px solid var(--border);padding:10px 14px}
.ac-sum{font-size:14px;line-height:1.55;color:var(--text-soft,var(--text));margin:0 0 10px}
.ac-res+.ac-sum{margin:10px 0 0}
.ac-st{flex:none;font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px}
.ac-st.yes{background:rgba(var(--success-rgb,52,211,153),.15);color:var(--success-text,#6ee7b7)}
.ac-st.no{background:rgba(var(--tint-rgb),.07);color:var(--muted)}
.ac-note{display:flex;gap:7px;align-items:center;font-size:12.5px;color:var(--muted);margin-top:10px}
.ac-note a{margin-left:auto;font-weight:600}
.ac-note a:hover{color:var(--text)}
.ac-foot{padding:14px 22px 18px;border-top:1px solid var(--border)}
.ac-btns{display:flex;gap:8px;flex-wrap:wrap}
.ac-b{flex:1;white-space:nowrap;border:1px solid var(--border);background:rgba(var(--tint-rgb),.06);border-radius:12px;padding:11px;font-size:14.5px;font-weight:600}
.ac-b:hover{background:rgba(var(--tint-rgb),.1)}
.ac-b:disabled{opacity:.5;cursor:default}
.ac-b.main{background:var(--text);color:var(--bg);border-color:var(--text)}
.ac-btns .ac-b.main:first-child{flex-basis:100%}
.ac-b.wait{display:flex;align-items:center;justify-content:center;cursor:default}
.ac-cost{text-align:center;font-size:12px;color:var(--muted);margin-top:8px}
.ac-skip{display:block;margin:10px auto 0;border:none;background:none;font-size:13px;color:var(--muted)}
.ac-skip:hover{color:var(--text)}
.ac-spin{display:inline-block;width:14px;height:14px;border:2px solid rgba(var(--tint-rgb),.2);border-top-color:var(--text);border-radius:50%;animation:ac-r .8s linear infinite;margin-right:8px}
.ac-spin.sm{width:9px;height:9px;border-width:1.5px;margin-right:2px}
@keyframes ac-r{to{transform:rotate(360deg)}}
.ac-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:var(--text);color:var(--bg);padding:9px 16px;border-radius:12px;font-size:13.5px;font-weight:500;z-index:99;max-width:90vw;text-align:center}
@media(max-width:600px){
.ac-veil{align-items:flex-end;padding:0}
.ac-sheet{width:100%;max-height:92vh;border-radius:22px 22px 0 0;animation:ac-up .28s cubic-bezier(.2,.85,.25,1)}
@keyframes ac-up{from{transform:translateY(40px);opacity:.5}}
.ac-grid{grid-template-columns:1fr 1fr}
.ac-tile{min-height:112px;padding:12px}
.ac-tt{font-size:14px}
.ac-h1{font-size:25px}
.ac-h2{flex-wrap:wrap}
}
`;
