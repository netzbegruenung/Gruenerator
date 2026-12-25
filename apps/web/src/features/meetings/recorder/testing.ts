/** Test doubles for microphone, MediaRecorder and the IndexedDB store: jsdom has none of them. */
import { type StoredRecording } from './recordingStore';

export const fakeRecordings = new Map<string, StoredRecording & { sound: string }>();

export const fakeRecordingStore = {
  create: async (recording: StoredRecording) => {
    fakeRecordings.set(recording.id, { ...recording, sound: '' });
  },
  append: async (id: string, _index: number, sound: { text: string }, seconds: number) => {
    const known = fakeRecordings.get(id);
    if (known) fakeRecordings.set(id, { ...known, seconds, sound: known.sound + sound.text });
    return !!known;
  },
  list: async (): Promise<StoredRecording[]> => [...fakeRecordings.values()],
  read: async ({ id, mimeType }: StoredRecording) =>
    new Blob([fakeRecordings.get(id)?.sound ?? ''], { type: mimeType }),
  remove: async (id: string) => {
    fakeRecordings.delete(id);
  },
  clear: async () => {
    fakeRecordings.clear();
  },
};

export class FakeMediaRecorder {
  static last: FakeMediaRecorder | null = null;
  static isTypeSupported = (type: string) => type.startsWith('audio/webm');
  state = 'inactive';
  ondataavailable: ((event: { data: { size: number; text: string } }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    FakeMediaRecorder.last = this;
  }
  start() {
    this.state = 'recording';
  }
  pause() {
    this.state = 'paused';
  }
  resume() {
    this.state = 'recording';
  }
  emit(text: string) {
    this.ondataavailable?.({ data: { size: text.length, text } });
  }
  stop() {
    this.state = 'inactive';
    setTimeout(() => {
      this.emit('rest');
      this.onstop?.();
    });
  }
}

let track = { live: false, enabled: true, onended: null as (() => void) | null };
let permission: Promise<void> = Promise.resolve();

export const microphone = {
  isOn: () => track.live,
  hears: () => track.live && track.enabled,
  unplug: () => {
    track.live = false;
    track.onended?.();
  },
  holdPermission: (): (() => void) => {
    let allow = () => {};
    permission = new Promise((resolve) => (allow = resolve));
    return allow;
  },
};

export function installFakeMicrophone(error: DOMException | null = null): void {
  permission = Promise.resolve();
  Object.assign(globalThis, { MediaRecorder: FakeMediaRecorder });
  globalThis.indexedDB ??= {} as IDBFactory;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async () => {
        await permission;
        if (error) throw error;
        const mine = { live: true, enabled: true, onended: null, stop: () => (mine.live = false) };
        track = mine;
        return { getTracks: () => [mine], getAudioTracks: () => [mine] };
      },
    },
  });
}
