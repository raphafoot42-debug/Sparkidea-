import type { Metadata } from "next";
import { LegalLayout } from "@/components/LegalLayout";
import { LEGAL_INFO, contactLine } from "@/lib/legal-info";
import { MAX_IDEAS, PLAN_CATALOG, PLAN_PRICES, AI_TOKEN_LIMITS, formatEuro, tokensPerMonthLabel, type PlanKey } from "@/lib/plan-limits";
import { TRIAL_DURATION_DAYS, TRIAL_MESSAGE_LIMIT } from "@/lib/trial";
import { ANNUAL_REFUND_WINDOW_DAYS } from "@/lib/refund";
import {
  CUSTOM_ANNUAL_PAID_MONTHS,
  CUSTOM_MAX_EUROS,
  CUSTOM_MIN_EUROS,
  customMaxIdeas,
  customTokensPerMonth,
} from "@/lib/custom-plan";

export const metadata: Metadata = {
  title: "Conditions générales de vente — Spark Idea",
};

const ORDER: PlanKey[] = ["STARTER", "PRO", "STUDIO"];

// Les prix et limites affichés ici sont lus dans lib/plan-limits.ts et
// lib/trial.ts : ils restent toujours identiques à ceux de la page /pricing.
function planLines(): string[] {
  return ORDER.map((key) => {
    const plan = PLAN_CATALOG[key];
    const price = PLAN_PRICES[key];
    return `${plan.name} : ${formatEuro(price.monthly)} par mois, ou ${formatEuro(price.yearly)} par an payés en une fois. ${MAX_IDEAS[key]} projet(s) actif(s), ${tokensPerMonthLabel(AI_TOKEN_LIMITS[key])}. Un token est un petit morceau de texte : sont comptés tous les tokens que Spark lit et écrit pour répondre.`;
  });
}

