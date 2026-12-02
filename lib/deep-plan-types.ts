// Types du « Plan approfondi » (lib/ai/deep-plan.ts), partagés serveur /
// affichage. Tous les montants sont des ESTIMATIONS en euros, en fourchettes.

export type MoneyLine = { poste: string; min: number; max: number; note?: string };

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

export type DeepPlan = {
  level: number; // niveau du forfait au moment de la génération (lib/plan-rights.ts)
  generatedAt: string;
  model: string;
  costing: DeepCosting;
  advanced?: DeepAdvanced; // Élite et VIP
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
