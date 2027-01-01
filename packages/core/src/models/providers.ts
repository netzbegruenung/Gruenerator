/**
 * Die Anbieter, die ein Modell bedienen können — als reine Daten, damit
 * Routen (`routes.ts`) und Katalog sie nennen können, ohne die Server-Seite
 * zu kennen. Gebaut werden die Clients in `apps/api/services/ai/providers.ts`.
 *
 * `cortecs` ist ein ROUTER: er vermittelt Modelle an Unterauftragnehmer
 * weiter, gemessen u. a. an Scaleway (Header `x-cortecs-provider`). Scaleway
 * selbst ist seit 01.10.2026 kein direkter Anbieter mehr.
 *
 * Wer einen Anbieter ergänzt: die meisten Switches im API tragen einen
 * `default`-Zweig, der Compiler findet die Stellen also nicht von selbst. Die
 * erschöpfenden (`Record<ProviderName, …>` in services/ai/execution/execute.ts
 * und services/ai/modelDiscovery.ts) schon.
 */
export const PROVIDER_NAMES = [
  'mistral',
  'litellm',
  'melious',
  'greenpt',
  'cortecs',
  'hetzner',
] as const;

export type ProviderName = (typeof PROVIDER_NAMES)[number];