export default function CgvPage() {
  return (
    <LegalLayout
      title="Conditions générales de vente"
      intro={`Les présentes conditions régissent la souscription aux abonnements du service ${LEGAL_INFO.siteName}, édité par ${LEGAL_INFO.editorName}. Toute souscription implique leur acceptation.`}
      sections={[
        {
          title: "1. Le service",
          paragraphs: [
            "Spark Idea aide ses utilisateurs à analyser et structurer un projet de création d'activité : analyse et score du projet, carte mentale, plan d'action, actions quotidiennes, objectifs chiffrés, assistant IA qui connaît le projet, et selon l'offre, export PDF et suivi dans le temps.",
            "Les contenus sont générés en partie par intelligence artificielle. Ils constituent une aide à la décision et non un conseil juridique, fiscal ou financier personnalisé.",
          ],
        },
        {
          title: "2. Offres et prix",
          paragraphs: [
            ...planLines(),
            `Abonnement sur mesure : le client choisit un montant mensuel entier entre ${CUSTOM_MIN_EUROS} et ${CUSTOM_MAX_EUROS} €. Les fonctions incluses, le nombre de projets et de tokens avec Spark dépendent du montant choisi (par exemple ${tokensPerMonthLabel(customTokensPerMonth(CUSTOM_MIN_EUROS))} et ${customMaxIdeas(CUSTOM_MIN_EUROS)} projet à ${CUSTOM_MIN_EUROS} €, ${tokensPerMonthLabel(customTokensPerMonth(CUSTOM_MAX_EUROS))} et ${customMaxIdeas(CUSTOM_MAX_EUROS)} projets à ${CUSTOM_MAX_EUROS} €) ; le détail exact est affiché sur la page Sur mesure avant le paiement. En paiement annuel, le client paie ${CUSTOM_ANNUAL_PAID_MONTHS} mois pour 12.`,
            "Les prix sont indiqués en euros, toutes taxes comprises le cas échéant. Le détail de chaque offre figure sur la page Forfaits au moment de la souscription.",
          ],
        },
        {
          title: "3. Essai gratuit",
          paragraphs: [
            `Un essai gratuit de ${TRIAL_DURATION_DAYS} jours est proposé à l'inscription, sans carte bancaire : 1 projet, un aperçu de chaque espace et ${TRIAL_MESSAGE_LIMIT} messages avec Spark. À la fin de l'essai, l'accès au tableau de bord nécessite un abonnement. Aucun paiement n'est prélevé automatiquement à la fin de l'essai.`,
            "Un seul essai est accordé par appareil, avec une limite par réseau, afin d'éviter les abus.",
          ],
        },
        {
          title: "4. Paiement",
          paragraphs: [
            "Le paiement est effectué par carte bancaire via la plateforme sécurisée Stripe. Spark Idea ne stocke jamais les numéros de carte.",
            "Les abonnements mensuels sont prélevés chaque mois à la date anniversaire de la souscription. Les abonnements annuels sont payés en une seule fois pour douze mois.",
          ],
        },
        {
          title: "5. Durée et résiliation",
          paragraphs: [
            "La résiliation se fait depuis la page Paramètres du tableau de bord, à tout moment. Ses effets (accès, remboursement) dépendent du forfait et, pour l'annuel, de la date de la demande :",
            "Abonnement mensuel : la résiliation prend effet à la fin de la période mensuelle déjà payée. L'abonné conserve l'accès à toutes les fonctionnalités de son forfait jusqu'à cette date, puis aucun nouveau prélèvement n'a lieu. Jusqu'à cette date, il peut annuler la résiliation depuis la page Paramètres.",
            `Abonnement annuel, résilié dans les ${ANNUAL_REFUND_WINDOW_DAYS} jours suivant la souscription : la résiliation prend effet immédiatement, l'accès est coupé dès sa confirmation et le temps non utilisé est remboursé selon l'article 6.`,
            `Abonnement annuel, résilié après ces ${ANNUAL_REFUND_WINDOW_DAYS} jours : la résiliation empêche seulement le renouvellement l'année suivante. L'abonné conserve l'accès jusqu'à la fin de l'année déjà payée, puis aucun nouveau prélèvement n'a lieu. Aucun remboursement n'est dû pour le temps restant.`,
            "Changement de forfait : un abonné mensuel peut souscrire un autre forfait à tout moment ; l'ancien abonnement est alors arrêté automatiquement dès le paiement du nouveau, sans double prélèvement (le reste du mois en cours de l'ancien forfait n'est pas remboursé). Ce changement n'est pas possible pendant une résiliation programmée : l'abonné peut alors annuler la résiliation, ou attendre la fin du mois payé. Un abonné annuel résilie d'abord son abonnement en cours (remboursé selon l'article 6), puis choisit le nouveau.",
          ],
        },
        {
          title: "6. Remboursement",
          paragraphs: [
            "Abonnement mensuel : le mois en cours n'est pas remboursé ; en contrepartie, l'accès est conservé jusqu'à la fin de ce mois.",
            `Abonnement annuel, résilié dans les ${ANNUAL_REFUND_WINDOW_DAYS} jours suivant la souscription : le montant payé est remboursé, déduction faite du plus élevé de ces deux montants : un douzième du montant payé (un mois), ou la part correspondant au temps réellement écoulé depuis le paiement. Le remboursement est effectué sur la carte utilisée, via Stripe.`,
            `Abonnement annuel, résilié après ces ${ANNUAL_REFUND_WINDOW_DAYS} jours : aucun remboursement, en contrepartie de l'accès conservé jusqu'à la fin de l'année payée (voir article 5).`,
          ],
        },
        {
          title: "7. Droit de rétractation",
          paragraphs: [
            "Conformément à l'article L221-28 du Code de la consommation, le droit de rétractation de 14 jours ne s'applique pas à un contenu numérique fourni sur un support immatériel dont l'exécution a commencé avec l'accord préalable exprès du consommateur, qui a renoncé à son droit de rétractation.",
            "En souscrivant, l'utilisateur demande l'accès immédiat au service et reconnaît perdre son droit de rétractation dès cet accès. Cet accord exprès est donné en cochant la case prévue à cet effet avant le paiement ; sa date est conservée. Les règles de remboursement de l'article 6 restent applicables.",
          ],
        },
        {
          title: "8. Responsabilité",
          paragraphs: [
            "Spark Idea est tenu à une obligation de moyens. Les analyses, chiffres et recommandations fournis doivent être vérifiés par l'utilisateur, qui reste seul responsable de ses décisions. Spark Idea ne garantit pas le succès d'un projet.",
          ],
        },
        {
          title: "9. Réclamations et médiation",
          paragraphs: [
            `Pour toute réclamation : ${contactLine()}. Nous répondons dans les meilleurs délais.`,
            `En cas de litige non résolu, le consommateur peut recourir gratuitement au médiateur de la consommation : ${LEGAL_INFO.mediator}. Il peut aussi utiliser la plateforme européenne de règlement en ligne des litiges : https://ec.europa.eu/consumers/odr.`,
          ],
        },
        {
          title: "10. Droit applicable",
          paragraphs: [
            "Les présentes conditions sont soumises au droit français. À défaut d'accord amiable, les tribunaux français sont compétents, dans le respect des règles protectrices du consommateur.",
          ],
        },
      ]}
    />
  );
}
