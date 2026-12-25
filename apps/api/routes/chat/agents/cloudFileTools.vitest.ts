/**
 * `cloud_files` gegen einen erfundenen Provider — kein Netz, keine Datenbank.
 *
 * Der Zuschnitt ist der Punkt: der Provider und die Wurzelliste kommen über
 * `ctx` herein, damit dieser Test jede Aktion durchspielen kann, ohne dass eine
 * Wolke oder eine Postgres-Instanz existiert.
 */
import { describe, expect, it, vi } from 'vitest';

import { NextcloudHttpError } from '../../../services/api-clients/nextcloudApiClient.js';
import { createSourceRegistry } from '../services/agenticLoop/sourceRegistry.js';

import { CloudAccessError } from '../../../services/files/index.js';
import { NoTextExtractedError } from '../../../services/OcrService/errors.js';
import { ocrService } from '../../../services/OcrService/index.js';
import {
  makeCloudFilesTool,
  type AttachedNotebookFolder,
  type CloudToolCtx,
} from './cloudFileTools.js';

// `emitToolConfirmAction` legt die Karte in Redis ab. Ohne erreichbares Redis
// wirft der Client nicht, er antwortet nie — der Test lief auf der CI darum in
// den 5-s-Timeout, während er lokal (Redis läuft) grün war. Gemockt wird nur
// der Speicher: `emitToolConfirmAction` selbst bleibt echt, damit die
// Karte samt `CONFIRM_ACTION_CONFIG`-Eintrag weiter geprüft wird.
vi.mock('../services/pendingActionStore.js', () => ({
  pendingActionStore: { store: async () => {} },
}));

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { CloudFileProvider, CloudListing, CloudRoot } from '../../../services/files/index.js';
import type { SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';
import type { SSEWriter } from '../services/sseHelpers.js';

type ToolResult = Record<string, unknown>;

/** Der Text, den der Schreiber im Quellenblock sieht. */
function sourceText(registered: unknown[], index = 0): string {
  const results = registered[index] as Array<{ content: string }>;
  return results.map((r) => r.content).join('\n');
}

const ROOT: CloudRoot = {
  connectionId: 'link-1',
  providerId: 'nextcloud-share',
  label: 'Anträge',
  host: 'wolke.netzbegruenung.de',
  origin: 'own',
  isActive: true,
  secret: 'https://wolke.netzbegruenung.de/s/AbCdEf',
};

const SECOND_ROOT: CloudRoot = {
  ...ROOT,
  connectionId: 'link-2',
  label: 'Presse',
  secret: 'https://wolke.netzbegruenung.de/s/ZyXwVu',
};

function listing(partial: Partial<CloudListing> = {}): CloudListing {
  return { entries: [], folderCount: 0, depthLimited: false, truncated: false, ...partial };
}

function entry(name: string, over: Partial<CloudListing['entries'][number]> = {}) {
  return {
    path: name,
    name: name.split('/').pop() ?? name,
    isDirectory: false,
    size: 2048,
    mimeType: null,
    lastModified: null,
    etag: 'e1',
    isSupported: true,
    ...over,
  };
}

function makeCtx(
  provider: Partial<CloudFileProvider>,
  opts: {
    roots?: CloudRoot[];
    userId?: string | null;
    attachedWebpageUrls?: string[];
    folders?: AttachedNotebookFolder[];
    foldersThrow?: boolean;
    /** Der getippte Nachrichtentext — für Links, die NICHT angehängt sind. */
    userText?: string;
    writer?: CloudToolCtx['writer'];
    artifactFiles?: CloudToolCtx['artifactFiles'];
    threadId?: string | null;
    mcp?: boolean;
    headlessAllowWrites?: boolean;
  } = {}
) {
  const notes: Array<[string, string]> = [];
  const registered: unknown[] = [];
  const registerOpts: unknown[] = [];
  const sseEvents: Array<[string, unknown]> = [];
  const sourceRegistry = {
    note: (title: string, content: string) => notes.push([title, content]),
    register: (results: unknown, o?: unknown) => {
      registered.push(results);
      registerOpts.push(o);
      return '[1] Auszug';
    },
  } as unknown as SourceRegistry;
  const sse = {
    send: (event: string, payload: unknown) => sseEvents.push([event, payload]),
    rendersConfirmAction: () => true,
    acceptsAnotherConfirmCard: () => true,
  } as unknown as SSEWriter;
  const state = {
    agentConfig: { userId: opts.userId === undefined ? 'user-1' : opts.userId },
    attachedWebpageUrls: opts.attachedWebpageUrls ?? [],
    ...(opts.userText ? { lastUserTextNoMentions: opts.userText } : {}),
    ...(opts.mcp ? { confirmMode: 'mcp' } : {}),
    ...(opts.headlessAllowWrites ? { headlessAllowWrites: true } : {}),
  } as unknown as ChatGraphState;

  const tool = makeCloudFilesTool({
    state,
    sse,
    threadId: opts.threadId === undefined ? 'thread-1' : opts.threadId,
    sourceRegistry,
    ...(opts.writer ? { writer: opts.writer } : {}),
    ...(opts.artifactFiles ? { artifactFiles: opts.artifactFiles } : {}),
    provider: { id: 'nextcloud-share', ...provider } as CloudFileProvider,
    listRoots: async () => opts.roots ?? [ROOT],
    listNotebookFolders: async () => {
      if (opts.foldersThrow) throw new Error('qdrant weg');
      return opts.folders ?? [];
    },
  });
  const run = async (args: Record<string, unknown>): Promise<ToolResult> =>
    (await (tool.execute as (a: unknown, o: unknown) => Promise<ToolResult>)(
      { recursive: false, ...args },
      {}
    )) ?? {};
  return { run, notes, registered, registerOpts, sseEvents, tool };
}

describe('list_connections', () => {
  it('names the connections and their host', async () => {
    const { run } = makeCtx({}, { roots: [ROOT, SECOND_ROOT] });
    const result = await run({ action: 'list_connections' });
    expect(result.connectionCount).toBe(2);
    expect(result.connections).toEqual([
      {
        connectionId: 'link-1',
        provider: 'nextcloud-share',
        label: 'Anträge',
        host: 'wolke.netzbegruenung.de',
        origin: 'own',
        folders: [],
      },
      {
        connectionId: 'link-2',
        provider: 'nextcloud-share',
        label: 'Presse',
        host: 'wolke.netzbegruenung.de',
        origin: 'own',
        folders: [],
      },
    ]);
  });

  /**
   * Der Kern der Reparatur (live 01.09.2026).
   *
   * Ging die Verbindungsliste über `note()`, landete sie im Prompt unter
   * „VORGÄNGE IN DIESEM TURN (… KEINE Quellen)" — und weil damit `freshSize` 0
   * blieb, bekam der Schreiber zusätzlich die Anweisung, er habe nicht
   * recherchiert und solle sagen, er müsse nachschlagen. Genau das tat er.
   */
  it('registers the connections as a source instead of a process note', async () => {
    const { run, notes, registered, registerOpts } = makeCtx({}, { roots: [ROOT] });
    await run({ action: 'list_connections' });
    expect(notes).toHaveLength(0);
    expect(registered).toHaveLength(1);
    expect(sourceText(registered)).toContain('Anträge');
    expect(sourceText(registered)).toContain('wolke.netzbegruenung.de');
    // Ohne angehobenes Mass schneidet die Registry bei 1500 Zeichen still ab.
    expect(registerOpts[0]).toEqual({ snippetChars: 4000 });
  });

  it('names the notebooks a folder is attached to, under the right connection', async () => {
    const { run, registered } = makeCtx(
      {},
      {
        roots: [ROOT, SECOND_ROOT],
        folders: [
          {
            shareLinkId: 'link-1',
            folderPath: 'Anträge/2026',
            folderName: '2026',
            notebook: 'Kreisverband',
            includeSubfolders: true,
          },
        ],
      }
    );
    const result = await run({ action: 'list_connections' });
    const connections = result.connections as Array<Record<string, unknown>>;
    expect(connections[0].folders).toEqual([
      {
        folderPath: 'Anträge/2026',
        folderName: '2026',
        notebook: 'Kreisverband',
        includeSubfolders: true,
      },
    ]);
    expect(connections[1].folders).toEqual([]);
    expect(sourceText(registered)).toContain('Kreisverband');
  });

  // Verbindungen liegen in Postgres, die Ordner in Qdrant. Fällt der eine
  // Speicher aus, bleibt „diese Verbindungen hast du" die richtige Antwort.
  it('still answers the connections when the notebook lookup fails', async () => {
    const { run, registered } = makeCtx({}, { roots: [ROOT], foldersThrow: true });
    const result = await run({ action: 'list_connections' });
    expect(result.connectionCount).toBe(1);
    expect(String(result.note)).toContain('nicht laden');
    expect(sourceText(registered)).toContain('Anträge');
  });

  // Die teuerste Ausfallform wäre eine erfundene Fehlanzeige. Ohne Verbindung
  // muss die Antwort sagen, dass keine da ist — und wie eine entsteht.
  it('says there is no connection instead of returning an empty list silently', async () => {
    const { run, registered } = makeCtx({}, { roots: [] });
    const result = await run({ action: 'list_connections' });
    expect(result.connectionCount).toBe(0);
    expect(String(result.note)).toContain('keine Wolke verbunden');
    // Eine Fehlanzeige ist kein Material: als Quelle eingetragen würde sie als
    // Recherche dieses Turns persistiert (siehe `sourceRegistry.note`).
    expect(registered).toHaveLength(0);
  });

  it('refuses without a signed-in person', async () => {
    const { run } = makeCtx({}, { userId: null });
    expect(String((await run({ action: 'list_connections' })).error)).toContain('Nutzer-Sitzung');
  });
});

describe('list', () => {
  it('renders a folder listing with paths the model can pass back', async () => {
    const { run } = makeCtx({
      list: async () =>
        listing({
          entries: [entry('Reden', { isDirectory: true, isSupported: false }), entry('a.pdf')],
          folderCount: 1,
        }),
    });
    const result = await run({ action: 'list', path: '' });
    expect(result.connection).toBe('Anträge');
    expect(result.entries).toEqual([
      { path: 'Reden', name: 'Reden', isDirectory: true, readable: false, info: 'Ordner' },
      { path: 'a.pdf', name: 'a.pdf', isDirectory: false, readable: true, info: '2 KB' },
    ]);
  });

  it('states truncation and depth limits rather than looking complete', async () => {
    const { run } = makeCtx({
      list: async () => listing({ entries: [entry('a.pdf')], truncated: true, depthLimited: true }),
    });
    const note = String((await run({ action: 'list', recursive: true })).note);
    expect(note).toContain('unvollständig');
    expect(note).toContain('Unterordner');
  });

  // Der Pfad muss mit in die Quelle: ohne ihn kann der Schreiber den Ordner
  // benennen, aber nichts daraus zitieren und keinen Folgeaufruf vorbereiten.
  it('registers the entries with their paths as a source', async () => {
    const { run, notes, registered } = makeCtx({
      list: async () =>
        listing({
          entries: [entry('Reden', { isDirectory: true, isSupported: false }), entry('a.pdf')],
          folderCount: 1,
        }),
    });
    await run({ action: 'list', path: '' });
    expect(notes).toHaveLength(0);
    expect(sourceText(registered)).toContain('Reden/');
    expect(sourceText(registered)).toContain('a.pdf — a.pdf (2 KB)');
  });

  // Eine stumm abgeschnittene Liste sieht aus wie eine vollständige — deshalb
  // muss die Kürzungs-Notiz auch den Schreiber erreichen, nicht nur die Karte.
  it('carries the truncation note into the registered source', async () => {
    const { run, registered } = makeCtx({
      list: async () => listing({ entries: [entry('a.pdf')], truncated: true, depthLimited: true }),
    });
    await run({ action: 'list', recursive: true });
    expect(sourceText(registered)).toContain('unvollständig');
  });

  it('reports an empty folder as a note, not as a source', async () => {
    const { run, notes, registered } = makeCtx({ list: async () => listing() });
    await run({ action: 'list', path: 'Leer' });
    expect(registered).toHaveLength(0);
    expect(String(notes[0][1])).toContain('leer');
  });

  it('asks for a connectionId when there is more than one connection', async () => {
    const { run } = makeCtx({ list: async () => listing() }, { roots: [ROOT, SECOND_ROOT] });
    const result = await run({ action: 'list' });
    expect(String(result.error)).toContain('connectionId');
    expect(String(result.error)).toContain('link-2');
  });

  it('turns a provider failure into an error the loop can read', async () => {
    const { run } = makeCtx({
      list: async () => {
        throw new Error('WebDAV 503');
      },
    });
    expect(String((await run({ action: 'list' })).error)).toContain('WebDAV 503');
  });
});

describe('find', () => {
  it('passes name and extensions through to the provider', async () => {
    const find = vi.fn(async () => listing({ entries: [entry('Reden/x.pdf')] }));
    const { run } = makeCtx({ find });
    const result = await run({ action: 'find', name: 'x', extensions: ['pdf'] });
    expect(find).toHaveBeenCalledWith(ROOT, { name: 'x', extensions: ['pdf'] });
    expect(result.entryCount).toBe(1);
  });

  it('registers the hits and reports a miss as a note', async () => {
    const hit = makeCtx({ find: async () => listing({ entries: [entry('Reden/x.pdf')] }) });
    await hit.run({ action: 'find', name: 'x' });
    expect(hit.notes).toHaveLength(0);
    expect(sourceText(hit.registered)).toContain('Reden/x.pdf');

    const miss = makeCtx({ find: async () => listing() });
    await miss.run({ action: 'find', name: 'x' });
    expect(miss.registered).toHaveLength(0);
    expect(String(miss.notes[0][1])).toContain('kein Treffer');
  });

  it('needs something to search for', async () => {
    const { run } = makeCtx({ find: async () => listing() });
    expect(String((await run({ action: 'find' })).error)).toContain('name');
  });
});

describe('find below a subfolder', () => {
  it('passes path through as the start folder', async () => {
    const find = vi.fn(async () => listing());
    const { run } = makeCtx({ find });
    await run({ action: 'find', name: 'x', path: 'Gremien/2026' });
    expect(find).toHaveBeenCalledWith(ROOT, { name: 'x', path: 'Gremien/2026' });
  });
});

describe('search', () => {
  it('searches file contents below path and grounds every hit as a citable source', async () => {
    const list = vi.fn(async () =>
      listing({
        entries: [
          entry('Gremien/2026/03/Protokoll.md'),
          entry('Gremien/2026/03/Andere.md'),
          entry('Gremien/Scan.png'),
        ],
      })
    );
    const read = vi.fn(async (_root: CloudRoot, path: string) => ({
      buffer: Buffer.from(
        path.endsWith('Protokoll.md') ? 'Beschluss zum Radweg am Markt' : 'Haushalt'
      ),
      mimeType: 'text/markdown',
      size: 30,
    }));
    const { run, registered } = makeCtx({ list, read });
    const result = await run({ action: 'search', query: 'radweg', path: 'Gremien' });

    expect(list).toHaveBeenCalledWith(ROOT, 'Gremien', { recursive: true });
    expect(result.hitCount).toBe(1);
    expect(result.searchedFiles).toBe(2);
    expect(result.hits).toEqual([{ path: 'Gremien/2026/03/Protokoll.md', occurrences: 1 }]);
    // Der Text geht in die Registry, nicht ins Ergebnis.
    expect(JSON.stringify(result)).not.toContain('Markt');
    expect(sourceText(registered)).toContain('Beschluss zum Radweg am Markt');
    expect(String(result.note)).toContain('Scans oder Bilder');
  });

  it('turns a miss into a note that says how much was searched', async () => {
    const { run, notes } = makeCtx({
      list: async () => listing({ entries: [entry('a.txt')] }),
      read: async () => ({ buffer: Buffer.from('nichts'), mimeType: 'text/plain', size: 6 }),
    });
    const result = await run({ action: 'search', query: 'radweg' });
    expect(result.hitCount).toBe(0);
    expect(notes[0]?.[1]).toContain('Kein Treffer in 1 durchsuchten Dateien');
  });

  it('needs a query', async () => {
    const { run } = makeCtx({ list: async () => listing() });
    expect(String((await run({ action: 'search' })).error)).toContain('query');
  });
});

describe('read', () => {
  it('grounds the text in the source registry and returns the lean shape', async () => {
    const { run, registered } = makeCtx({
      read: async () => ({
        buffer: Buffer.from('Ein Antrag über Windkraft.'),
        mimeType: 'text/plain',
        size: 26,
      }),
    });
    const result = await run({ action: 'read', path: 'Reden/rede.txt' });
    expect(result.file).toBe('rede.txt');
    expect(result.sources).toBe('[1] Auszug');
    // Der Rohtext geht in die Registry, nicht in den Modellkontext.
    expect(JSON.stringify(result)).not.toContain('Windkraft');
    expect(registered).toHaveLength(1);
  });

  it('says so when nothing readable came out', async () => {
    const { run } = makeCtx({
      read: async () => ({ buffer: Buffer.from(''), mimeType: 'text/plain', size: 0 }),
    });
    const result = await run({ action: 'read', path: 'leer.txt' });
    expect(String(result.error)).toContain('kein Text');
  });

  it('says the same in German when OCR finds no text in a scan (#6823)', async () => {
    const spy = vi
      .spyOn(ocrService, 'extractTextFromDocument')
      .mockRejectedValue(new NoTextExtractedError());
    try {
      const { run, notes } = makeCtx({
        read: async () => ({
          buffer: Buffer.from('%PDF-1.4'),
          mimeType: 'application/pdf',
          size: 8,
        }),
      });
      const result = await run({ action: 'read', path: 'scan.pdf' });
      expect(String(result.error)).toContain('ließ sich kein Text gewinnen');
      expect(String(result.error)).not.toMatch(/Mistral|No text extracted/);
      expect(notes.map(([, content]) => content).join('\n')).not.toMatch(/Mistral/);
    } finally {
      spy.mockRestore();
    }
  });

  it('needs a path', async () => {
    const { run } = makeCtx({
      read: async () => ({ buffer: Buffer.from(''), mimeType: null, size: 0 }),
    });
    expect(String((await run({ action: 'read' })).error)).toContain('path');
  });
});

/**
 * Der Live-Ausfall vom 06.09.2026: `read` mit `path: 's/<token>'` lief mit dem
 * Token der GESPEICHERTEN Verbindung gegen einen fremden Share, der 401 kam
 * als nacktes „Request failed with status code 401" an, und weil der Fehler
 * nirgends geerdet war, erfand der Schreiber „ich kann keine externen Links
 * lesen". Diese Blöcke sichern alle drei Reparaturen.
 */
describe('share-URL path guard', () => {
  it('refuses a share-URL path on read without touching the provider', async () => {
    const read = vi.fn();
    const { run, notes } = makeCtx({ read });
    const result = await run({ action: 'read', path: 's/AbCdEf' });
    expect(String(result.error)).toContain('add_connection');
    expect(read).not.toHaveBeenCalled();
    expect(notes.some(([, content]) => content.includes('add_connection'))).toBe(true);
  });

  it('refuses a full share URL as a list path', async () => {
    const list = vi.fn();
    const { run } = makeCtx({ list });
    const result = await run({
      action: 'list',
      path: 'https://wolke.netzbegruenung.de/s/TESTTOKEN',
    });
    expect(String(result.error)).toContain('Freigabe-Link');
    expect(list).not.toHaveBeenCalled();
  });

  it('still accepts an ordinary folder path', async () => {
    const list = vi.fn(async () => listing());
    const { run } = makeCtx({ list });
    const result = await run({ action: 'list', path: 'Anträge/2026' });
    expect(result.error).toBeUndefined();
    expect(list).toHaveBeenCalled();
  });
});

describe('error classification', () => {
  function failingRead(status: number) {
    return makeCtx({
      read: async () => {
        throw new NextcloudHttpError(`status ${status}`, status);
      },
    });
  }

  it('tells the model the connection itself is dead on 401, and grounds it', async () => {
    const { run, notes } = failingRead(401);
    const result = await run({ action: 'read', path: 'rede.pdf' });
    expect(String(result.error)).toContain('Einstellungen → Wolke');
    expect(result.errorCode).toBe('invalid_link');
    // Die Erdung ist der Halluzinations-Fix: ohne sie sieht der Schreiber im
    // split-Modus vom Fehlschlag NICHTS.
    expect(notes.some(([title]) => title === 'Wolke-Zugriff fehlgeschlagen')).toBe(true);
  });

  it('names the upload-only share on 405', async () => {
    const { run } = failingRead(405);
    const result = await run({ action: 'read', path: 'rede.pdf' });
    expect(String(result.error)).toContain('Nur anzeigen');
    expect(result.errorCode).toBe('file_drop');
  });

  it('points at the path, not the connection, on 404', async () => {
    const { run } = failingRead(404);
    const result = await run({ action: 'read', path: 'gibtsnicht.pdf' });
    expect(String(result.error)).toContain('action="list"');
    expect(result.errorCode).toBe('not_found');
  });

  it('keeps the raw message for unclassified failures', async () => {
    const { run, notes } = makeCtx({
      list: async () => {
        throw new Error('WebDAV 503');
      },
    });
    const result = await run({ action: 'list' });
    expect(String(result.error)).toContain('WebDAV 503');
    expect(result.errorCode).toBeUndefined();
    expect(notes).toHaveLength(1);
  });

  it('spells out the reason when testing a saved file-drop connection', async () => {
    const { run, notes } = makeCtx({
      test: async () => ({ ok: false, errorCode: 'file_drop' as const }),
    });
    const result = await run({ action: 'test_connection' });
    expect(result.ok).toBe(false);
    expect(String(result.note)).toContain('Nur anzeigen');
    expect(notes[0][1]).toContain('Nur anzeigen');
  });

  it('mentions expiry for an unusable link', async () => {
    const { run } = makeCtx({
      test: async () => ({ ok: false, errorCode: 'invalid_link' as const }),
    });
    const result = await run({ action: 'add_connection', link: 'https://w.example/s/Tot123' });
    expect(String(result.note)).toContain('abgelaufen');
  });

  it('sends a protected share to the settings, never asks for the password in chat', async () => {
    const { run } = makeCtx({
      test: async () => ({ ok: false, errorCode: 'password_required' as const }),
    });
    const result = await run({ action: 'add_connection', link: 'https://w.example/s/Zu123' });
    expect(String(result.note)).toContain('passwortgeschützt');
    expect(String(result.note)).toContain('Einstellungen → Wolke');
    expect(String(result.note)).toContain('NICHT im Chat');
  });
});

describe('typed share links', () => {
  const TYPED = 'https://wolke.netzbegruenung.de/s/Getippt1';

  it('surfaces a link typed into the message text, like an attached one', async () => {
    const { tool } = makeCtx({}, { userText: `kannst du den link auslesen ${TYPED}` });
    expect(tool.description).toContain(TYPED);
  });

  it('uses the typed link for test_connection when the model names none', async () => {
    const test = vi.fn(async () => ({ ok: true, entryCount: 2 }));
    const { run } = makeCtx({ test }, { userText: `bitte prüfen: ${TYPED}` });
    await run({ action: 'test_connection' });
    expect(test).toHaveBeenCalledWith({ link: TYPED });
  });

  it('does not duplicate a link that is both attached and typed', async () => {
    const { tool } = makeCtx({}, { userText: `siehe ${TYPED}`, attachedWebpageUrls: [TYPED] });
    const description = typeof tool.description === 'string' ? tool.description : '';
    expect(description.split(TYPED).length - 1).toBe(1);
  });
});

describe('test_connection', () => {
  it('checks a raw link that is not saved yet', async () => {
    const test = vi.fn(async () => ({ ok: true, entryCount: 3 }));
    const { run } = makeCtx({ test });
    const result = await run({ action: 'test_connection', link: 'https://w.example/s/Tok123' });
    expect(test).toHaveBeenCalledWith({ link: 'https://w.example/s/Tok123' });
    expect(result.ok).toBe(true);
    expect(String(result.note)).toContain('3 Einträge');
  });

  it('checks a saved connection when no link is given', async () => {
    const test = vi.fn(async () => ({ ok: false, errorCode: 'forbidden' as const }));
    const { run } = makeCtx({ test });
    const result = await run({ action: 'test_connection' });
    expect(test).toHaveBeenCalledWith(ROOT);
    expect(result.ok).toBe(false);
  });

  // `connectionId` meint eine gespeicherte Verbindung — ein angehängter Link
  // darf da nicht dazwischenfahren, sonst prüft das Werkzeug etwas anderes,
  // als das Modell benannt hat.
  it('keeps a named connection even when a link is attached', async () => {
    const test = vi.fn(async () => ({ ok: true, entryCount: 1 }));
    const { run } = makeCtx(
      { test },
      {
        roots: [ROOT, SECOND_ROOT],
        attachedWebpageUrls: ['https://wolke.netzbegruenung.de/s/Angehaengt'],
      }
    );
    await run({ action: 'test_connection', connectionId: 'link-2' });
    expect(test).toHaveBeenCalledWith(SECOND_ROOT);
  });
});

describe('add_connection', () => {
  it('tests first, then asks — and creates nothing on its own', async () => {
    const test = vi.fn(async () => ({ ok: true, entryCount: 7 }));
    const { run, sseEvents } = makeCtx({ test });
    const result = await run({
      action: 'add_connection',
      link: 'https://wolke.netzbegruenung.de/s/NewTok',
      label: 'Kreisverband',
    });

    expect(test).toHaveBeenCalledWith({ link: 'https://wolke.netzbegruenung.de/s/NewTok' });
    expect(result.needsConfirmation).toBe(true);

    const [event, payload] = sseEvents[0];
    expect(event).toBe('confirm_action');
    const card = payload as { type: string; metadata: Array<{ key: string; value: string }> };
    expect(card.type).toBe('add_cloud_connection');
    // Die Karte muss zeigen, was freigegeben wird — sonst ist die Zustimmung blind.
    expect(card.metadata).toContainEqual({ key: 'Wolke', value: 'wolke.netzbegruenung.de' });
    expect(card.metadata).toContainEqual({
      key: 'Inhalt',
      value: '7 Einträge im Wurzelordner',
    });
    expect(card.metadata).toContainEqual({
      key: 'Zugriff',
      value: 'lesend (Ablegen lässt sich unter Einstellungen → Wolke einschalten)',
    });
  });

  // Über `@link` angehängte Links stehen NICHT im Nachrichtentext — ohne diese
  // beiden Stücke (Beschreibung + Rückfall) wäre ein so angehängter
  // Freigabe-Link seit dem `scrape_url`-Ausschluss ein stiller Blindgänger.
  it('takes an @link-attached share link when the model names none', async () => {
    const test = vi.fn(async () => ({ ok: true, entryCount: 3 }));
    const { run, tool, sseEvents } = makeCtx(
      { test },
      { attachedWebpageUrls: ['https://wolke.netzbegruenung.de/s/Angehaengt'] }
    );

    expect(tool.description).toContain('https://wolke.netzbegruenung.de/s/Angehaengt');

    const result = await run({ action: 'add_connection' });
    expect(test).toHaveBeenCalledWith({
      link: 'https://wolke.netzbegruenung.de/s/Angehaengt',
    });
    expect(result.needsConfirmation).toBe(true);
    expect(sseEvents[0][0]).toBe('confirm_action');
  });

  it('does not mention an attachment that is not a share link', async () => {
    const { tool } = makeCtx({}, { attachedWebpageUrls: ['https://gruene.de/programm'] });
    expect(tool.description).not.toContain('gruene.de');
  });

  it('does not ask when the link does not work', async () => {
    const { run, sseEvents } = makeCtx({
      test: async () => ({ ok: false, errorCode: 'not_found' as const }),
    });
    const result = await run({ action: 'add_connection', link: 'https://w.example/s/Dead' });
    expect(result.ok).toBe(false);
    expect(sseEvents).toHaveLength(0);
  });

  it('rejects something that is not a URL before touching the network', async () => {
    const test = vi.fn();
    const { run } = makeCtx({ test });
    expect(String((await run({ action: 'add_connection', link: 'wolke/s/x' })).error)).toContain(
      'URL'
    );
    expect(test).not.toHaveBeenCalled();
  });
});

/**
 * Gegen die ECHTE Registry, nicht gegen die Attrappe oben.
 *
 * Das ist die eigentliche Behauptung der Reparatur, und sie hängt an zwei
 * Dingen, die eine Attrappe bauartbedingt nicht zeigt: wo `renderAll()` den
 * Text hinschreibt, und was `freshSize` danach sagt. Beides entscheidet in
 * `buildRepairSystem`, ob der Schreiber die Anweisung bekommt, er habe nicht
 * recherchiert und solle sagen, er müsse nachschlagen (`carriedOnly`).
 */
describe('was der Schreiber im split-Modus wirklich sieht', () => {
  const withRealRegistry = (roots: CloudRoot[]) => {
    const sourceRegistry = createSourceRegistry();
    const tool = makeCloudFilesTool({
      state: {
        agentConfig: { userId: 'user-1' },
        attachedWebpageUrls: [],
      } as unknown as ChatGraphState,
      sse: {
        send: () => {},
        rendersConfirmAction: () => true,
        acceptsAnotherConfirmCard: () => true,
      } as unknown as SSEWriter,
      threadId: 'thread-1',
      sourceRegistry,
      provider: { id: 'nextcloud-share' } as CloudFileProvider,
      listRoots: async () => roots,
      listNotebookFolders: async () => [],
    });
    const run = async (args: Record<string, unknown>) =>
      (tool.execute as (a: unknown, o: unknown) => Promise<ToolResult>)(
        { recursive: false, ...args },
        {}
      );
    return { run, sourceRegistry };
  };

  it('puts a connection into the citable sources, not into the VORGÄNGE block', async () => {
    const { run, sourceRegistry } = withRealRegistry([ROOT]);
    await run({ action: 'list_connections' });

    // freshSize > 0 ist der Schalter: er nimmt `carriedOnly` in
    // `synthPrompt.ts` die Grundlage — also die Anweisung, sich für unwissend
    // zu erklären, die die Live-Antwort vom 01.09.2026 wörtlich befolgt hat.
    expect(sourceRegistry.freshSize).toBe(1);
    const block = sourceRegistry.renderAll();
    expect(block).toContain('Anträge');
    expect(block).not.toContain('VORGÄNGE IN DIESEM TURN');
  });

  it('keeps a missing connection in the VORGÄNGE block and out of the sources', async () => {
    const { run, sourceRegistry } = withRealRegistry([]);
    await run({ action: 'list_connections' });

    expect(sourceRegistry.freshSize).toBe(0);
    expect(sourceRegistry.renderAll()).toContain('VORGÄNGE IN DIESEM TURN');
  });
});

describe('mehrere Anbieter', () => {
  const OD_ROOT: CloudRoot = {
    connectionId: 'nango-ms',
    providerId: 'onedrive',
    label: 'OneDrive',
    host: 'onedrive.live.com',
    origin: 'own',
    isActive: true,
    secret: 'user-1',
  };
  const GD_ROOT: CloudRoot = {
    ...OD_ROOT,
    connectionId: 'nango-g',
    providerId: 'google-drive',
    label: 'Google Drive',
    host: 'drive.google.com',
  };
  const PICKER_NOTE = 'Nur im Dateiwähler ausgewählte Dateien.';

  function build(
    providers: Partial<Record<'onedrive' | 'google-drive', Partial<CloudFileProvider>>>
  ) {
    const notes: Array<[string, string]> = [];
    const registered: unknown[] = [];
    const sourceRegistry = {
      note: (t: string, c: string) => notes.push([t, c]),
      register: (r: unknown) => {
        registered.push(r);
        return '[1] Auszug';
      },
    } as unknown as SourceRegistry;
    const tool = makeCloudFilesTool({
      state: {
        agentConfig: { userId: 'user-1' },
        attachedWebpageUrls: [],
      } as unknown as ChatGraphState,
      sse: {
        send: () => {},
        rendersConfirmAction: () => true,
        acceptsAnotherConfirmCard: () => true,
      } as unknown as SSEWriter,
      threadId: 'thread-1',
      sourceRegistry,
      providers: Object.fromEntries(
        Object.entries(providers).map(([id, p]) => [id, { id, ...p }])
      ) as never,
      listRoots: async () => [ROOT, OD_ROOT, GD_ROOT],
      listNotebookFolders: async () => [],
    });
    const run = async (args: Record<string, unknown>): Promise<ToolResult> =>
      (await (tool.execute as (a: unknown, o: unknown) => Promise<ToolResult>)(
        { recursive: false, ...args },
        {}
      )) ?? {};
    return { run, notes, registered };
  }

  it('routes each root to its own provider', async () => {
    const od = vi.fn(async () => listing({ entries: [entry('Berichte/a.pdf')] }));
    const gd = vi.fn(async () => listing({ entries: [entry('1AbC', { name: 'Notiz' })] }));
    const { run } = build({ onedrive: { list: od }, 'google-drive': { list: gd } });

    await run({ action: 'list', connectionId: 'nango-ms', path: 'Berichte' });
    expect(od).toHaveBeenCalledTimes(1);
    expect(gd).not.toHaveBeenCalled();

    await run({ action: 'list', connectionId: 'nango-g' });
    expect(gd).toHaveBeenCalledTimes(1);
  });

  it('names all three providers in list_connections and flags Google Drive as flat', async () => {
    const { run, registered } = build({});
    const result = await run({ action: 'list_connections' });
    expect((result.connections as Array<{ provider: string }>).map((c) => c.provider)).toEqual([
      'nextcloud-share',
      'onedrive',
      'google-drive',
    ]);
    const text = (registered[0] as Array<{ content: string }>)[0].content;
    expect(text).toContain('Google Drive');
    expect(text).toContain('ausgewählt');
  });

  it('never calls an empty Google Drive empty: the picker note comes through', async () => {
    const { run, notes } = build({
      'google-drive': { list: async () => listing({ note: PICKER_NOTE }) },
    });
    const result = await run({ action: 'list', connectionId: 'nango-g' });
    expect(result.entryCount).toBe(0);
    expect(String(result.note)).toContain(PICKER_NOTE);
    expect(notes[0][1]).toBe(PICKER_NOTE);
    expect(notes[0][1]).not.toContain('leer');
  });

  it('reads a file under the provider-supplied name', async () => {
    const { run } = build({
      'google-drive': {
        read: async () => ({
          buffer: Buffer.from('Hallo Welt'),
          mimeType: 'text/plain',
          size: 10,
          name: 'Notiz.txt',
        }),
      },
    });
    const result = await run({ action: 'read', connectionId: 'nango-g', path: '1AbC' });
    expect(result.file).toBe('Notiz.txt');
    expect(result.connection).toBe('Google Drive');
  });

  it('turns a provider access error into a reconnect hint without leaking the cause', async () => {
    const { run } = build({
      onedrive: {
        list: async () => {
          throw new CloudAccessError('reauth', 'Verbindung neu verbinden.');
        },
      },
    });
    const result = await run({ action: 'list', connectionId: 'nango-ms' });
    expect(result.errorCode).toBe('forbidden');
    expect(String(result.error)).toContain('OneDrive-Zugriff');
    expect(String(result.error)).toContain('neu verbinden');
  });

  it('maps not_found and rate_limit without an errorCode leak', async () => {
    const { run } = build({
      onedrive: {
        read: async () => {
          throw new CloudAccessError('not_found', 'nicht gefunden');
        },
        find: async () => {
          throw new CloudAccessError('rate_limit', 'begrenzt');
        },
      },
    });
    const nf = await run({ action: 'read', connectionId: 'nango-ms', path: 'x.pdf' });
    expect(nf.errorCode).toBe('not_found');
    const rl = await run({ action: 'find', connectionId: 'nango-ms', name: 'x' });
    expect(rl.errorCode).toBeUndefined();
    expect(String(rl.error)).toContain('begrenzt');
  });

  it('tests a Drive connection with Drive wording, not share-link wording', async () => {
    const { run } = build({
      onedrive: { test: async () => ({ ok: false, errorCode: 'forbidden' as const }) },
    });
    const result = await run({ action: 'test_connection', connectionId: 'nango-ms' });
    expect(String(result.note)).toContain('Konnektoren');
    expect(String(result.note)).not.toContain('Freigabe-Link');
  });
});

describe('writing', () => {
  const WRITABLE: CloudRoot = { ...ROOT, writable: true };

  function fakeWriter() {
    return {
      createFolder: vi.fn(async (_root: CloudRoot, path: string) => ({ path, created: true })),
      saveFile: vi.fn(
        async (
          _root: CloudRoot,
          folder: string,
          name: string,
          _body: Buffer,
          _mime: string | null
        ) => ({
          path: [folder, name].filter(Boolean).join('/'),
        })
      ),
      reorganize: vi.fn(async () => ({ done: ['Ordner anlegen: Presse'], skipped: 0 })),
    };
  }

  it('creates a folder directly in a writable connection', async () => {
    const writer = fakeWriter();
    const { run } = makeCtx({}, { roots: [WRITABLE], writer });
    const result = await run({ action: 'create_folder', path: 'Presse/2026' });
    expect(result.ok).toBe(true);
    expect(writer.createFolder).toHaveBeenCalledWith(WRITABLE, 'Presse/2026');
  });

  it('refuses a connection without the tick and says where to set it', async () => {
    const writer = fakeWriter();
    const { run } = makeCtx({}, { roots: [ROOT], writer });
    const result = await run({ action: 'create_folder', connectionId: 'link-1', path: 'Presse' });
    expect(String(result.error)).toContain('Einstellungen → Wolke');
    expect(writer.createFolder).not.toHaveBeenCalled();
  });

  it('refuses a project-shared connection even with the tick', async () => {
    const writer = fakeWriter();
    const shared: CloudRoot = {
      ...WRITABLE,
      origin: 'group',
      sharedVia: { groupName: 'KV', sharedByName: null },
    } as CloudRoot;
    const { run } = makeCtx({}, { roots: [shared], writer });
    const result = await run({ action: 'save', connectionId: 'link-1', name: 'a', content: 'x' });
    expect(String(result.error)).toContain('Projekt');
    expect(writer.saveFile).not.toHaveBeenCalled();
  });

  it('picks the one writable connection when several exist', async () => {
    const writer = fakeWriter();
    const { run } = makeCtx({}, { roots: [ROOT, { ...SECOND_ROOT, writable: true }], writer });
    await run({ action: 'create_folder', path: 'Presse' });
    expect(writer.createFolder.mock.calls[0][0].connectionId).toBe('link-2');
  });

  it('saves text as markdown unless a type is named', async () => {
    const writer = fakeWriter();
    const { run } = makeCtx({}, { roots: [WRITABLE], writer });
    const result = await run({
      action: 'save',
      path: 'Notizen',
      name: 'Protokoll',
      content: '# Hi',
    });
    expect(result.path).toBe('Notizen/Protokoll.md');
    expect(writer.saveFile.mock.calls[0][4]).toBe('text/markdown');
  });

  it('saves every file an artifact turns into', async () => {
    const writer = fakeWriter();
    const artifactFiles = vi.fn(async () => [
      { name: 'Plakat-1.png', buffer: Buffer.from('a'), mimeType: 'image/png' },
      { name: 'Plakat-2.png', buffer: Buffer.from('b'), mimeType: 'image/png' },
    ]);
    const { run } = makeCtx({}, { roots: [WRITABLE], writer, artifactFiles });
    const result = await run({
      action: 'save_artifact',
      path: 'Sharepics',
      artifactKind: 'canvas',
      artifactId: 'c1',
    });
    expect(artifactFiles).toHaveBeenCalledWith('user-1', { kind: 'canvas', id: 'c1' });
    expect(result.paths).toEqual(['Sharepics/Plakat-1.png', 'Sharepics/Plakat-2.png']);
  });

  it('shows one card for a whole reorganization and changes nothing yet', async () => {
    const writer = fakeWriter();
    const { run, sseEvents } = makeCtx({}, { roots: [WRITABLE], writer });
    const result = await run({
      action: 'reorganize',
      operations: [
        { op: 'create_folder', path: 'Presse' },
        { op: 'move', from: 'a.pdf', to: 'Presse/a.pdf' },
      ],
    });
    expect(result.needsConfirmation).toBe(true);
    expect(writer.reorganize).not.toHaveBeenCalled();
    const cards = sseEvents.filter(([e]) => e === 'confirm_action');
    expect(cards).toHaveLength(1);
    const card = cards[0][1] as { actionType?: string; type?: string; metadata: unknown[] };
    expect(JSON.stringify(card)).toContain('wolke_reorganize');
    expect(card.metadata).toContainEqual({
      key: 'Schritt 2',
      value: 'Verschieben: a.pdf → Presse/a.pdf',
    });
  });

  it('asks for confirm over MCP and writes after it', async () => {
    const writer = fakeWriter();
    const { run } = makeCtx({}, { roots: [WRITABLE], writer, mcp: true, threadId: null });
    const first = await run({ action: 'rename', path: 'a.pdf', newName: 'b.pdf' });
    expect(first.needsConfirmation).toBe(true);
    expect(writer.reorganize).not.toHaveBeenCalled();
    const second = await run({ action: 'rename', path: 'a.pdf', newName: 'b.pdf', confirm: true });
    expect(second.ok).toBe(true);
    expect(writer.reorganize).toHaveBeenCalledWith(WRITABLE, [
      { op: 'rename', path: 'a.pdf', newName: 'b.pdf' },
    ]);
  });

  it('writes nothing in a background run without the write opt-in', async () => {
    const writer = fakeWriter();
    const { run } = makeCtx({}, { roots: [WRITABLE], writer, threadId: null });
    const result = await run({ action: 'create_folder', path: 'Presse' });
    expect(result.error).toBeTruthy();
    expect(writer.createFolder).not.toHaveBeenCalled();
  });

  it('never moves in a background run, even with the opt-in', async () => {
    const writer = fakeWriter();
    const { run } = makeCtx(
      {},
      {
        roots: [WRITABLE],
        writer,
        threadId: null,
        headlessAllowWrites: true,
      }
    );
    const result = await run({ action: 'move', path: 'a', targetPath: 'b/a' });
    expect(result.error).toBeTruthy();
    expect(writer.reorganize).not.toHaveBeenCalled();
  });
});

describe('tree', () => {
  it('shows folders with file counts, including empty ones', async () => {
    const list = vi.fn(async () =>
      listing({
        entries: [entry('Presse/a.pdf'), entry('Presse/b.pdf'), entry('notiz.txt')],
        folders: ['Presse', 'Leer'],
      })
    );
    const { run } = makeCtx({ list });
    const result = await run({ action: 'tree' });
    expect(list).toHaveBeenCalledWith(ROOT, '', { recursive: true, maxDepth: 8 });
    expect(result.outline).toContain('Presse/ (2 Dateien): a.pdf, b.pdf');
    expect(result.outline).toContain('Leer/ (0 Dateien)');
    expect(result.fileCount).toBe(3);
  });
});
