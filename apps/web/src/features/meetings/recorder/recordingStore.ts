/**
 * Recordings made in this browser, until the server has a transcript of them.
 * The sound goes in piece by piece, so a crash or a reload costs a few seconds.
 *
 * Small on purpose: authStore imports it to delete everything on sign-out.
 */
const DB_NAME = 'gruenerator-meetings';
const RECORDINGS = 'recordings';
const CHUNKS = 'chunks';
export const KEPT_MS = 7 * 24 * 60 * 60 * 1000;

export interface StoredRecording {
  id: string;
  /** Only offered to this account again. */
  userId: string;
  /** Unix time in seconds, as the Mac app counts. */
  startedAt: number;
  seconds: number;
  mimeType: string;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB'));
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB'));
  });

const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
  });

async function withDb<T>(run: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const open = indexedDB.open(DB_NAME, 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore(RECORDINGS, { keyPath: 'id' });
    open.result.createObjectStore(CHUNKS, { keyPath: ['id', 'index'] });
  };
  const db = await answer(open);
  try {
    return await run(db);
  } finally {
    db.close();
  }
}

const chunksOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

export const recordingStore = {
  create: (recording: StoredRecording): Promise<void> =>
    withDb((db) => {
      const tx = db.transaction(RECORDINGS, 'readwrite');
      tx.objectStore(RECORDINGS).put(recording);
      return done(tx);
    }),

  /** False when the recording is gone: deleted or signed out, maybe in another tab. */
  append: (id: string, index: number, sound: Blob, seconds: number): Promise<boolean> =>
    withDb(async (db) => {
      const data = await sound.arrayBuffer();
      const tx = db.transaction([RECORDINGS, CHUNKS], 'readwrite');
      const finished = done(tx);
      const recordings = tx.objectStore(RECORDINGS);
      const recording = (await answer(recordings.get(id))) as StoredRecording | undefined;
      if (recording) {
        tx.objectStore(CHUNKS).put({ id, index, data });
        recordings.put({ ...recording, seconds });
      }
      await finished;
      return !!recording;
    }),

  list: (): Promise<StoredRecording[]> =>
    withDb((db) =>
      answer(
        db.transaction(RECORDINGS).objectStore(RECORDINGS).getAll() as IDBRequest<StoredRecording[]>
      )
    ),

  read: (recording: StoredRecording): Promise<Blob> =>
    withDb(async (db) => {
      const chunks = (await answer(
        db.transaction(CHUNKS).objectStore(CHUNKS).getAll(chunksOf(recording.id))
      )) as { data: ArrayBuffer }[];
      return new Blob(
        chunks.map(({ data }) => data),
        { type: recording.mimeType }
      );
    }),

  remove: (id: string): Promise<void> =>
    withDb((db) => {
      const tx = db.transaction([RECORDINGS, CHUNKS], 'readwrite');
      tx.objectStore(RECORDINGS).delete(id);
      tx.objectStore(CHUNKS).delete(chunksOf(id));
      return done(tx);
    }),

  clear: (): Promise<void> =>
    withDb((db) => {
      const tx = db.transaction([RECORDINGS, CHUNKS], 'readwrite');
      tx.objectStore(RECORDINGS).clear();
      tx.objectStore(CHUNKS).clear();
      return done(tx);
    }),
};
