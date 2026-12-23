import { trialLockedText } from "@/lib/trial";
import { NextRequest, NextResponse } from "next/server";
import { loadOwnedMarket, patchSchema } from "@/lib/market-access";
import { generateUniqueIdeas } from "@/lib/ai/market-intel";
import { rankCompetitors } from "@/lib/market-threat";
import { rateLimit } from "@/lib/rate-limit";
import type { Differentiator, UniqueIdea } from "@/lib/market-types";

// « Ce qui te rendra unique » : une série d'idées générée d'un coup (modèle
// rapide, coût minime, non décompté), gardée dans le projet. « Autre idée »
// pioche dans la série, sans attendre. Le client peut garder une idée, ou
// l'ajouter à son plan : elle guide alors ses actions et Spark.
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { ideaId?: unknown; action?: unknown; id?: unknown; shown?: unknown } | null;
  const access = await loadOwnedMarket(body?.ideaId);
  if (access instanceof NextResponse) return access;
  const { idea, market, schema, user } = access;
  const action = typeof body?.action === "string" ? body.action : "load";
  const id = typeof body?.id === "string" ? body.id : "";
  const diffs = (Array.isArray(schema.differentiators) ? schema.differentiators : []) as Differentiator[];

  if (action === "keep" || action === "unkeep") {
    if (!market.ideas?.some((i) => i.id === id)) return NextResponse.json({ error: "Idée introuvable." }, { status: 404 });
    let kept: string[] = [];
    await patchSchema(idea.id, (s, m) => {
      const set = new Set(m.keptIdeas ?? []);
      if (action === "keep") set.add(id);
      else set.delete(id);
      kept = Array.from(set);
      return { ...s, market: { ...m, keptIdeas: kept } };
    });
    return NextResponse.json({ keptIdeas: kept });
  }

  if (action === "plan" || action === "unplan") {
    const found = market.ideas?.find((i) => i.id === id);
    if (!found) return NextResponse.json({ error: "Idée introuvable." }, { status: 404 });
    if (action === "plan" && diffs.length >= 6 && !diffs.some((d) => d.id === id)) {
      return NextResponse.json({ error: "Tu as déjà 6 idées dans ton plan. Retire-en une avant d'en ajouter une autre." }, { status: 400 });
    }
    let nextDiffs: Differentiator[] = [];
    await patchSchema(idea.id, (s, m) => {
      const current = (Array.isArray(s.differentiators) ? s.differentiators : []) as Differentiator[];
      nextDiffs =
        action === "plan"
          ? current.some((d) => d.id === id)
            ? current
            : [...current, { id, title: found.title, summary: found.summary, addedAt: new Date().toISOString() }]
          : current.filter((d) => d.id !== id);
      const kept = new Set(m.keptIdeas ?? []);
      if (action === "plan") kept.add(id);
      return { ...s, differentiators: nextDiffs, market: { ...m, keptIdeas: Array.from(kept) } };
    });
    return NextResponse.json({ differentiators: nextDiffs });
  }

  // load / regen
  const wantNew = action === "regen";
  if (market.ideas && market.ideas.length > 0 && !wantNew) {
    return NextResponse.json({ ideas: market.ideas, keptIdeas: market.keptIdeas ?? [], differentiators: diffs });
  }
  // Essai : pas de nouvelle série d'idées (appel IA), réservé aux forfaits.
  if (user.subscriptionStatus === "TRIAL") {
    return NextResponse.json({ error: trialLockedText(user.language), trialLocked: true, ideas: market.ideas ?? [], keptIdeas: market.keptIdeas ?? [], differentiators: diffs }, { status: 403 });
  }
  const limited = await rateLimit(`market-ideas:${idea.id}`, wantNew ? 3 : 4, 24 * 3600);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Nouvelle série d'idées possible demain.", ideas: market.ideas ?? [], keptIdeas: market.keptIdeas ?? [], differentiators: diffs },
      { status: 429 }
    );
  }
  const ranked = rankCompetitors(market);
  // On garde les idées gardées, celles du plan et celles encore affichées
  // (ou dans l'historique « annuler ») : seules les idées jamais vues partent.
  const shown = new Set(Array.isArray(body?.shown) ? body.shown.filter((x): x is string => typeof x === "string").slice(0, 60) : []);
  const keptOld = (market.ideas ?? []).filter(
    (i) => (market.keptIdeas ?? []).includes(i.id) || diffs.some((d) => d.id === i.id) || shown.has(i.id)
  );
  const projectTitle = typeof schema.projectTitle === "string" ? schema.projectTitle : idea.title;
  const fresh = await generateUniqueIdeas({
    projectText: `${projectTitle}\n${idea.rawInput}`,
    city: market.city,
    activity: market.query?.activities[0]?.label ?? "ton activité",
    competitorCount: market.groups.find((g) => !g.wide)?.total ?? ranked.length,
    nearestNames: ranked.slice(0, 8).map((b) => b.name),
    keptTitles: keptOld.map((i) => i.title),
  });
  if (!fresh) {
    return NextResponse.json(
      { error: "Spark n'a pas pu préparer les idées pour l'instant. Réessaie dans un moment.", ideas: market.ideas ?? [], keptIdeas: market.keptIdeas ?? [], differentiators: diffs },
      { status: 502 }
    );
  }
  const ideas: UniqueIdea[] = [...keptOld, ...fresh];
  let keptIdeas: string[] = market.keptIdeas ?? [];
  await patchSchema(idea.id, (s, m) => {
    keptIdeas = (m.keptIdeas ?? []).filter((k) => ideas.some((i) => i.id === k));
    return { ...s, market: { ...m, ideas, ideasAt: new Date().toISOString(), keptIdeas } };
  });
  return NextResponse.json({ ideas, keptIdeas, differentiators: diffs });
}
