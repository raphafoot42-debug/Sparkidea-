import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  askClarifyingQuestion,
  checkAnswerClarity,
  generateSchema,
  generateVerdict,
  proposeChoice,
  type SchemaResult,
} from "@/lib/ai/schema-generator";
import { redactFreeSchema, restoreFullSchema } from "@/lib/redact";
import { marketBriefForAI } from "@/lib/competitors";
import type { WithMarket } from "@/lib/market-types";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";
import { limitOrTest } from "@/lib/test-mode";
import { FREE_BUDGET_MESSAGE, FREE_COST, spendFree } from "@/lib/free-budget";
import { DEVICE_COOKIE } from "@/lib/device-lock";

// ---------------------------------------------------------------------------
// Affinage du plan gratuit, SUR la page du plan (décidé avec Raphaël le
// 05/12) : le visiteur voit déjà son plan, et l'IA lui pose les questions
// essentielles restantes (4 au total avec celle de l'accueil), puis 2 QCM où
// elle propose le meilleur choix. Depuis le 23/12 (coût du gratuit), les
// réponses sont seulement notées : le plan est redessiné UNE fois, avec
// toutes les réponses (update: true), à la fin ou quand le visiteur le
// demande. Chaque appel IA est compté dans le plafond de 2 € (lib/free-budget.ts).
// Rien n'est enregistré en base : tout reste dans le navigateur jusqu'à
// l'inscription, comme le plan gratuit.
// ---------------------------------------------------------------------------
export const maxDuration = 300;

const ESSENTIAL_MAX = 4;
const CHOICE_MAX = 2;

const Turn = z.object({
  question: z.string().max(600),
  answer: z.string().max(1000),
  kind: z.enum(["open", "choice"]).optional(),
});

const BodySchema = z.object({
  idea: z.string().min(6).max(500),
  qaHistory: z.array(Turn).max(ESSENTIAL_MAX + CHOICE_MAX),
  answer: Turn.optional(),
  update: z.boolean().optional(),
  schema: z.unknown(),
  sealed: z.string().nullable().optional(),
});

type NextQuestion = { kind: "open"; question: string } | { kind: "choice"; question: string; options: string[] };

// Garde-fou : l'IA ne doit jamais reposer une question déjà posée (même
// passée). On compare les mots significatifs des deux questions.
function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3)
  );
}

function alreadyAsked(question: string, qa: z.infer<typeof Turn>[]): boolean {
  const q = words(question);
  if (q.size === 0) return false;
  return qa.some((t) => {
    const prev = words(t.question);
    let common = 0;
    q.forEach((w) => {
      if (prev.has(w)) common++;
    });
    return common / Math.min(q.size, prev.size || 1) >= 0.6;
  });
}

function enrichedText(idea: string, allQa: z.infer<typeof Turn>[]): string {
  const qa = allQa.filter((t) => t.answer !== "(question passée)");
  return qa.length === 0
    ? idea
    : `${idea}\n\nInfos complémentaires données par l'utilisateur :\n` + qa.map((t) => `- ${t.question} → ${t.answer}`).join("\n");
}

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  const callLimit = await rateLimit(`refine:${ip}`, 40, 3600);
  if (!callLimit.ok) return tooMany("Trop de demandes depuis ta connexion. Réessaie dans un moment.", callLimit.retryAfterSeconds);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const { idea, answer, update } = parsed.data;
  const deviceId = req.cookies.get(DEVICE_COOKIE)?.value ?? null;
  const pay = (cents: number) => spendFree(req, cents, deviceId);
  let qa = parsed.data.qaHistory;

  // Plan complet actuel (détails et concurrence déchiffrés côté serveur).
  const full = restoreFullSchema(parsed.data.schema, parsed.data.sealed) as (SchemaResult & WithMarket) | null;
  if (!full || !Array.isArray(full.nodes)) return NextResponse.json({ error: "Plan introuvable." }, { status: 400 });
  const market = full.market ?? null;


  try {
    if (answer) {
      // Réponse libre floue : on redemande. Sinon, elle est seulement notée.
      if (answer.kind !== "choice") {
        if (!(await pay(FREE_COST.clarity))) return tooMany(FREE_BUDGET_MESSAGE, 3600);
        const clarity = await checkAnswerClarity(answer.question, answer.answer);
        if (!clarity.clear) return NextResponse.json({ clarityError: clarity.reason, qaHistory: qa });
      }
      qa = [...qa, answer];
    }

    // Le plan redessiné une seule fois, avec toutes les réponses.
    if (update) {
      const planLimit = await rateLimit(`refine-plan:${ip}`, limitOrTest(2), 24 * 3600);
      if (!planLimit.ok) {
        return tooMany("Ton plan a déjà été mis à jour. Crée ton compte pour continuer à l'améliorer.", planLimit.retryAfterSeconds);
      }
      if (!(await pay(FREE_COST.plan))) return tooMany(FREE_BUDGET_MESSAGE, 3600);
      const schema = await generateSchema(enrichedText(idea, qa) + marketBriefForAI(market));
      let verdict = "";
      try {
        verdict = await generateVerdict(schema, qa);
      } catch (err) {
        console.error("[api/refine] Verdict non généré (non bloquant) :", err);
      }
      const free = redactFreeSchema(schema, market);
      return NextResponse.json({ schema: free.schema, sealed: free.sealed, verdict, qaHistory: qa, rawInput: enrichedText(idea, qa), next: null });
    }

    // Question suivante : d'abord les infos essentielles, puis les QCM.
    let next: NextQuestion | null = null;
    const essentialAsked = qa.filter((t) => t.kind !== "choice").length;
    const choicesAsked = qa.filter((t) => t.kind === "choice").length;
    if (essentialAsked < ESSENTIAL_MAX) {
      if (!(await pay(FREE_COST.question))) return tooMany(FREE_BUDGET_MESSAGE, 3600);
      const decision = await askClarifyingQuestion(idea, qa);
      if (!decision.done && decision.question && !alreadyAsked(decision.question, qa)) {
        next = { kind: "open", question: decision.question };
      }
    }
    if (!next && choicesAsked < CHOICE_MAX) {
      if (!(await pay(FREE_COST.question))) return tooMany(FREE_BUDGET_MESSAGE, 3600);
      const choice = await proposeChoice(idea, qa, full);
      if (!choice.done) next = { kind: "choice", question: choice.question, options: choice.options };
    }

    return NextResponse.json({ qaHistory: qa, rawInput: enrichedText(idea, qa), next });
  } catch (err) {
    console.error("[api/refine] Échec :", err);
    return NextResponse.json({ error: "Spark n'a pas pu mettre à jour ton plan, réessaie dans un instant." }, { status: 500 });
  }
}
