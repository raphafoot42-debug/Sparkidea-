import { AsyncLocalStorage } from "node:async_hooks";
import type Anthropic from "@anthropic-ai/sdk";

// Compteur de tokens réels (19/12) : chaque appel à Claude renvoie le nombre
// exact de tokens lus et écrits (« usage »). trackedAnthropic() branche ce
// compteur sur un client Anthropic ; countTokens() additionne tout ce que
// les appels faits PENDANT une action ont consommé (voir lib/usage.ts).
// Fichier serveur uniquement.

type Usage = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

const store = new AsyncLocalStorage<{ tokens: number }>();

export function tokensOf(usage: Usage | null | undefined): number {
  if (!usage) return 0;
  return (
    (usage.input_tokens ?? 0) +
    (usage.output_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0)
  );
}

/** Exécute fn et renvoie son résultat avec le total de tokens consommés par Claude. */
export async function countTokens<T>(fn: () => Promise<T>): Promise<{ result: T; tokens: number }> {
  const box = { tokens: 0 };
  const result = await store.run(box, fn);
  return { result, tokens: box.tokens };
}

/** Branche le compteur sur un client Anthropic (à la création du client). */
export function trackedAnthropic<T extends Anthropic>(client: T): T {
  const original = client.messages.create.bind(client.messages);
  const wrapped = ((...args: Parameters<typeof original>) => {
    const promise = original(...args);
    const box = store.getStore();
    if (box) {
      Promise.resolve(promise)
        .then((message) => {
          box.tokens += tokensOf((message as { usage?: Usage } | null)?.usage);
        })
        .catch(() => undefined);
    }
    return promise;
  }) as typeof client.messages.create;
  client.messages.create = wrapped;
  return client;
}
