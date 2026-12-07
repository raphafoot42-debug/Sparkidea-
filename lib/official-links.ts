// Liens officiels utiles, affichés sur les fiches du plan (« Liens utiles »).
// Décidé le 07/12 : les exemples et ressources d'une fiche doivent mener vers
// de vrais sites, selon le projet. Pour ne JAMAIS afficher un lien inventé ou
// mort, l'IA ne choisit que des identifiants dans cette liste ; chaque page a
// été vérifiée à la main (titre officiel relevé le 07/12/2026).
// Fichier PUR (aucun accès réseau ni base) : serveur ET affichage.

export type OfficialLink = { label: string; url: string; source: string };

const SP = "https://entreprendre.service-public.gouv.fr/vosdroits/";
const SPE = "Service Public Entreprendre";

export const OFFICIAL_LINKS: Record<string, OfficialLink> = {
  // Statut et formalités
  "micro-entreprise": { label: "Devenir micro-entrepreneur", url: SP + "F23961", source: SPE },
  "statut-juridique": { label: "Choisir la forme juridique de ton entreprise", url: SP + "F23844", source: SPE },
  "guichet-formalites": { label: "Guichet unique des formalités d'entreprise", url: "https://formalites.entreprises.gouv.fr/", source: "INPI — Guichet unique" },
  "cout-creation-ei": { label: "Coût des formalités de création (entreprise individuelle)", url: SP + "F23282", source: SPE },
  "cout-creation-societe": { label: "Coût des formalités de création d'une société", url: SP + "F37688", source: SPE },
  "activite-reglementee": { label: "Vérifier si ton activité est réglementée", url: SP + "F35897", source: SPE },
  "qualite-artisan": { label: "Obtenir la qualité d'artisan", url: SP + "F23887", source: SPE },
  domiciliation: { label: "Domicilier ton entreprise", url: SP + "F2160", source: SPE },
  "compte-bancaire-micro": { label: "Compte bancaire du micro-entrepreneur", url: SP + "F35991", source: SPE },
  "assurance-micro": { label: "Assurances du micro-entrepreneur", url: SP + "F23667", source: SPE },
  "portail-autoentrepreneur": { label: "Portail officiel de l'auto-entrepreneur", url: "https://www.autoentrepreneur.urssaf.fr/", source: "Urssaf" },
  // Situation personnelle (cumul)
  "cumul-salarie": { label: "Cumuler salarié et micro-entrepreneur", url: SP + "F23264", source: SPE },
  "cumul-agent-public": { label: "Cumuler agent public et micro-entrepreneur", url: SP + "F36610", source: SPE },
  "cumul-etudiant": { label: "Cumuler étudiant et micro-entrepreneur", url: SP + "F36612", source: SPE },
  "cumul-retraite": { label: "Retraité et micro-entrepreneur : règles de cumul", url: SP + "F36611", source: SPE },
  "chomage-creation": { label: "Créer en gardant tes allocations chômage", url: SP + "F36613", source: SPE },
  // Aides et financement
  acre: { label: "Acre : aide à la création d'entreprise", url: SP + "F11677", source: SPE },
  arce: { label: "Arce : ton chômage versé en capital", url: SP + "F15252", source: SPE },
  financements: { label: "Trouver des financements pour créer", url: SP + "F35930", source: SPE },
  "initiative-france": { label: "Prêt d'honneur (Initiative France)", url: "https://www.initiative-france.fr/", source: "Initiative France" },
  "france-active": { label: "Financement et garanties (France Active)", url: "https://www.franceactive.org/", source: "France Active" },
  "bpifrance-creation": { label: "Guides de la création d'entreprise", url: "https://bpifrance-creation.fr/", source: "Bpifrance Création" },
  accompagnement: { label: "Se faire accompagner pour créer", url: SP + "F35939", source: SPE },
  incubateur: { label: "Tester ton projet en incubateur", url: SP + "F37878", source: SPE },
  couveuse: { label: "Tester ton projet en couveuse", url: SP + "F37877", source: SPE },
  cae: { label: "Tester ton activité en coopérative (CAE)", url: SP + "F37875", source: SPE },
  // Préparer le projet
  "business-plan": { label: "Concevoir ton business plan", url: SP + "F35965", source: SPE },
  "etude-marche": { label: "Faire ton étude de marché", url: SP + "F35958", source: SPE },
  "nom-marque": { label: "Nom commercial, marque, logo, nom de domaine", url: SP + "F35990", source: SPE },
  "proteger-idee": { label: "Protéger ton idée et ton produit", url: SP + "F35972", source: SPE },
  "annuaire-entreprises": { label: "Annuaire officiel des entreprises", url: "https://annuaire-entreprises.data.gouv.fr/", source: "data.gouv.fr" },
  insee: { label: "Statistiques officielles (Insee)", url: "https://www.insee.fr/fr/accueil", source: "Insee" },
  // Vente en ligne
  "e-commerce": { label: "Commerce en ligne : les règles à respecter", url: SP + "F23455", source: SPE },
  "mentions-site": { label: "Mentions obligatoires sur ton site", url: SP + "F37351", source: SPE },
  cgv: { label: "Conditions générales de vente (CGV)", url: SP + "F33527", source: SPE },
  cookies: { label: "Cookies et traceurs sur ton site", url: SP + "F31228", source: SPE },
  rgpd: { label: "Protection des données personnelles (RGPD)", url: SP + "F24270", source: SPE },
  "nom-de-domaine": { label: "Réserver ton nom de domaine", url: SP + "F31594", source: SPE },
  "mediation-conso": { label: "Médiateur de la consommation (obligatoire)", url: SP + "F33338", source: SPE },
  rep: { label: "Filières REP (emballages, textiles…)", url: SP + "F37937", source: SPE },
  // Commerce physique
  "ouvrir-commerce": { label: "Ouvrir un commerce", url: SP + "F23571", source: SPE },
  "bail-commercial": { label: "Le bail commercial", url: SP + "F23927", source: SPE },
  erp: { label: "Autorisation d'ouverture au public (ERP)", url: SP + "F34333", source: SPE },
  "affichage-prix": { label: "Affichage des prix : les règles", url: SP + "F34344", source: SPE },
  enseigne: { label: "Installer ton enseigne", url: SP + "F24357", source: SPE },
  sacem: { label: "Diffuser de la musique dans ton commerce (Sacem)", url: SP + "F3094", source: SPE },
  "licence-boissons": { label: "Licences de débit de boissons", url: SP + "F22379", source: SPE },
  "food-truck": { label: "Ouvrir un food-truck", url: SP + "F36831", source: SPE },
  "marche-halle": { label: "Obtenir un emplacement sur un marché", url: SP + "F32276", source: SPE },
  "commerce-ambulant": { label: "Commerce ambulant : la réglementation", url: SP + "F21856", source: SPE },
  // Fiscalité
  "fiscalite-micro": { label: "Fiscalité du micro-entrepreneur", url: SP + "F36244", source: SPE },
  "seuils-micro": { label: "Seuils de chiffre d'affaires de la micro-entreprise", url: SP + "F32353", source: SPE },
  "tva-intracom": { label: "Numéro de TVA intracommunautaire", url: SP + "F23570", source: SPE },
  "impots-pro": { label: "Espace professionnel des impôts", url: "https://www.impots.gouv.fr/professionnel", source: "impots.gouv.fr" },
};

// Garde uniquement des identifiants connus, sans doublon, 3 au maximum.
export function cleanLinkIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = Array.from(
    new Set(value.filter((v): v is string => typeof v === "string" && Object.prototype.hasOwnProperty.call(OFFICIAL_LINKS, v)))
  ).slice(0, 3);
  return ids.length > 0 ? ids : undefined;
}

export function resolveLinks(ids: string[] | undefined): OfficialLink[] {
  return (ids ?? []).map((id) => OFFICIAL_LINKS[id]).filter((l): l is OfficialLink => !!l);
}

// Liste lue par l'IA (identifiant — sujet), pour choisir les liens d'une fiche.
export function linkCatalogForAI(): string {
  return Object.entries(OFFICIAL_LINKS)
    .map(([id, l]) => `- ${id} : ${l.label}`)
    .join("\n");
}

// Liste avec adresses, pour l'IA du tableau de bord (elle peut citer ces pages).
export function linkCatalogWithUrlsForAI(): string {
  return Object.values(OFFICIAL_LINKS)
    .map((l) => `- ${l.label} : ${l.url}`)
    .join("\n");
}
