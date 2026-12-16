import type { ReactNode } from "react";

// Mise en forme des réponses de Spark (titres, listes, gras, italique, code,
// liens), comme sur Claude. Construit des éléments React : aucun HTML venant
// de l'IA n'est injecté dans la page. Les liens ne s'ouvrent que s'ils
// commencent par https://.

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  // Ordre : code `x`, lien [texte](https://…), gras **x**, italique *x* ou _x_.
  const re = /(`[^`\n]+`)|\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)|(\*\*[^*\n]+\*\*)|(\*(?=\S)[^*\n]*?\S\*)|(\b_[^_\n]+_\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyBase}-${i++}`;
    if (m[1]) {
      out.push(
        <code key={key} style={{ fontFamily: "ui-monospace, monospace", fontSize: "0.92em", padding: "1px 5px", borderRadius: 5, background: "rgba(var(--tint-rgb), 0.08)" }}>
          {m[1].slice(1, -1)}
        </code>
      );
    } else if (m[2] && m[3]) {
      out.push(
        <a key={key} href={m[3]} target="_blank" rel="noopener noreferrer" style={{ color: "var(--line)", textDecoration: "underline" }}>
          {m[2]}
        </a>
      );
    } else if (m[4]) {
      out.push(<strong key={key}>{m[4].slice(2, -2)}</strong>);
    } else if (m[5]) {
      out.push(<em key={key}>{m[5].slice(1, -1)}</em>);
    } else if (m[6]) {
      out.push(<em key={key}>{m[6].slice(1, -1)}</em>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { kind: "h"; level: number; text: string }
  | { kind: "p"; lines: string[] }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[]; start: number }
  | { kind: "quote"; lines: string[] }
  | { kind: "hr" };

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", lines: para });
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const t = line.trim();
    if (!t) {
      flush();
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(t);
    if (h) {
      flush();
      blocks.push({ kind: "h", level: h[1].length, text: h[2] });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      flush();
      blocks.push({ kind: "hr" });
      continue;
    }
    const ul = /^[-*•]\s+(.*)$/.exec(t);
    if (ul) {
      flush();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "ul") prev.items.push(ul[1]);
      else blocks.push({ kind: "ul", items: [ul[1]] });
      continue;
    }
    const ol = /^(\d{1,3})[.)]\s+(.*)$/.exec(t);
    if (ol) {
      flush();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "ol") prev.items.push(ol[2]);
      else blocks.push({ kind: "ol", items: [ol[2]], start: Number(ol[1]) || 1 });
      continue;
    }
    const q = /^>\s?(.*)$/.exec(t);
    if (q) {
      flush();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "quote") prev.lines.push(q[1]);
      else blocks.push({ kind: "quote", lines: [q[1]] });
      continue;
    }
    para.push(t);
  }
  flush();
  return blocks;
}

export function SparkMarkdown({ text }: { text: string }) {
  const blocks = parse(text);
  return (
    <div className="spark-md" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {blocks.map((b, i) => {
        const k = `b${i}`;
        switch (b.kind) {
          case "h":
            return (
              <div key={k} style={{ fontWeight: 650, fontSize: b.level <= 2 ? 14.5 : 13.5, marginTop: i === 0 ? 0 : 4 }}>
                {inline(b.text, k)}
              </div>
            );
          case "p":
            return (
              <p key={k} style={{ margin: 0 }}>
                {b.lines.map((l, j) => (
                  <span key={j}>
                    {j > 0 && <br />}
                    {inline(l, `${k}-${j}`)}
                  </span>
                ))}
              </p>
            );
          case "ul":
            return (
              <ul key={k} style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 3 }}>
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, `${k}-${j}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={k} start={b.start} style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 3 }}>
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, `${k}-${j}`)}</li>
                ))}
              </ol>
            );
          case "quote":
            return (
              <div key={k} style={{ borderLeft: "2px solid rgba(var(--line-rgb), 0.5)", paddingLeft: 10, color: "var(--text-soft)" }}>
                {b.lines.map((l, j) => (
                  <div key={j}>{inline(l, `${k}-${j}`)}</div>
                ))}
              </div>
            );
          case "hr":
            return <hr key={k} style={{ border: "none", borderTop: "1px solid var(--border)", margin: "2px 0" }} />;
        }
      })}
    </div>
  );
}

// Texte brut, sans les symboles de mise en forme (pour copier, lire à voix
// haute ou partager).
export function plainText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^[-*•]\s+/gm, "• ")
    .replace(/(^|[^*])\*(?=\S)([^*\n]*?\S)\*/g, "$1$2")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g, "$1 ($2)")
    .replace(/^>\s?/gm, "")
    .trim();
}
