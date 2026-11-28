import type { Metadata } from "next";
import { LegalLayout } from "@/components/LegalLayout";

export const metadata: Metadata = {
  title: "Cookies — Spark Idea",
};

export default function CookiesPage() {
  return (
    <LegalLayout
      title="Cookies"
      intro="Un cookie est un petit fichier enregistré par ton navigateur. Voici ceux que Spark Idea utilise et pourquoi."
      sections={[
        {
          title: "Cookies indispensables",
          paragraphs: [
            "spark_session : garde ta session ouverte une fois connecté.",
            "spark_admin_session : réservé à l'espace d'administration.",
            "spark_device : identifiant aléatoire de l'appareil, utilisé pour limiter l'analyse gratuite et l'essai gratuit (anti-abus).",
            "Ces cookies sont nécessaires au fonctionnement du service et ne demandent pas de consentement.",
          ],
        },
        {
          title: "Stockage local du navigateur",
          paragraphs: [
            "Ton idée en cours d'analyse et certaines préférences d'affichage sont gardées temporairement dans ton navigateur (stockage de session ou local), pour ne pas perdre ton travail entre deux pages. Rien n'est partagé avec des tiers.",
          ],
        },
        {
          title: "Cookie de parrainage",
          paragraphs: [
            "affitor_click_id : si tu arrives sur Spark Idea par le lien d'un partenaire, ce cookie permet d'attribuer ton inscription à ce partenaire.",
          ],
        },
        {
          title: "Gérer les cookies",
          paragraphs: [
            "Tu peux supprimer ou bloquer les cookies dans les réglages de ton navigateur. Bloquer les cookies indispensables empêche de se connecter.",
          ],
        },
      ]}
    />
  );
}
