import type { SchemaResult } from "@/lib/ai/schema-generator";

// ---------------------------------------------------------------------------
// Carte du projet pendant l'essai gratuit (23/12, Raphaël) : la vraie carte,
// qu'on déplace et qu'on zoome comme avec un forfait, mais seules les 3
// premières étapes sont ouvertes en entier. Les autres fiches gardent leur
// photo, leur titre et leur phrase ; leurs étapes, chiffres, exemple et liens
// ne sont PAS envoyés au navigateur (le plan complet reste enregistré sur le
// compte et s'ouvre avec un forfait). Aucun appel à l'IA.
// ---------------------------------------------------------------------------

export const TRIAL_OPEN_STEPS = 3;

export function trialMapView(schema: SchemaResult): SchemaResult {
  const open = new Set(
    schema.nodes
      .filter((n) => n.type === "todo")
      .slice(0, TRIAL_OPEN_STEPS)
      .map((n) => n.id)
  );
  return {
    ...schema,
    nodes: schema.nodes.map((n) =>
      open.has(n.id)
        ? n
        : {
            ...n,
            detail: "",
            figures: [],
            cost: undefined,
            example: undefined,
            mistakes: [],
            links: undefined,
            lockedExample: undefined,
            lockedLinks: undefined,
            locked: true,
          }
    ),
  };
}
