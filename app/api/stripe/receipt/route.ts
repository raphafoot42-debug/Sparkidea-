import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripe } from "@/lib/stripe";
import { packPaymentIntent } from "@/lib/token-packs";

// Paramètres → Utilisation → Achats → « Reçu » (26/12) : ouvre le reçu de
// Stripe d'un pack de tokens en plus. Seulement pour ses propres achats.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const paymentIntentId = id ? await packPaymentIntent(user.id, id) : null;
  if (paymentIntentId) {
    try {
      const intent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
      const charge = intent.latest_charge;
      const url = charge && typeof charge !== "string" ? charge.receipt_url : null;
      if (url) return NextResponse.redirect(url);
    } catch (err) {
      console.error("[stripe/receipt] Reçu illisible :", err);
    }
  }
  return NextResponse.json({ error: "Reçu introuvable." }, { status: 404 });
}
