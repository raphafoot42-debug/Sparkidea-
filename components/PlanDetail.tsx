"use client";

import { OFFICIAL_LINKS, resolveLinks } from "@/lib/official-links";

// Affichage soigné d'une fiche du plan (décidé le 07/12 : « au propre, comme
// si tu devais le vendre »). Le détail écrit par l'IA (« intro 1) … 2) … »)
// devient une introduction puis des étapes numérotées, au lieu d'un seul
// bloc de texte.

function splitSteps(detail: string): { intro: string; steps: string[] } {
  const text = detail.trim();
  const re = /(?:^|\s)(\d{1,2})\)\s/g;
  const marks: { index: number; start: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    marks.push({ index: m.index, start: m.index + m[0].length });
  }
  if (marks.length < 2) return { intro: text, steps: [] };
  const intro = text.slice(0, marks[0].index).trim();
  const steps = marks.map((mk, i) => text.slice(mk.start, i + 1 < marks.length ? marks[i + 1].index : undefined).trim()).filter(Boolean);
  return { intro, steps };
}

export function DetailSteps({ detail }: { detail: string }) {
  const { intro, steps } = splitSteps(detail);
  if (steps.length === 0) {
    return <p style={{ fontSize: 15, lineHeight: 1.8, color: "var(--text-soft)", whiteSpace: "pre-line" }}>{detail}</p>;
  }
  return (
    <div>
      {intro && <p style={{ fontSize: 15, lineHeight: 1.75, color: "var(--text-soft)", marginBottom: 14 }}>{intro}</p>}
      <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {steps.map((s, i) => (
          <li key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <span
              style={{
                flexShrink: 0,
                width: 24,
                height: 24,
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 12,
                fontWeight: 700,
                color: "var(--on-accent)",
                background: "linear-gradient(135deg, var(--line), var(--line2))",
                marginTop: 1,
              }}
            >
              {i + 1}
            </span>
            <span style={{ fontSize: 14.5, lineHeight: 1.7, color: "var(--text-soft)" }}>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// Liens officiels de la fiche (liste vérifiée, lib/official-links.ts).
export function OfficialLinksList({ ids }: { ids?: string[] }) {
  const links = resolveLinks(ids);
  if (links.length === 0) return null;
  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
        Liens officiels utiles
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {links.map((l) => (
          <a
            key={l.url}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              padding: "11px 14px",
              borderRadius: 12,
              border: "1px solid var(--border)",
              background: "rgba(var(--tint-rgb), 0.03)",
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: "var(--text-soft)" }}>{l.label}</span>
              <span style={{ display: "block", fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                {l.source} · {hostOf(l.url)}
              </span>
            </span>
            <span aria-hidden style={{ fontSize: 15, color: "var(--line)", flexShrink: 0 }}>↗</span>
          </a>
        ))}
      </div>
    </div>
  );
}

// Plan gratuit : les liens existent mais restent verrouillés.
export function LockedLinksNote({ count }: { count?: number }) {
  if (!count || count <= 0) return null;
  return (
    <div
      style={{
        marginTop: 16,
        padding: "12px 14px",
        borderRadius: 12,
        background: "rgba(var(--tint-rgb), 0.03)",
        borderLeft: "3px solid var(--line)",
      }}
    >
      <div style={{ fontSize: 11, color: "var(--line)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>
        🔒 Liens officiels
      </div>
      <div style={{ fontSize: 14, lineHeight: 1.6, color: "var(--muted)" }}>
        {count > 1 ? `${count} pages officielles choisies pour cette étape t'attendent` : "Une page officielle choisie pour cette étape t'attend"} dans ton plan complet.
      </div>
    </div>
  );
}

// Texte de l'IA (chat du tableau de bord) : retours à la ligne gardés, et
// adresses rendues cliquables UNIQUEMENT si elles sont dans la liste
// officielle vérifiée (une adresse inventée reste du texte simple).
const KNOWN_URLS = new Set(Object.values(OFFICIAL_LINKS).map((l) => l.url));

export function RichText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)»"]+)/g);
  return (
    <span style={{ whiteSpace: "pre-line" }}>
      {parts.map((p, i) => {
        const url = p.replace(/[.,;:!?]+$/, "");
        if (i % 2 === 1 && KNOWN_URLS.has(url)) {
          const rest = p.slice(url.length);
          return (
            <span key={i}>
              <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--line)", textDecoration: "underline" }}>
                {OFFICIAL_LINKS_BY_URL.get(url) ?? url}
              </a>
              {rest}
            </span>
          );
        }
        return <span key={i}>{p}</span>;
      })}
    </span>
  );
}

const OFFICIAL_LINKS_BY_URL = new Map(Object.values(OFFICIAL_LINKS).map((l) => [l.url, `${l.label} ↗`]));
