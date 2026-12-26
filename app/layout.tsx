import type { Metadata, Viewport } from "next";
import "./globals.css";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { AffitorTracker } from "@/components/AffitorTracker";
import { CookieConsent } from "@/components/CookieConsent";
import { Footer } from "@/components/Footer";
import { ScrollFab } from "@/components/ScrollFab";
import { LangProvider } from "@/components/LangProvider";
import { SITE_LANG_COOKIE, toSiteLang } from "@/lib/site-lang";
import { LEGAL_INFO } from "@/lib/legal-info";

// Adresse du site pour les liens absolus de l'aperçu. Filet de sécurité : si
// la variable d'environnement est mal écrite (sans https://), on garde
// l'adresse connue au lieu de faire planter toutes les pages.
function siteBase(): URL {
  try {
    return new URL(LEGAL_INFO.siteUrl);
  } catch {
    return new URL("https://spark-idea-two.vercel.app");
  }
}

// Titre de l'onglet dans la langue choisie (bouton FR / EN), et l'aperçu
// affiché quand on partage un lien du site (WhatsApp, SMS, réseaux) :
// titre, phrase et logo (24/12 : avant, aucun aperçu).
export async function generateMetadata(): Promise<Metadata> {
  const en = toSiteLang(cookies().get(SITE_LANG_COOKIE)?.value) === "en";
  const title = en ? "Spark Idea — Your idea, your future" : "Spark Idea — Ton idée, ta destinée";
  const description = en
    ? "Describe your business idea and get a precise plan to launch it in France."
    : "Décris ton idée de projet, obtiens un plan précis pour la lancer.";
  const image = { url: "/brand/logo-dark.jpg", width: 512, height: 512, alt: "Spark Idea" };
  return {
    metadataBase: siteBase(),
    title,
    description,
    manifest: "/manifest.webmanifest",
    // Installable comme une application (écran d'accueil du téléphone,
    // bureau PC/Mac) : ouverture en plein écran, sans barre de navigateur.
    appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Spark Idea" },
    openGraph: {
      type: "website",
      siteName: "Spark Idea",
      locale: en ? "en_US" : "fr_FR",
      title,
      description,
      images: [image],
    },
    twitter: { card: "summary", title, description, images: [image.url] },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const deviceTheme = cookies().get("spark_theme")?.value;
  const user = deviceTheme ? null : await getCurrentUser().catch(() => null);
  const theme = deviceTheme === "light" || deviceTheme === "dark" ? deviceTheme : user?.theme === "light" ? "light" : "dark";
  return { themeColor: theme === "light" ? "#f4f5f7" : "#030407" };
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
        {/* Police d'icônes Tabler — utilisée sur les nœuds du schéma (MindMap.tsx).
            Version figée (24/12) : « latest » pouvait changer les icônes du jour au lendemain. */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.61.0/dist/tabler-icons.min.css"
        />
      </head>
      <body>
        <AffitorTracker />
        <LangProvider lang={lang}>
          {children}
          <Footer />
          <ScrollFab />
          <CookieConsent />
        </LangProvider>
      </body>
    </html>
  );
}
