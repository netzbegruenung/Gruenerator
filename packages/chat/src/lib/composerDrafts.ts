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
  const value: StoredDraft = { text, savedAt: now };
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
    const { text, savedAt } = value as Record<string, unknown>;
    return typeof text === 'string' && typeof savedAt === 'number' ? { text, savedAt } : null;
  } catch {
    return null;
  }
}

export function loadDraft(remoteId: string, now: number = Date.now()): string | null {
  const store = storage();
  const raw = store?.getItem(keyOf(remoteId));
  if (!store || raw == null) return null;
  const draft = parseDraft(raw);
  if (!draft || now - draft.savedAt > DRAFT_MAX_AGE_MS) {
    store.removeItem(keyOf(remoteId));
    return null;
  }
  return draft.text;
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
