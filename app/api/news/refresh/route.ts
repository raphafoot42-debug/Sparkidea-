import { NextRequest, NextResponse } from "next/server";
import { isProjectOpen } from "@/lib/project-lock";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDashboardAccess, trialLockedText } from "@/lib/trial";
import { refreshProjectNews } from "@/lib/news";
import { NEWS_RIGHTS, tierLevelFor } from "@/lib/plan-rights";
import { schemaHashOf } from "@/lib/ai/analysis-generator";
import type { NewsFeed } from "@/lib/news-types";
import type { SchemaResult } from "@/lib/ai/schema-generator";

// « Actus & règles » : sélectionne, dans le flux officiel, les actualités qui
// concernent ce projet. Plus le forfait est élevé, plus l'actualisation est
// fréquente (lib/plan-rights.ts). Le résultat est rangé dans le schéma du
// projet, comme la concurrence.
//
// Appelée automatiquement par la page (aucun bouton, comme l'Analyse,
// 24/12) : si le projet a changé depuis le dernier tri (empreinte
// différente), on retrie tout de suite, même avant l'heure habituelle. Sinon,
// la limite habituelle (rights.refreshEveryHours) s'applique.
export const maxDuration = 60;

const BodySchema = z.object({ ideaId: z.string().min(1) });

export async function POST(req: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  if (!hasDashboardAccess(user)) {
    return NextResponse.json({ error: "Un forfait actif est nécessaire." }, { status: 403 });
  }
  if (user.subscriptionStatus === "TRIAL") {
    return NextResponse.json({ error: trialLockedText(user.language), trialLocked: true, upgrade: true }, { status: 403 });
  }

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }

  let schema: Record<string, unknown>;
  try {
    schema = JSON.parse(idea.schemaData) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Projet illisible." }, { status: 500 });
  }

  const rights = NEWS_RIGHTS[tierLevelFor(user)];
  const previous = (schema.news as NewsFeed | undefined) ?? null;
  // Même empreinte que l'Analyse (titre, note, critères, étapes, idée de
  // départ) : si elle diffère de celle du dernier tri, le projet a changé.
  const hash = schemaHashOf(schema as SchemaResult, idea.rawInput);
  const hashChanged = !previous || previous.newsHash !== hash;

  if (previous && !hashChanged) {
    const next = new Date(new Date(previous.fetchedAt).getTime() + rights.refreshEveryHours * 3600 * 1000);
    if (next.getTime() > Date.now()) {
      return NextResponse.json(
        { error: `Prochaine actualisation possible le ${next.toLocaleDateString("fr-FR")} à ${next.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`, nextRefreshAt: next.toISOString() },
        { status: 429 }
      );
    }
  }

  const projectText = `${typeof schema.projectTitle === "string" ? schema.projectTitle : idea.title}\n${idea.rawInput}`;
  // Ne repasse par l'IA que si l'administration a publié du nouveau — sauf si
  // le projet lui-même a changé : là, on retrie tout de suite.
  const news = await refreshProjectNews(previous, projectText, { count: rights.items, explain: rights.explain }, hashChanged);
  if (!news) {
    return NextResponse.json({ error: "Les actualités officielles sont indisponibles pour le moment, réessaie plus tard." }, { status: 503 });
  }
  news.newsHash = hash;

  // Relecture juste avant d'écrire : ne pas écraser une modification faite
  // entre-temps (veille concurrence lancée en même temps, par exemple).
  const fresh = await db.idea.findUnique({ where: { id: idea.id }, select: { schemaData: true } });
  let latest = schema;
  try {
    if (fresh) latest = JSON.parse(fresh.schemaData) as Record<string, unknown>;
  } catch {
    latest = schema;
  }
  await db.idea.update({ where: { id: idea.id }, data: { schemaData: JSON.stringify({ ...latest, news }) } });
  return NextResponse.json({ news });
}
