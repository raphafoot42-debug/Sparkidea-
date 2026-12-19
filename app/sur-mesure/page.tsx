import type { Metadata } from "next";
import Link from "next/link";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { CustomPlanBuilder } from "@/components/CustomPlanBuilder";

export const metadata: Metadata = {
  title: "Compose ton abonnement — Spark Idea",
  description: "Choisis le montant que tu veux investir chaque mois et vois tout de suite ce que Spark Idea met en place pour ton projet.",
};

export default function SurMesurePage() {
  return (
    <div
      style={{
        position: "relative",
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "56px 20px 40px",
      }}
    >
      <AnimatedGrid intensity="discrete" />

      <div style={{ position: "relative", zIndex: 2, textAlign: "center", maxWidth: 640, marginBottom: 30 }}>
        {/* Retour à la page d'accueil, à la section des forfaits (19/12) :
            avant, on tombait sur la page /pricing seule. */}
        <Link href="/#tarifs" style={{ fontSize: 13, color: "var(--muted)" }}>
          ← Revenir aux forfaits
        </Link>
        <h1 style={{ fontSize: 30, fontWeight: 700, margin: "16px 0 10px" }}>Compose ton abonnement</h1>
        <p style={{ fontSize: 14.5, color: "var(--muted)", lineHeight: 1.65 }}>
          Choisis ce que tu veux investir chaque mois dans ton projet. Tu vois tout de suite ce que Spark Idea met en
          place pour toi : ton palier, Spark, tes projets, et ce qu&apos;il y a en plus à chaque palier.
        </p>
      </div>

      <div style={{ position: "relative", zIndex: 2, width: "100%", display: "flex", justifyContent: "center" }}>
        <CustomPlanBuilder />
      </div>
    </div>
  );
}
