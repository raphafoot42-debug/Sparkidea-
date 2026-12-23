import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { countAiTokensThisMonth } from "@/lib/usage";
import { tokenLimitFor } from "@/lib/entitlements";
import { TRIAL_MESSAGE_LIMIT, trialMessagesUsedCount } from "@/lib/trial-messages";

// Compteur de tokens du menu (23/12, demandé par Raphaël : « il faut qu'il
// voie combien de tokens il lui reste, et que ça descende tout seul »).
// Simple lecture en base : aucun appel IA, rien ne coûte.
export const dynamic = "force-dynamic";

export async function GET() {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  }
  const trial = user.subscriptionStatus === "TRIAL";
  // Essai : on compte des messages (8 en tout), pas des tokens.
  const limit = trial ? TRIAL_MESSAGE_LIMIT : tokenLimitFor(user);
  const used = trial ? Math.min(TRIAL_MESSAGE_LIMIT, await trialMessagesUsedCount(user.id)) : await countAiTokensThisMonth(user.id);
  const now = new Date();
  const resetsAt = trial ? null : new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();
  return NextResponse.json(
    { used, limit, left: Math.max(0, limit - used), trial, resetsAt },
    { headers: { "Cache-Control": "no-store" } }
  );
}
