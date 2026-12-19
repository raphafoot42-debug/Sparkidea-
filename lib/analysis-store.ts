import { db } from "./db";
import { marketRightsFor } from "./market-watch";
import { isAnalysisV2, type AnalysisLevel, type AnalysisV2 } from "./analysis-types";

// Lecture et écriture de l'analyse d'un projet (colonne Idea.analysisData,
// déjà existante : aucun SQL à ajouter). Fichier serveur uniquement.

type RightsUser = Parameters<typeof marketRightsFor>[0];

// Même échelle que la Concurrence : Starter, Pro, Élite, Veille (150 €), VIP (250 €).
export function analysisLevelFor(user: RightsUser): AnalysisLevel {
  return marketRightsFor(user).level as AnalysisLevel;
}

export function readAnalysis(raw: string | null | undefined): AnalysisV2 | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return isAnalysisV2(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// À refaire si : pas encore d'analyse au nouveau format, le projet a changé,
// ou le client est monté de forfait (il reçoit alors la version plus riche).
export function analysisIsStale(a: AnalysisV2 | null, schemaHash: string, level: AnalysisLevel): boolean {
  return !a || a.schemaHash !== schemaHash || a.level < level;
}

// Modifie l'analyse enregistrée sans écraser une analyse plus récente écrite
// entre-temps (même date de génération exigée).
export async function patchAnalysis(ideaId: string, generatedAt: string, fn: (a: AnalysisV2) => AnalysisV2): Promise<AnalysisV2 | null> {
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { analysisData: true } });
  const current = readAnalysis(idea?.analysisData);
  if (!current || current.generatedAt !== generatedAt) return null;
  const next = fn(current);
  await db.idea.update({ where: { id: ideaId }, data: { analysisData: JSON.stringify(next) } });
  return next;
}
