import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isValidUnsubscribeToken, setEmailOptOut } from "@/lib/email/unsubscribe";

// Désinscription (ou réinscription) aux e-mails automatiques, depuis le
// lien signé présent dans chaque e-mail. En POST seulement : certains
// logiciels de messagerie ouvrent les liens tout seuls pour les analyser,
// un simple clic sur le lien ne doit donc rien changer.
const BodySchema = z.object({
  u: z.string().min(1).max(100),
  t: z.string().min(1).max(100),
  off: z.boolean(),
});

export async function POST(req: NextRequest) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !isValidUnsubscribeToken(parsed.data.u, parsed.data.t)) {
    return NextResponse.json({ error: "Lien invalide." }, { status: 400 });
  }
  const ok = await setEmailOptOut(parsed.data.u, parsed.data.off);
  if (!ok) {
    return NextResponse.json(
      { error: "Impossible d'enregistrer ton choix pour le moment, réessaie plus tard." },
      { status: 503 }
    );
  }
  return NextResponse.json({ ok: true, off: parsed.data.off });
}
