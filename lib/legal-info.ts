// Informations légales de l'éditeur du site, affichées dans les mentions
// légales, les CGV, la politique de confidentialité et la page contact.
// Source unique : modifier uniquement ce fichier si une information change.
//
// ⚠️ AVANT D'ENCAISSER OU DE FAIRE DE LA PUBLICITÉ : remplacer chaque valeur
// PENDING par la vraie information (nom ou raison sociale, statut, SIRET,
// adresse, TVA, médiateur de la consommation), puis faire relire les pages
// légales par un juriste. Ces textes sont un modèle de départ.

const PENDING = "en cours d'enregistrement";

export const LEGAL_INFO = {
  siteName: "Spark Idea",
  siteUrl: process.env.NEXT_PUBLIC_BASE_URL || "https://spark-idea-two.vercel.app",
  editorName: "Spark Idea",
  legalStatus: PENDING,
  siret: PENDING,
  address: PENDING,
  vatNumber: PENDING,
  publicationDirector: "Le fondateur de Spark Idea",
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "",
  host: {
    name: "Vercel Inc.",
    address: "440 N Barranca Ave #4133, Covina, CA 91723, États-Unis",
    website: "https://vercel.com",
  },
  mediator: "médiateur " + PENDING,
  lastUpdate: "28 novembre 2026",
} as const;

// Vrai tant que le SIRET n'est pas renseigné ci-dessus : sert à bloquer les
// paiements réels (lib/stripe.ts) tant que l'entreprise n'est pas immatriculée.
export function isLegalIdentityPending(): boolean {
  return LEGAL_INFO.siret === PENDING;
}

export function contactLine(): string {
  return LEGAL_INFO.contactEmail
    ? LEGAL_INFO.contactEmail
    : "via la page Contact du site";
}

// N'affiche l'adresse que si l'immatriculation est faite : tant qu'elle est
// en cours, on ne montre rien plutôt qu'une mention "en cours" visible.
export function responsiblePartyLine(): string {
  return isLegalIdentityPending() ? LEGAL_INFO.editorName : `${LEGAL_INFO.editorName}, ${LEGAL_INFO.address}`;
}
