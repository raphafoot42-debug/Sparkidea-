import Link from "next/link";
import { BrandMark } from "@/components/BrandLogo";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100vh",
        background: "var(--bg)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div className="panel" style={{ maxWidth: 420, width: "100%", padding: "32px 28px", textAlign: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600  }}>
          <BrandMark size={22} />
          Spark Idea
        </div>
        <div style={{ fontSize: 44, fontWeight: 700, margin: "14px 0 6px" }}>404</div>
        <h1 style={{ fontSize: 17, fontWeight: 600, marginBottom: 8 }}>Cette page n&apos;existe pas</h1>
        <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: 22 }}>
          Le lien est peut-être incomplet, ou la page a été déplacée.
        </p>
        <Link href="/" className="btn-primary" style={{ display: "inline-block" }}>
          Retour à l&apos;accueil
        </Link>
      </div>
    </main>
  );
}
