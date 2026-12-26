import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { aiTokensByProject, countAiTokensThisMonth } from "@/lib/usage";
import { db } from "@/lib/db";
import { getLockedIds, getOpenedIds } from "@/lib/project-lock";
import { tokenLimitFor } from "@/lib/entitlements";
import { extraTokensThisMonth } from "@/lib/token-packs";
import { TRIAL_TOKEN_LIMIT } from "@/lib/trial";
import { tierLevelFor } from "@/lib/plan-rights";

// Compteur de tokens du menu (23/12, demandé par Raphaël : « il faut qu'il
// voie combien de tokens il lui reste, et que ça descende tout seul »).
// Simple lecture en base : aucun appel IA, rien ne coûte.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const trial = user.subscriptionStatus === "TRIAL";
  // Essai : affiché en tokens (le vrai plafond de coût, User.trialMessagesUsed,
  // qui malgré son nom compte des tokens — voir lib/trial.ts), pour rester
  // cohérent avec l'affichage des forfaits payants, même si c'est encore les
  // 8 messages (lib/trial-messages.ts) qui limitent réellement l'essai.
  // Abonné : forfait + tokens en plus achetés ce mois-ci (26/12).
  const base = trial ? TRIAL_TOKEN_LIMIT : tokenLimitFor(user);
  const extra = trial ? 0 : await extraTokensThisMonth(user.id);
  const limit = base + extra;
  const used = trial ? Math.min(TRIAL_TOKEN_LIMIT, user.trialMessagesUsed) : await countAiTokensThisMonth(user.id);
  const now = new Date();
  const resetsAt = trial ? null : new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();
  const level = tierLevelFor(user);
  // ?detail=1 (fiche « Utilisation », 25/12) : les tokens de chaque projet,
  // dès Pro. Un projet protégé par un code PIN pas encore tapé sur cet
  // appareil n'affiche pas son nom.
  let projects: { title: string; hidden: boolean; month: number; total: number }[] | undefined;
  if (!trial && level >= 1 && new URL(req.url).searchParams.get("detail") === "1") {
    const rows = await aiTokensByProject(user.id);
    if (rows.length) {
      const ideas = await db.idea.findMany({
        where: { userId: user.id, id: { in: rows.map((r) => r.ideaId) } },
        select: { id: true, title: true, schemaData: true },
      });
      const locked = await getLockedIds(ideas.map((i) => i.id));
      const opened = await getOpenedIds(locked);
      projects = ideas
        .map((i) => {
          let title = i.title;
          try {
            title = (JSON.parse(i.schemaData) as { projectTitle?: string }).projectTitle || i.title;
          } catch {
            // titre enregistré
          }
          const r = rows.find((x) => x.ideaId === i.id);
          const hidden = locked.has(i.id) && !opened.has(i.id);
          return { title: hidden ? "" : title, hidden, month: r?.month ?? 0, total: r?.total ?? 0 };
        })
        .sort((a, b) => b.month - a.month || b.total - a.total);
    } else {
      projects = [];
    }
  }
  return NextResponse.json(
    // level : pour n'afficher que les modes de Spark inclus dans son forfait.
    { used, limit, left: Math.max(0, limit - used), trial, resetsAt, level, base, extra, ...(projects ? { projects } : {}) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
