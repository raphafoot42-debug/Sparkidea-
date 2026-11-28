import type { Metadata } from "next";
import { LegalLayout } from "@/components/LegalLayout";
import { LEGAL_INFO, contactLine } from "@/lib/legal-info";

export const metadata: Metadata = {
  title: "Politique de confidentialité — Spark Idea",
};

export default function ConfidentialitePage() {
  return (
    <LegalLayout
      title="Politique de confidentialité"
      intro={`Cette page explique quelles données personnelles ${LEGAL_INFO.siteName} collecte, pourquoi, combien de temps, et comment exercer tes droits, conformément au Règlement général sur la protection des données (RGPD).`}
      sections={[
        {
          title: "Responsable du traitement",
          paragraphs: [`${LEGAL_INFO.editorName}, ${LEGAL_INFO.address}. Contact : ${contactLine()}.`],
        },
        {
          title: "Données collectées",
          paragraphs: [
            "Compte : adresse email, prénom (facultatif), mot de passe (jamais stocké en clair : seule une empreinte chiffrée est conservée), préférences d'affichage.",
            "Projet : description de ton idée, réponses aux questions, analyses générées, quêtes, objectifs, suivis et conversations avec l'IA personnelle.",
            "Abonnement : forfait, statut et identifiants Stripe. Les données de carte bancaire sont traitées uniquement par Stripe et ne sont jamais stockées par Spark Idea.",
            "Sécurité et anti-abus : un identifiant d'appareil aléatoire et une empreinte non réversible de l'adresse IP, utilisés pour limiter les essais gratuits et protéger le service.",
          ],
        },
        {
          title: "Pourquoi ces données sont utilisées",
          paragraphs: [
            "Fournir le service (exécution du contrat) : créer ton compte, analyser ton projet, générer ton plan et tes quêtes, faire fonctionner l'IA personnelle.",
            "Gérer les paiements et la facturation (exécution du contrat et obligations légales).",
            "Prévenir les abus et sécuriser le service (intérêt légitime).",
            "T'envoyer des emails liés à ton compte (réinitialisation du mot de passe) et, si tu l'acceptes, des rappels sur ton projet.",
          ],
        },
        {
          title: "Durée de conservation",
          paragraphs: [
            "Les données du compte et des projets sont conservées tant que le compte existe, puis supprimées dans un délai de 3 ans après la dernière activité, sauf obligation légale contraire (par exemple, les données de facturation sont conservées 10 ans).",
          ],
        },
        {
          title: "Prestataires (sous-traitants)",
          paragraphs: [
            "Vercel (hébergement du site), Supabase (base de données), Stripe (paiement), Anthropic (génération des analyses et réponses de l'IA), ainsi que le prestataire d'envoi d'emails.",
            "Certains de ces prestataires sont situés aux États-Unis. Les transferts sont encadrés par les garanties prévues par le RGPD (clauses contractuelles types de la Commission européenne ou cadre de protection des données UE–États-Unis).",
            "Le contenu de ton projet est transmis à Anthropic uniquement pour générer tes analyses et réponses.",
          ],
        },
        {
          title: "Tes droits",
          paragraphs: [
            "Tu disposes d'un droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité de tes données, ainsi que du droit de définir des directives sur leur sort après ton décès.",
            `Pour les exercer : ${contactLine()}. Une réponse t'est apportée dans un délai d'un mois.`,
            "Tu peux aussi introduire une réclamation auprès de la CNIL (www.cnil.fr).",
          ],
        },
        {
          title: "Sécurité",
          paragraphs: [
            "Les mots de passe sont chiffrés, les connexions sont protégées (HTTPS), les sessions sont signées et l'accès aux projets est vérifié à chaque requête.",
          ],
        },
      ]}
    />
  );
}
