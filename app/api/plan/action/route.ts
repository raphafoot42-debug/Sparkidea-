import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProjectOpen } from "@/lib/project-lock";
import { hasDashboardAccess } from "@/lib/trial";
import { rateLimit } from "@/lib/rate-limit";
import { touchActivity, writeActionData } from "@/lib/action-data";
import type { ActionData } from "@/lib/action-types";
import type { DeepPlan } from "@/lib/deep-plan-types";

// Business plan → Actions (23/12) : un achat ou une aide devient une action,
// avec ses étapes et ses liens. Aucun appel IA : c'est gratuit. Pour
// « Spark s'en occupe », la page appelle ensuite /api/actions/spark avec
// l'action créée (tokens comptés là-bas, comme sur la page Actions).
const BodySchema = z.object({
  ideaId: z.string().min(1).max(64),
  kind: z.enum(["achat", "aide"]),
  index: z.number().int().min(0).max(40),
});

const STAGE = "Business plan";
const MAX_PENDING = 40;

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
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const idea = await db.idea.findFirst({ where: { id: parsed.data.ideaId, userId: user.id }, select: { id: true, schemaData: true } });
  if (!idea) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  if (!(await isProjectOpen(idea.id))) {
    return NextResponse.json({ error: "Ce projet est protégé par un code PIN." }, { status: 423 });
  }
  const limit = await rateLimit(`bp-action:${user.id}`, 30, 24 * 3600);
  if (!limit.ok) return NextResponse.json({ error: "Tu as ajouté beaucoup d'actions aujourd'hui. Réessaie demain." }, { status: 429 });

  let deep: DeepPlan | undefined;
  try {
    deep = (JSON.parse(idea.schemaData) as { deep?: DeepPlan }).deep;
  } catch {
    deep = undefined;
  }
  if (!deep) return NextResponse.json({ error: "Business plan introuvable." }, { status: 404 });

  const { kind, index } = parsed.data;
  let title = "";
  let detail = "";
  let data: ActionData;
  const base: ActionData = { v: 2, why: "", minutes: 20, steps: [], links: [], ok: "", spark: "", effort: "medium", label: "", result: null };
  if (kind === "achat") {
    const l = deep.costing.budgetDepart[index];
    if (!l) return NextResponse.json({ error: "Ligne introuvable." }, { status: 404 });
    title = `Acheter : ${l.poste}`.slice(0, 200);
    detail = [l.note, l.ou ? `Où : ${l.ou}` : "", l.bestWhy ?? ""].filter(Boolean).join("\n").slice(0, 800) || "Depuis ton business plan.";
    data = {
      ...base,
      why: `Prévu dans ton budget de départ : ${l.min === l.max ? `${l.min} €` : `${l.min} à ${l.max} €`}.`,
      steps: l.how ?? [],
      links: l.links ?? [],
      ok: l.best ? `Acheté au meilleur prix trouvé (${l.best}).` : "Acheté, dans le budget prévu.",
      spark: l.spark ?? "",
    };
  } else {
    const a = deep.basics?.aides[index];
    if (!a) return NextResponse.json({ error: "Aide introuvable." }, { status: 404 });
    title = `Demander : ${a.nom}`.slice(0, 200);
    detail = [a.resume, a.pourQui ? `Pour qui : ${a.pourQui}` : "", a.exemple].filter(Boolean).join("\n").slice(0, 800);
    data = {
      ...base,
      why: `${a.montant ? `${a.montant}. ` : ""}${a.qui ? `Donnée par ${a.qui}.` : ""}`.trim(),
      steps: a.how,
      links: a.links,
      ok: "Demande envoyée, et la réponse notée.",
      spark: a.spark ?? "",
      minutes: 45,
    };
  }

  const existing = await db.quest.findFirst({ where: { ideaId: idea.id, title, status: { in: ["PENDING", "FOUND"] } }, select: { id: true } });
  if (existing) return NextResponse.json({ questId: existing.id, already: true });

  const pending = await db.quest.count({ where: { ideaId: idea.id, status: "PENDING" } });
  if (pending >= MAX_PENDING) {
    return NextResponse.json({ error: "Tu as déjà beaucoup d'actions en cours. Termine-en quelques-unes d'abord." }, { status: 409 });
  }
  const maxOrder = await db.quest.aggregate({ where: { ideaId: idea.id, track: "technique" }, _max: { order: true } });
  const quest = await db.quest.create({
    data: { ideaId: idea.id, track: "technique", stageLabel: STAGE, title, detail, order: (maxOrder._max.order ?? 0) + 1 },
  });
  await writeActionData(quest.id, data);
  await touchActivity(idea.id);
  return NextResponse.json({ questId: quest.id });
}
