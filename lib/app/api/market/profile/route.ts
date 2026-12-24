import { NextRequest, NextResponse } from "next/server";
import { findBusiness, loadOwnedMarket, patchSchema } from "@/lib/market-access";
import { marketRightsFor } from "@/lib/market-watch";
import { limitProfile, profileForLevel, profileIncomplete } from "@/lib/market-types";
import { profileCompetitor } from "@/lib/ai/market-intel";
import { tokenLimitFor } from "@/lib/entitlements";
import { reserveAiTokens } from "@/lib/usage";
import { countTokens } from "@/lib/ai-usage";
import { TRIAL_TOKEN_LIMIT } from "@/lib/trial";

// Fiche d'un concurrent lue par Spark (dès Pro). La première lecture compte
// pour 1 message ; elle est ensuite gardée et gratuite. Le navigateur ne
// reçoit que ce que le forfait inclut.
export const maxDuration = 60;

const PROFILE_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { ideaId?: unknown; siret?: unknown; run?: unknown } | null;
  const access = await loadOwnedMarket(body?.ideaId);
  if (access instanceof NextResponse) return access;
  const { idea, market, user, schema } = access;
  const siret = typeof body?.siret === "string" ? body.siret : "";
  const b = findBusiness(market, siret);
  if (!b) return NextResponse.json({ error: "Entreprise introuvable." }, { status: 404 });

  const level = marketRightsFor(user).level;
  if (level < 1) {
    return NextResponse.json({ error: "La fiche détaillée des concurrents est incluse à partir du forfait Pro.", upgrade: true }, { status: 403 });
  }

  const cached = market.profiles?.[siret];
  const fresh = cached && Date.now() - new Date(cached.at).getTime() < PROFILE_MAX_AGE_MS ? cached : null;
  const incomplete = fresh ? profileIncomplete(fresh, level) : false;
  if (body?.run !== true || (fresh && !incomplete)) {
    return NextResponse.json({ profile: fresh ? profileForLevel(fresh, level) : null, incomplete });
  }

  const isTrial = user.subscriptionStatus === "TRIAL";
  const reservation = await reserveAiTokens({
    userId: user.id,
    isTrial,
    source: "quest",
    monthlyLimit: tokenLimitFor(user),
    trialLimit: TRIAL_TOKEN_LIMIT,
    ideaId: idea.id,
  });
  if (!reservation.ok) {
    return NextResponse.json({ error: "Tu as utilisé tous tes tokens de ce mois-ci.", upgrade: true }, { status: 429 });
  }

  const projectTitle = typeof schema.projectTitle === "string" ? schema.projectTitle : idea.title;
  const { result: profile, tokens } = await countTokens(() => profileCompetitor(b, {
    activity: market.query?.activities[0]?.label ?? "même activité",
    city: market.city,
    projectText: `${projectTitle}\n${idea.rawInput}`,
    website: market.places?.[siret]?.website ?? null,
  }));
  if (!profile) {
    await reservation.release();
    return NextResponse.json({ error: "Spark n'a pas pu lire ses pages pour l'instant. Réessaie plus tard (aucun token décompté)." }, { status: 502 });
  }
  // Rien de fiable trouvé : rien n'est décompté.
  if (profile.noInfo) await reservation.release();
  else await reservation.commit(tokens);
  const stored = limitProfile(profile, level);
  await patchSchema(idea.id, (s, m) => ({
    ...s,
    market: { ...m, profiles: { ...(m.profiles ?? {}), [siret]: stored } },
  })).catch(() => false);
  return NextResponse.json({ profile: profileForLevel(stored, level), incomplete: false });
}
