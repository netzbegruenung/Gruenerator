import {
  resolveSharepicSizes,
  type SharepicFormat,
  type SharepicSize,
  sharepicSizeLabel,
} from '@gruenerator/contracts';

/**
 * The sizes the client of this turn can show. A state without the field (one saved
 * before it existed and resumed) is a client that never declared any: the legacy pair.
 */
export function allowedSharepicSizes(state: {
  sharepicSizes?: readonly SharepicSize[] | undefined;
}): readonly SharepicSize[] {
  return state.sharepicSizes ?? resolveSharepicSizes(null);
}

/** Said when an edit would put a size on a card that this app version cannot show. */
export function sizeUnavailableText(size: SharepicSize, allowed: readonly SharepicSize[]): string {
  return `Die Größe ${size} gibt es in dieser App-Version noch nicht – dafür braucht es ein Update der App. Biete eine der Größen ${allowed.join(', ')} an.`;
}

/** The refusal for a redraft of a sharepic whose own size the client cannot show; null if it can. */
export function priorSizeRefusal(
  format: SharepicFormat | undefined,
  allowed: readonly SharepicSize[]
): string | null {
  const size = sharepicSizeLabel(format);
  return allowed.includes(size)
    ? null
    : `Dieses Sharepic hat die Größe ${size}, die diese App-Version noch nicht anzeigen kann – dafür braucht es ein Update der App. Ändere es bitte im Web oder setze es mit „Größe ${allowed[0]}“ zurück.`;
}
