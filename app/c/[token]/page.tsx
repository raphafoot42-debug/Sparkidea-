import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findSharedConversation } from "@/lib/spark-workspace";
import { SparkMarkdown } from "@/components/SparkMarkdown";
import { AnimatedGrid } from "@/components/AnimatedGrid";

// Page PUBLIQUE : une conversation avec Spark partagée par son auteur
// (« Partager la conversation », dès Pro). Lecture seule, sans compte. Le
// lien ne marche plus dès que l'auteur le désactive.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Conversation partagée · Spark Idea", robots: { index: false, follow: false } };

export default async function SharedConversationPage({ params }: { params: { token: string } }) {
  const conv = await findSharedConversation(params.token);
  if (!conv) notFound();

  return (
    <div style={{ position: "relative", minHeight: "100vh", background: "var(--bg)", padding: "44px 18px 60px" }}>
      <AnimatedGrid intensity="discrete" />
      <div style={{ position: "relative", zIndex: 2, maxWidth: 720, margin: "0 auto" }}>
        <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
          Conversation partagée · lecture seule
        </div>
        <h1 style={{ fontSize: 24, fontWeight: 650, color: "var(--text)", marginBottom: 4 }}>{conv.title}</h1>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 28 }}>Projet : {conv.projectTitle}</div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {conv.messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} style={{ display: "flex", justifyContent: "flex-end" }}>
                <div
                  style={{
                    maxWidth: "82%",
                    padding: "10px 14px",
                    borderRadius: 14,
                    background: "rgba(var(--tint-rgb), 0.07)",
                    color: "var(--text)",
                    lineHeight: 1.55,
                    whiteSpace: "pre-wrap",
                    fontSize: 14,
                  }}
                >
                  {m.text}
                </div>
              </div>
            ) : (
              <div key={i} style={{ display: "flex", gap: 11, color: "var(--text)", lineHeight: 1.65, fontSize: 14 }}>
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 7,
                    flexShrink: 0,
                    marginTop: 2,
                    background: "linear-gradient(135deg, var(--line), var(--line2))",
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <SparkMarkdown text={m.text} />
                </div>
              </div>
            )
          )}
        </div>

        <div className="panel" style={{ marginTop: 40, padding: "18px 20px", textAlign: "center" }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", marginBottom: 6 }}>Toi aussi, tu as un projet ?</div>
          <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>
            Spark Idea analyse ton idée, te prépare un plan et t&apos;accompagne chaque jour avec Spark.
          </p>
          <Link href="/" className="btn-primary" style={{ display: "inline-block", fontSize: 13.5, padding: "9px 18px" }}>
            Analyser mon idée gratuitement →
          </Link>
        </div>
      </div>
    </div>
  );
}
