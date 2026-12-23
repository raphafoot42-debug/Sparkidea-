import { db } from "./db";
import { marketRightsFor } from "./market-watch";
import { isAnalysisV2, type AnalysisLevel, type AnalysisV2 } from "./analysis-types";
import { sparkReports } from "./action-data";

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

// Mise à jour automatique après le travail du client (23/12) : quand il a
// fait des actions (ou que Spark en a terminé) depuis la dernière analyse,
// on attend qu'il ait fini (1 heure sans activité), et au plus :
// Starter et Pro tous les 4 jours, Élite tous les 2 jours, Veille et VIP
// chaque jour. Pas d'activité, pas de mise à jour.
export const REFRESH_EVERY_DAYS: Record<AnalysisLevel, number> = { 0: 4, 1: 4, 2: 2, 3: 1, 4: 1 };
const QUIET_MS = 60 * 60 * 1000;

export function analysisNeedsRefresh(
  a: AnalysisV2 | null,
  schemaHash: string,
  level: AnalysisLevel,
  lastActivity: Date | null,
  now = Date.now()
): boolean {
  if (analysisIsStale(a, schemaHash, level)) return true;
  if (!a || !lastActivity) return false;
  const generated = new Date(a.generatedAt).getTime();
  const act = lastActivity.getTime();
  return act > generated && now - act >= QUIET_MS && now - generated >= REFRESH_EVERY_DAYS[level] * 24 * 3600 * 1000;
}

// Ce que le client a fait, résumé pour l'IA de l'analyse.
export async function progressBrief(ideaId: string): Promise<string> {
  const [done, checkIn, reports] = await Promise.all([
    db.quest.findMany({
      where: { ideaId, status: "DONE" },
      orderBy: { completedAt: "desc" },
      take: 25,
      select: { title: true, track: true, completedAt: true },
    }),
    db.checkIn.findFirst({ where: { ideaId }, orderBy: { createdAt: "desc" }, select: { clients: true, revenue: true, audience: true } }),
    sparkReports(ideaId, 6),
  ]);
  if (done.length === 0 && !checkIn && reports.length === 0) return "";
  const lines: string[] = [];
  if (done.length) {
    lines.push(`${done.length >= 25 ? "25 dernières" : done.length} actions faites (de la plus récente à la plus ancienne) :`);
    for (const q of done) lines.push(`- [${q.track}] ${q.title}`);
  }
  if (reports.length) {
    lines.push("Ce que Spark a fait pour lui :");
    for (const r of reports) {
      const items = r.result.items.slice(0, 4).map((i) => `${i.title}${i.status ? ` (${i.status === "yes" ? "oui" : "non"})` : ""}`).join(", ");
      lines.push(`- ${r.title} : ${r.result.summary}${items ? ` — ${items}` : ""}`);
    }
  }
  if (checkIn) lines.push(`Derniers chiffres déclarés : ${checkIn.clients} clients, ${checkIn.revenue} € de revenu, ${checkIn.audience} d'audience.`);
  return lines.join("\n");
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
