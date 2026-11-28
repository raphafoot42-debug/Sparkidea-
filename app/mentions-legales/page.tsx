import type { Metadata } from "next";
import { LegalLayout } from "@/components/LegalLayout";
import { LEGAL_INFO, contactLine } from "@/lib/legal-info";

export const metadata: Metadata = {
  title: "Mentions légales — Spark Idea",
};

export default function MentionsLegalesPage() {
  return (
    <LegalLayout
      title="Mentions légales"
      intro="Conformément aux articles 6-III et 19 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique, voici les informations relatives à l'éditeur et à l'hébergeur du site."
      sections={[
        {
          title: "Éditeur du site",
          paragraphs: [
            `${LEGAL_INFO.siteName} (${LEGAL_INFO.siteUrl}) est édité par : ${LEGAL_INFO.editorName}.`,
            `Statut : ${LEGAL_INFO.legalStatus}.`,
            `SIRET : ${LEGAL_INFO.siret}.`,
            `Adresse : ${LEGAL_INFO.address}.`,
            `TVA : ${LEGAL_INFO.vatNumber}.`,
            `Contact : ${contactLine()}.`,
          ],
        },
        {
          title: "Directeur de la publication",
          paragraphs: [LEGAL_INFO.publicationDirector + "."],
        },
        {
          title: "Hébergement",
          paragraphs: [
            `Le site est hébergé par ${LEGAL_INFO.host.name}, ${LEGAL_INFO.host.address} (${LEGAL_INFO.host.website}).`,
          ],
        },
        {
          title: "Propriété intellectuelle",
          paragraphs: [
            "L'ensemble des éléments du site (textes, interface, logo, code) est protégé par le droit de la propriété intellectuelle. Toute reproduction ou réutilisation sans autorisation écrite de l'éditeur est interdite.",
            "Les analyses, plans et documents générés pour un utilisateur à partir de son projet lui sont destinés : il peut les utiliser librement pour son propre projet.",
          ],
        },
        {
          title: "Responsabilité",
          paragraphs: [
            "Spark Idea fournit des analyses et des recommandations générées en partie par intelligence artificielle, à titre d'aide à la décision. Elles ne constituent ni un conseil juridique, ni un conseil fiscal, ni un conseil en investissement, et ne garantissent pas le succès d'un projet.",
            "Avant toute décision importante (signature d'un bail, emprunt, choix d'un statut, embauche), l'utilisateur doit vérifier les informations et consulter un professionnel qualifié.",
          ],
        },
        {
          title: "Données personnelles et cookies",
          paragraphs: [
            "Le traitement des données personnelles est décrit dans la page Confidentialité, et l'utilisation des cookies dans la page Cookies.",
          ],
        },
      ]}
    />
  );
}
