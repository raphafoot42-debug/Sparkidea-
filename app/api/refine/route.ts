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

// ---------------------------------------------------------------------------
// Affinage du plan gratuit, SUR la page du plan (décidé avec Raphaël le
// 05/12) : le visiteur voit déjà son plan, et l'IA lui pose les questions
// essentielles restantes (4 au total avec celle de l'accueil), puis 2 QCM où
// elle propose le meilleur choix. Chaque réponse redessine le plan.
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
  const { idea, answer } = parsed.data;
  let qa = parsed.data.qaHistory;

  // Plan complet actuel (détails et concurrence déchiffrés côté serveur).
  const full = restoreFullSchema(parsed.data.schema, parsed.data.sealed) as (SchemaResult & WithMarket) | null;
  if (!full || !Array.isArray(full.nodes)) return NextResponse.json({ error: "Plan introuvable." }, { status: 400 });
  const market = full.market ?? null;

  let result: { schema?: unknown; sealed?: string | null; verdict?: string } = {};

  try {
    if (answer) {
      // Réponse libre floue : on redemande, sans redessiner le plan.
      if (answer.kind !== "choice") {
        const clarity = await checkAnswerClarity(answer.question, answer.answer);
        if (!clarity.clear) return NextResponse.json({ clarityError: clarity.reason, qaHistory: qa });
      }
      qa = [...qa, answer];

      const planLimit = await rateLimit(`refine-plan:${ip}`, limitOrTest(15), 24 * 3600);
      if (!planLimit.ok) {
        return tooMany("Tu as atteint la limite d'affinages gratuits pour aujourd'hui. Crée ton compte pour continuer.", planLimit.retryAfterSeconds);
      }

      const schema = await generateSchema(enrichedText(idea, qa) + marketBriefForAI(market));
      let verdict = "";
      try {
        verdict = await generateVerdict(schema, qa);
      } catch (err) {
        console.error("[api/refine] Verdict non généré (non bloquant) :", err);
      }
      const free = redactFreeSchema(schema, market);
      result = { schema: free.schema, sealed: free.sealed, verdict };
    }

    // Question suivante : d'abord les infos essentielles, puis les QCM.
    let next: NextQuestion | null = null;
    const essentialAsked = qa.filter((t) => t.kind !== "choice").length;
    const choicesAsked = qa.filter((t) => t.kind === "choice").length;
    if (essentialAsked < ESSENTIAL_MAX) {
      const decision = await askClarifyingQuestion(idea, qa);
      if (!decision.done && decision.question && !alreadyAsked(decision.question, qa)) {
        next = { kind: "open", question: decision.question };
      }
    }
    if (!next && choicesAsked < CHOICE_MAX) {
      const choice = await proposeChoice(idea, qa, full);
      if (!choice.done) next = { kind: "choice", question: choice.question, options: choice.options };
    }

    return NextResponse.json({ ...result, qaHistory: qa, rawInput: enrichedText(idea, qa), next });
  } catch (err) {
    console.error("[api/refine] Échec :", err);
    return NextResponse.json({ error: "Spark n'a pas pu mettre à jour ton plan, réessaie dans un instant." }, { status: 500 });
  }
}
