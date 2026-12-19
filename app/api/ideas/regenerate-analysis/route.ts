import { NextResponse } from "next/server";

// Remplacé le 19/12 : l'analyse se met à jour toute seule (voir
// app/api/analyse/generate/route.ts). Il n'y a plus de bouton « Régénérer ».
export async function POST() {
  return NextResponse.json({ error: "L'analyse se met maintenant à jour toute seule." }, { status: 410 });
}
