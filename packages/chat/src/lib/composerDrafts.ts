/**
 * Ungesendeter Composer-Text je Thread, damit ein Thread-Wechsel oder ein
 * Reload ihn nicht verwirft. Schlüssel ist die `remoteId` des Threads; ein
 * Thread ohne `remoteId` (vor dem ersten Senden) und ein temporärer Chat
 * speichern nie (entscheidet `useComposerDraftPersistence`).
 *
 * F0: `DRAFT_KEY_PREFIX` und die Form `{ text, savedAt }` liegen im
 * localStorage der Leute und werden nie umbenannt.
 */
export const DRAFT_KEY_PREFIX = 'gruenerator:chat-draft:';
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredDraft {
  text: string;
  savedAt: number;
  /**
   * Nur an Texten aus `offerDraft`: die früheren, unberührten Angebote, die
   * dieses ersetzt. Steht eines davon noch im Eingabefeld, weicht es. Tippt die
   * Person, schreibt `saveDraft` ohne das Feld, und der Text gehört ihr.
   */
  offeredOver?: string[];
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    // Gesperrter Speicher (Privatmodus, Richtlinie): dann eben ohne Entwürfe.
    return null;
  }
}

function keyOf(remoteId: string): string {
  return `${DRAFT_KEY_PREFIX}${remoteId}`;
}

export function saveDraft(remoteId: string, text: string, now: number = Date.now()): void {
  const store = storage();
  if (!store) return;
  if (text === '') {
    store.removeItem(keyOf(remoteId));
    return;
  }
  write(store, remoteId, { text, savedAt: now });
}

function write(store: Storage, remoteId: string, value: StoredDraft): void {
  try {
    store.setItem(keyOf(remoteId), JSON.stringify(value));
  } catch {
    // Kontingent voll: der Entwurf ist verzichtbar, der Chat nicht.
  }
}

function parseDraft(raw: string): StoredDraft | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { text, savedAt, offeredOver } = value as Record<string, unknown>;
    if (typeof text !== 'string' || typeof savedAt !== 'number') return null;
    return {
      text,
      savedAt,
      ...(Array.isArray(offeredOver) && {
        offeredOver: offeredOver.filter((t): t is string => typeof t === 'string'),
      }),
    };
  } catch {
    return null;
  }
}

function read(remoteId: string, now: number): StoredDraft | null {
  const store = storage();
  const raw = store?.getItem(keyOf(remoteId));
  if (!store || raw == null) return null;
  const draft = parseDraft(raw);
  if (!draft || now - draft.savedAt > DRAFT_MAX_AGE_MS) {
    store.removeItem(keyOf(remoteId));
    return null;
  }
  return draft;
}

export function loadDraft(remoteId: string, now: number = Date.now()): string | null {
  return read(remoteId, now)?.text ?? null;
}

/**
 * Legt einer Person einen Text ins Eingabefeld eines bestehenden Chats, der
 * beim Öffnen erscheint. Was sie selbst angefangen hat, bleibt stehen: dann
 * ändert sich nichts und die Antwort ist `false`.
 */
export function offerDraft(remoteId: string, text: string, now: number = Date.now()): boolean {
  const current = read(remoteId, now);
  if (current && !current.offeredOver) return false;
  const store = storage();
  if (store) {
    const offeredOver = current ? [...(current.offeredOver ?? []), current.text] : [];
    write(store, remoteId, { text, savedAt: now, offeredOver });
  }
  return true;
}

/** Was beim Öffnen ins Eingabefeld gehört, in dem gerade `current` steht; `null` = so lassen. */
export function draftToRestore(
  remoteId: string,
  current: string,
  now: number = Date.now()
): string | null {
  const draft = read(remoteId, now);
  if (!draft) return null;
  return current === '' || draft.offeredOver?.includes(current) ? draft.text : null;
}

export function clearDraft(remoteId: string): void {
  storage()?.removeItem(keyOf(remoteId));
}

let generation = 0;

/**
 * Zählt die Aufrufe von `clearAllDrafts`. Ein entprellter Schreibvorgang aus
 * einer älteren Generation (getippt, dann abgemeldet) wird verworfen.
 */
export function draftGeneration(): number {
  return generation;
}

/** Beim Abmelden: kein Entwurf überlebt das Konto auf einem geteilten Rechner. */
export function clearAllDrafts(): void {
  generation += 1;
  const store = storage();
  if (!store) return;
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key?.startsWith(DRAFT_KEY_PREFIX)) keys.push(key);
  }
  for (const key of keys) store.removeItem(key);
}
