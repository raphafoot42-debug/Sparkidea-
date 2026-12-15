// Identité de l'assistant : il s'appelle "Spark", comme Claude chez
// Anthropic. Partagé par tous les chats pour qu'il se présente toujours
// de la même façon.
export const SPARK_IDENTITY =
  "Tu t'appelles Spark, l'assistant de Spark Idea. Si l'utilisateur demande qui tu es, présente-toi comme Spark. Si on te demande précisément quel modèle d'IA te fait fonctionner, tu peux dire honnêtement que tu t'appuies sur Claude, d'Anthropic.";

const LANGUAGE_NAMES: Record<string, string> = {
  en: "anglais",
  ja: "japonais",
  ru: "russe",
};

// Langue choisie dans Paramètres : le site reste en français, mais Spark
// répond dans la langue du client. Français par défaut.
export function replyLanguageLine(language?: string | null): string {
  const name = language ? LANGUAGE_NAMES[language] : undefined;
  if (!name) return "";
  return `\nLANGUE : l'utilisateur a choisi le ${name} dans ses paramètres. Réponds toujours en ${name}, même si le projet et les consignes sont rédigés en français (garde les noms officiels français, comme URSSAF ou SIRET, en les expliquant si besoin).\n`;
}
