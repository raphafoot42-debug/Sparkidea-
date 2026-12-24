import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";
import { limitOrTest } from "@/lib/test-mode";
import { getCurrentUser } from "@/lib/auth";
import { z } from "zod";
import {
  askClarifyingQuestion,
  checkAnswerClarity,
  generateSchema,
  generateVerdict,
  type QaTurn,
} from "@/lib/ai/schema-generator";
import { MAX_CLARIFYING_QUESTIONS } from "@/lib/qa-constants"; 
import {
  DEVICE_COOKIE,
  getOrCreateDeviceId,
  isDeviceLocked,
  registerDeviceUsage,
} from "@/lib/device-lock";
import { redactFreeSchema } from "@/lib/redact";
import { findLocalCompetitors, marketBriefForAI } from "@/lib/competitors";
import { FREE_BUDGET_MESSAGE, FREE_COST, spendFree } from "@/lib/free-budget";

// Le plan complet peut prendre plus d’une minute.
export const maxDuration = 300;

const BodySchema = z.object({
  idea: z.string().min(6, "Décris un peu plus ton idée.").max(500),
  name: z.string().max(20).optional(),
  // Historique des tours déjà VALIDÉS (clairs) — vide au tout premier appel.
  qaHistory: z
    .array(z.object({ question: z.string(), answer: z.string() }))
    .max(MAX_CLARIFYING_QUESTIONS)
    .optional(),
  // Réponse en attente de validation pour la dernière question posée — pas
  // encore dans qaHistory tant qu'elle n'est pas jugée claire (voir
  // checkAnswerClarity). Absent au tout premier appel.
  pendingAnswer: z.object({ question: z.string(), answer: z.string() }).optional(),
  // Langue choisie avec le bouton FR / EN de l'accueil : l'analyse et les
  // questions sont rédigées dans cette langue. Français par défaut.
  lang: z.enum(["fr", "en"]).optional(),
});

