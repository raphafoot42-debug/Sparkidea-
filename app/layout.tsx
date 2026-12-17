import type { Metadata } from "next";
import "./globals.css";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { AffitorTracker } from "@/components/AffitorTracker";
import { Footer } from "@/components/Footer";
import { ScrollFab } from "@/components/ScrollFab";
import { LangProvider } from "@/components/LangProvider";
import { SITE_LANG_COOKIE, toSiteLang } from "@/lib/site-lang";

// Titre de l'onglet dans la langue choisie (bouton FR / EN).
export async function generateMetadata(): Promise<Metadata> {
  const en = toSiteLang(cookies().get(SITE_LANG_COOKIE)?.value) === "en";
  return en
    ? {
        title: "Spark Idea — Your idea, your future",
        description: "Describe your business idea and get a precise plan to launch it in France.",
      }
    : {
        title: "Spark Idea — Ton idée, ta destinée",
        description: "Décris ton idée de projet, obtiens un plan précis pour la lancer.",
      };
}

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

  // Langue des pages publiques (bouton FR / EN), mémorisée sur l'appareil.
  const lang = toSiteLang(cookies().get(SITE_LANG_COOKIE)?.value);

  return (
    <html lang={lang} data-theme={theme}>
      <head>
        {/* Police d'icônes Tabler — utilisée sur les nœuds du schéma (MindMap.tsx) */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/dist/tabler-icons.min.css"
        />
      </head>
      <body>
        <AffitorTracker />
        <LangProvider lang={lang}>
          {children}
          <Footer />
          <ScrollFab />
        </LangProvider>
      </body>
    </html>
  );
}
