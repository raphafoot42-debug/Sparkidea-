import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasDashboardAccess } from "@/lib/trial";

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
  });
}