// Étape GRATUITE : rien n'est sauvegardé en base ici. L'IA pose d'abord ses
// questions de clarification (voir askClarifyingQuestion), refuse toute
// réponse pas claire (checkAnswerClarity) pour garantir un schéma — et donc
// des actions — 100% propres, puis génère le schéma complet une fois qu'elle
// a assez d'infos. Le résultat final repart au client, qui le garde en
// mémoire jusqu'à l'inscription (voir /api/ideas/start-trial).
export async function POST(req: NextRequest) {
  // Anti-abus côté SERVEUR, par connexion internet : le blocage par appareil
  // ci-dessous ne suffit pas (il saute si on efface ses cookies). Une analyse
  // complète fait environ 6 à 10 appels ; 60 par heure laisse de la marge.
  const ip = clientIp(req);
  const callLimit = await rateLimit(`generate:${ip}`, 60, 3600);
  if (!callLimit.ok) return tooMany("Trop de demandes depuis ta connexion. Réessaie dans un moment.", callLimit.retryAfterSeconds);

  const json = await req.json().catch(() => null);
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Requête invalide." },
      { status: 400 }
    );
  }

  const isFirstCall = !parsed.data.pendingAnswer && (parsed.data.qaHistory ?? []).length === 0;

  // --- Anti-abus : blocage 5 jours par appareil — vérifié uniquement au
  // tout premier appel (soumission de l'idée), pas à chaque réponse donnée
  // pendant les questions de clarification. ---
  const existingDevice = req.cookies.get(DEVICE_COOKIE)?.value;
  const { deviceId, isNew } = getOrCreateDeviceId(existingDevice);

  // Une personne connectée (abonnée ou en essai) n'est jamais bloquée par
  // ce verrou anti-abus des visiteurs : sinon on lui demanderait de « créer
  // un compte » alors qu'elle en a déjà un.
  const signedIn = isFirstCall ? !!(await getCurrentUser().catch(() => null)) : false;

  if (isFirstCall && !isNew && !signedIn) {
    try {
      const locked = await isDeviceLocked(deviceId);
      if (locked) {
        return NextResponse.json(
          {
            error:
              "Tu as déjà utilisé ton essai gratuit récemment. Réessaie dans quelques jours, ou crée un compte pour continuer.",
          },
          { status: 429 }
        );
      }
    } catch (err) {
      // Isolé de l'appel IA : si ça plante ici, c'est la connexion DB (Prisma/Postgres),
      // pas l'IA. Repérable dans les logs Vercel par ce préfixe précis.
      console.error("[api/generate] Erreur DB (isDeviceLocked) :", err);
      return NextResponse.json(
        { error: "L'analyse a échoué, réessaie dans un instant." },
        { status: 500 }
      );
    }
  }

  // Plafond de 1 € par visiteur sans compte sur 7 jours, et de 10 € par jour
  // pour tout le côté gratuit (lib/free-budget.ts). Les
  // comptes (essai ou abonnés) ont leurs propres limites.
  const viewer = await getCurrentUser().catch(() => null);
  const pay = async (cents: number) => (viewer ? true : spendFree(req, cents, deviceId));

  try {
    let qaHistory: QaTurn[] = parsed.data.qaHistory ?? [];

    // Une réponse est en attente de validation : on la juge AVANT de
    // continuer. Si elle n'est pas claire, on renvoie la même question avec
    // une explication — elle n'entre jamais dans qaHistory ni ne compte dans
    // le plafond de questions.
    if (parsed.data.pendingAnswer) {
      if (!(await pay(FREE_COST.clarity))) return tooMany(FREE_BUDGET_MESSAGE, 3600);
      const clarity = await checkAnswerClarity(
        parsed.data.pendingAnswer.question,
        parsed.data.pendingAnswer.answer,
        parsed.data.lang
      );
      if (!clarity.clear) {
        return NextResponse.json({
          type: "question",
          question: parsed.data.pendingAnswer.question,
          clarityError: clarity.reason,
        });
      }
      qaHistory = [...qaHistory, parsed.data.pendingAnswer];
    }

    // Plafond dur ATTEINT : on force la génération finale sans même
    // redemander à l'IA si elle est prête (évite un aller-retour inutile).
    // Décidé avec Raphaël le 05/12 : UNE question sur la page d'accueil, puis
    // le plan tout de suite. Les autres questions essentielles et les QCM se
    // posent ensuite SUR le plan (voir /api/refine), qui s'améliore à chaque
    // réponse : le visiteur n'attend plus devant une pile de questions.
    const forcedDone = qaHistory.length >= 1;
    if (!forcedDone && !(await pay(FREE_COST.question))) return tooMany(FREE_BUDGET_MESSAGE, 3600);
    const decision = forcedDone
      ? { done: true as const }
      : await askClarifyingQuestion(parsed.data.idea, qaHistory, parsed.data.lang);

    if (!decision.done) {
      // Pas encore de schéma à ce stade — on n'enregistre pas encore l'usage
      // de l'appareil, seulement au premier appel réussi (question OU schéma).
      const response = NextResponse.json({
        type: "question",
        question: decision.question,
        qaHistory, // renvoyé pour que le client resynchronise son historique validé
      });
      if (isFirstCall) {
        await registerDeviceUsageSafely(deviceId);
        response.cookies.set(DEVICE_COOKIE, deviceId, cookieOptions());
      }
      return response;
    }

    // Prêt : on génère le schéma final en donnant à l'IA l'idée de départ
    // ENRICHIE des réponses obtenues — réutilise generateSchema() tel quel,
    // pas de duplication du prompt/format JSON.
    const enrichedInput =
      qaHistory.length === 0
        ? parsed.data.idea
        : `${parsed.data.idea}\n\nInfos complémentaires données par l'utilisateur :\n` +
          qaHistory.map((t) => `- ${t.question} → ${t.answer}`).join("\n");

    // Concurrence réelle (annuaire public des entreprises, voir
    // lib/competitors.ts) cherchée AVANT d'écrire le plan, pour que l'IA
    // s'appuie sur les vrais chiffres au lieu de deviner. Quelques secondes,
    // 12 s au maximum ; ne lève jamais d'erreur (null si rien).
    // Plan complet (l'étape la plus coûteuse) : 6 par jour et par connexion
    // (une famille ou un bureau partage souvent la même connexion).
    // Un abonné qui décrit son premier projet après avoir payé passe par ce
    // même parcours : il a sa propre limite (par compte), jamais celle des
    // visiteurs gratuits partagée par connexion.
    const subscriber = !!viewer && (viewer.subscriptionStatus === "ACTIVE" || viewer.isAdmin);
    const planLimit = subscriber
      ? await rateLimit(`generate-plan-user:${viewer!.id}`, 10, 24 * 3600)
      : await rateLimit(`generate-plan:${ip}`, limitOrTest(6), 24 * 3600);
    if (!planLimit.ok) {
      return tooMany(
        subscriber
          ? "Tu as lancé beaucoup d'analyses aujourd'hui. Réessaie demain, ou retrouve ton projet sur ton tableau de bord."
          : "Tu as atteint la limite d'analyses gratuites pour aujourd'hui. Crée un compte pour continuer avec ton projet.",
        planLimit.retryAfterSeconds
      );
    }

    if (!(await pay(FREE_COST.plan))) return tooMany(FREE_BUDGET_MESSAGE, 3600);
    const market = await findLocalCompetitors(enrichedInput);

    const schema = await generateSchema(enrichedInput + marketBriefForAI(market), parsed.data.lang);

    // Verdict honnête et personnalisé (voir generateVerdict) : un échec ici
    // ne doit jamais faire échouer tout le parcours, juste laisser le champ
    // vide.
    let verdict = "";
    try {
      verdict = await generateVerdict(schema, qaHistory, parsed.data.lang);
    } catch (err) {
      console.error("[api/generate] Erreur génération du verdict (non bloquant) :", err);
    }

    // Gratuit : seule la 1re étape de chaque fiche part en clair, le reste
    // est scellé (voir lib/redact.ts) et rendu à l'inscription ou au paiement.
    const { schema: freeSchema, sealed } = redactFreeSchema(schema, market);
    const response = NextResponse.json({ type: "schema", schema: freeSchema, verdict, sealed, qaHistory });
    if (isFirstCall) {
      await registerDeviceUsageSafely(deviceId);
    }
    response.cookies.set(DEVICE_COOKIE, deviceId, cookieOptions());
    return response;
  } catch (err) {
    console.error("[api/generate] Erreur génération IA :", err);
    return NextResponse.json(
      { error: "L'analyse a échoué, réessaie dans un instant." },
      { status: 500 }
    );
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // un an, le blocage lui-même dure 5 jours
  };
}

async function registerDeviceUsageSafely(deviceId: string) {
  try {
    await registerDeviceUsage(deviceId);
  } catch (err) {
    // On ne bloque jamais l'utilisateur pour un échec d'écriture DB ici —
    // juste un log pour comprendre en prod.
    console.error("[api/generate] Erreur DB (registerDeviceUsage), analyse renvoyée quand même :", err);
  }
}
