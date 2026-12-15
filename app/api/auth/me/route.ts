import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Indique seulement si la personne est connectée et abonnée (aucune autre
// donnée du compte).
export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  return NextResponse.json({
    loggedIn: !!user,
    subscribed: !!user && (user.subscriptionStatus === "ACTIVE" || user.isAdmin),
  });
}
