import type { Metadata } from "next";
import "./globals.css";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { AffitorTracker } from "@/components/AffitorTracker";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "Spark Idea — Ton idée, ta destinée",
  description: 
    "Décris ton idée de projet, obtiens un plan précis pour la lancer.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Thème lu ici (côté serveur) pour éviter le flash "sombre puis clair" au
  // chargement — appliqué directement sur <html> avant le premier rendu.
  // Priorité au choix fait sur CET appareil (cookie posé depuis Paramètres) :
  // il reste même après déconnexion ou si la base répond lentement. Sinon,
  // le thème enregistré sur le compte.
  const deviceTheme = cookies().get("spark_theme")?.value;
  const user = deviceTheme ? null : await getCurrentUser().catch(() => null);
  const theme =
    deviceTheme === "light" || deviceTheme === "dark"
      ? deviceTheme
      : user?.theme === "light"
        ? "light"
        : "dark";

  return (
    <html lang="fr" data-theme={theme}>
      <head>
        {/* Police d'icônes Tabler — utilisée sur les nœuds du schéma (MindMap.tsx) */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/dist/tabler-icons.min.css"
        />
      </head>
      <body>
        <AffitorTracker />
        {children}
        <Footer />
      </body>
    </html>
  );
}
