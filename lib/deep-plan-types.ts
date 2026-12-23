// Types du « Business plan » (ex-Plan approfondi, lib/ai/deep-plan.ts),
// partagés serveur / affichage. Tous les montants sont des ESTIMATIONS en
// euros, en fourchettes.

export type BpLink = { name: string; desc: string; url: string };

export type MoneyLine = {
  poste: string;
  min: number;
  max: number;
  note?: string;
  // Achats du budget de départ (23/12) : où acheter et comment.
  ou?: string; // en une ligne : « Raja + Vistaprint »
  how?: string[];
  links?: BpLink[];
  best?: string; // Élite et plus : meilleur prix trouvé (« ≈ 1,10 € la boîte par 100 »)
  bestWhy?: string; // pourquoi c'est le meilleur prix
  spark?: string; // ce que Spark peut faire à la place du client, sinon vide
};

// Aides et financements (23/12). portee : national (tous), regional / local
// (Veille et VIP, trouvées par recherche web).
export type Aid = {
  nom: string;
  resume: string;
  montant: string;
  qui: string; // organisme
  pourQui: string;
  how: string[];
  exemple: string;
  links: BpLink[];
  spark?: string;
  portee: "national" | "regional" | "local";
};

export type DeepCosting = {
  budgetDepart: MoneyLine[];
  chargesMensuelles: MoneyLine[];
  seuilRentabilite: string; // explication en clair
  hypotheses: string[];
};

export type ForecastMonth = { mois: number; ca: number; charges: number };

export type DeepAdvanced = {
  apport: number | null; // apport personnel cité par le porteur, sinon null
  previsionnel: ForecastMonth[]; // 12 mois
  hypothesesPrevisionnel: string[];
  statut: {
    conseille: string;
    pourquoi: string;
    comparaison: { statut: string; pour: string; contre: string }[];
  };
  demarches: { etape: string; delai: string; cout: string; ou: string }[];
};

// Statut et démarches : pour tous depuis le 23/12 (la comparaison des
// statuts à partir de Pro).
export type BpBasics = {
  pitch: string; // le projet en bref, 2 ou 3 phrases
  statut: { conseille: string; pourquoi: string; comparaison: { statut: string; pour: string; contre: string }[] };
  demarches: { etape: string; delai: string; cout: string; ou: string }[];
  aides: Aid[];
};

export type DeepPlan = {
  level: number; // niveau du forfait au moment de la génération (lib/plan-rights.ts)
  bpLevel?: number; // niveau Business plan 0 Starter … 4 VIP (lib/business-plan.ts)
  inputHash?: string; // empreinte de ce qui a servi : sans changement, pas de mise à jour
  generatedAt: string;
  model: string;
  costing: DeepCosting;
  basics?: BpBasics;
  advanced?: DeepAdvanced; // prévisionnel : Pro et plus
};

export type WithDeepPlan = { deep?: DeepPlan };

// Aperçu verrouillé (Starter et essai gratuit) : on montre QUE le travail est
// prêt — la liste des postes du budget et des charges — sans aucun montant,
// note, hypothèse ni partie avancée. Le serveur fait ce tri : les montants ne
// sont jamais envoyés au navigateur d'un client qui n'y a pas droit.
export type DeepPlanPreview = {
  locked: true;
  generatedAt: string;
  budgetPostes: string[];
  chargesPostes: string[];
};

export function previewOfDeepPlan(deep: DeepPlan): DeepPlanPreview {
  return {
    locked: true,
    generatedAt: deep.generatedAt,
    budgetPostes: deep.costing.budgetDepart.map((l) => l.poste),
    chargesPostes: deep.costing.chargesMensuelles.map((l) => l.poste),
  };
}

// Essai gratuit (23/12) : les postes du business plan tirés des fiches du
// plan, SANS appel à l'IA. Aucun montant : ils s'affichent avec un forfait.
export function previewFromNodes(nodes: { type?: string; label?: string }[] | undefined, en = false): DeepPlanPreview {
  const budget = (nodes ?? [])
    .filter((n) => n.type === "todo" && typeof n.label === "string" && n.label.trim())
    .map((n) => (n.label as string).trim())
    .slice(0, 6);
  return {
    locked: true,
    generatedAt: new Date().toISOString(),
    budgetPostes: budget,
    chargesPostes: en
      ? ["Professional insurance", "Accounting", "Social contributions", "Subscriptions and software", "Marketing"]
      : ["Assurance professionnelle", "Comptabilité", "Cotisations sociales", "Abonnements et logiciels", "Marketing"],
  };
}
