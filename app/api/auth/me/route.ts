import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasDashboardAccess } from "@/lib/trial";
import { tierLevelFor } from "@/lib/plan-rights";

export const dynamic = "force-dynamic";

// Indique seulement si la personne est connectée et abonnée (aucune autre
// donnée du compte).
export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  return NextResponse.json({
    loggedIn: !!user,
    subscribed: !!user && (user.subscriptionStatus === "ACTIVE" || user.isAdmin),
    // Essai encore ouvert (ou abonné) : peut entrer sur son tableau de bord.
    hasAccess: !!user && hasDashboardAccess(user),
    // Niveau du forfait (0 Starter, 1 Pro, 2 Élite, 3 VIP), pour la page Bienvenue.
    level: user ? tierLevelFor(user) : 0,
  });
}
