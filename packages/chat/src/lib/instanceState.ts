/**
 * Which instance the host app runs as, for the parts of this package that need
 * to know.
 *
 * Injected by the host rather than read from the environment: this package is
 * built into the web bundle and the React Native binary alike, and neither
 * shares a way to read the other's config. Defaults to the conservative
 * production selection, so a host that never calls the setter behaves as it did
 * before instances existed.
 *
 * It sits in its own module because both `mentionables.ts` and `agents.ts` need
 * it and `mentionables.ts` already imports `agents.ts` — keeping it in either
 * would close an import cycle, and the one that closed it left `agentsList`
 * undefined at module-init time.
 */
import { DEFAULT_INSTANCE_ID, getInstance, type InstanceId } from '@gruenerator/shared/instances';
import { createProductText, getProduct, isAllowed } from '@gruenerator/shared/products';

let mentionInstance: InstanceId = DEFAULT_INSTANCE_ID;

export function setMentionInstance(instanceId: InstanceId): void {
  mentionInstance = instanceId;
}

export function getMentionInstance(): InstanceId {
  return mentionInstance;
}

function currentProduct() {
  return getProduct(getInstance(mentionInstance).product);
}

export function getProductName(): string {
  return currentProduct().name;
}

/** The product name inside a sentence, accusative: „den Grünerator“, „Greendesk“. */
export function getProductPhrase(): string {
  const product = currentProduct();
  return product.id === 'gruenerator' ? 'den Grünerator' : product.name;
}

/** Our copy in the words of the host's product; call it while rendering, not at module load. */
export function productText(text: string): string {
  return createProductText(currentProduct())(text);
}

/** Accessible name of the message field. */
export function getMessageInputLabel(): string {
  return `Nachricht an ${getProductPhrase()}`;
}

/** Dictation and reading aloud need the voice API, which not every product serves. */
export function hasVoiceApi(): boolean {
  return isAllowed(currentProduct().apiPrefixes, '/api/voice/realtime');
}

/** Whether every AI request takes a slot of the person's daily quota. */
export function isMeteredProduct(): boolean {
  return currentProduct().metered;
}

/** Whether files can come from a connected cloud. */
export function hasCloudFiles(): boolean {
  return isAllowed(currentProduct().apiPrefixes, '/api/nextcloud');
}

/** Whether sharepics and videos can be made here. */
export function hasStudio(): boolean {
  return isAllowed(currentProduct().webPaths, '/studio');
}

/** Whether people can set up roles, each with its own instructions. */
export function offersRoles(): boolean {
  return isAllowed(currentProduct().settingsTabs, 'rollen');
}

/** Whether Friends, the chats that write first, exist here. */
export function hasFriends(): boolean {
  return isAllowed(currentProduct().apiPrefixes, '/api/friends');
}

/** Where recipes are browsed: the marketplace, or the own ones without it. */
export function getRecipeLibraryPath(): string {
  return isAllowed(currentProduct().webPaths, '/marktplatz')
    ? '/marktplatz?art=rezepte'
    : '/projekte?tab=rezepte';
}
