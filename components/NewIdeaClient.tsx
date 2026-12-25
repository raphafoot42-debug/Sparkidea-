"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function NewIdeaClient({ language }: { language?: string | null } = {}) {
  const en = language === "en";
  const router = useRouter();
  const [idea, setIdea] = useState("");
  const [loading, setLoading] = useState(false); 
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const send = (replaceOldest: boolean) =>
      fetch("/api/ideas/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea, replaceOldest }),
      }).catch(() => null);

    let res = await send(false);
    let data = res ? await res.json().catch(() => ({})) : {};

    // Forfait au maximum de projets : on demande confirmation avant de
    // remplacer le plus ancien (rien n'est supprimé sans son accord).
    if (res && res.status === 409 && data.needsReplace) {
      if (!window.confirm(`${data.error}\n\n${en ? "Continue?" : "Continuer ?"}`)) {
        setLoading(false);
        return;
      }
      res = await send(true);
      data = res ? await res.json().catch(() => ({})) : {};
    }

    if (!res || !res.ok) {
      setError(data.error ?? (en ? "Can't reach the server, try again in a moment." : "Impossible de contacter le serveur, réessaie dans un instant."));
      setLoading(false);
      return;
    }

    router.push(`/dashboard?idea=${data.ideaId}`);
  }

  return (
    <div style={{ width: "100%", maxWidth: 480 }}>
      <h1 style={{ fontSize: 18, fontWeight: 600, marginBottom: 6 }}>{en ? "New project" : "Nouveau projet"}</h1>
      <p style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 22 }}>
        {en ? "Describe your idea in a sentence or two, Spark fills in the schema." : "Décris ton idée en une ou deux phrases, Spark remplit le schéma."}
      </p>

      <form onSubmit={handleSubmit} className="panel" style={{ padding: "22px 20px" }}>
        <textarea
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          required
          minLength={6}
          maxLength={500}
          rows={4}
          className="field-input"
          placeholder={en ? "E.g.: an app that helps tradespeople quote jobs in 2 minutes on site." : "Ex : une appli qui aide les artisans à faire leurs devis en 2 minutes depuis le chantier."}
          style={{ resize: "vertical", fontFamily: "inherit" }}
        />

        {error && <div className="error-text" style={{ marginTop: 10 }}>{error}</div>}

        <button type="submit" disabled={loading} className="btn-primary" style={{ width: "100%", marginTop: 16 }}>
          {loading ? (en ? "Analyzing..." : "Analyse en cours...") : en ? "Analyze →" : "Analyser →"}
        </button>
      </form>
    </div>
  );
}
