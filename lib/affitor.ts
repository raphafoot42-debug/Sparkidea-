/**
 * Helper serveur pour communiquer avec l'API / Webhook Affitor côté serveur
 */
export async function trackAffitorSignup(data: {
  customerKey: string; // ID utilisateur unique de Spark Idea (user.id)
  email: string;
  clickId?: string;
}) {
  // Inscrit venu sans lien d'affiliation : rien à attribuer, donc RIEN n'est
  // envoyé à Affitor (24/12 : avant, l'email de chaque inscrit partait chez
  // Affitor, et sans clé il était écrit en clair dans les logs).
  if (!data.clickId) return;

  const programId = process.env.AFFITOR_PROGRAM_ID;
  const apiKey = process.env.AFFITOR_API_KEY;

  if (!apiKey || !programId) {
    console.log(`[Affitor] Inscription via un lien affilié (user=${data.customerKey}) : clés Affitor absentes, rien n'est envoyé.`);
    return;
  }

  try {
    const res = await fetch("https://api.affitor.com/v1/signups", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        program_id: programId,
        affitor_customer_key: data.customerKey,
        email: data.email,
        affitor_click_id: data.clickId,
      }),
      // L'inscription attend cet appel : si Affitor ne répond pas, on
      // abandonne au bout de 5 secondes au lieu de bloquer le nouveau client.
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      console.error(`[Affitor] Erreur API signup (${res.status}):`, await res.text());
    }
  } catch (err) {
    console.error("[Affitor] Échec de l'envoi du signup à Affitor :", err);
  }
}
