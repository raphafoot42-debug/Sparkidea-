import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getBillingDetails } from "@/lib/billing";
import { packsSpentThisMonthCents, packsThisMonth, tokenPacksReady } from "@/lib/token-packs";
import { PACKS_MONTHLY_CAP_CENTS } from "@/lib/token-pack-catalog";

// Paramètres (26/12) : carte, factures et tokens en plus du mois. Lu à
// l'ouverture de Abonnement ou Utilisation. Lectures chez Stripe et en base :
// aucun appel IA, rien ne coûte en tokens.
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Non connecté." }, { status: 401 });

  const [details, list, spentCents, ready] = await Promise.all([
    getBillingDetails(user),
    packsThisMonth(user.id),
    packsSpentThisMonthCents(user.id),
    tokenPacksReady(),
  ]);

  return NextResponse.json(
    {
      card: details.card,
      invoices: details.invoices,
      packs: { list, spentCents, capCents: PACKS_MONTHLY_CAP_CENTS, ready },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
