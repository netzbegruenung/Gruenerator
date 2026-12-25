import { afterEach, describe, expect, it } from 'vitest';

import {
  EDITOR_INSERT_TEXT_MAX_LENGTH,
  EDITOR_MENU_MAX_ACTIONS,
  EDITOR_TITLE_MAX_LENGTH,
  FILE_TRANSFER_CHUNK_MAX_BASE64_LENGTH,
  FILE_TRANSFER_MAX_BYTES,
  HOST_CAPABILITIES_GLOBAL,
  HOST_CAPABILITY_SHARE,
  hostCapabilitiesScript,
  hostSupports,
  isSafeDownloadFilename,
  RENDER_CAPABILITY_CREATOR,
  sanitizeDownloadFilename,
  WEBVIEW_DOWNLOAD_MAX_BASE64_LENGTH,
  type WebViewOutboundMessage,
} from './webviewBridge.js';
import { parseHostMessage, parseWebViewMessage } from './webviewBridgeParse.js';

/** A well-formed DOWNLOAD_FILE, so each case below varies exactly one thing. */
const download = (over: Partial<Record<string, unknown>> = {}): Record<string, unknown> => ({
  type: 'DOWNLOAD_FILE',
  filename: 'gruenerator-seite-1.png',
  mime: 'image/png',
  data: 'aGVsbG8=',
  ...over,
});

describe('parseWebViewMessage', () => {
  it('accepts the two payload-less messages as JSON strings', () => {
    expect(parseWebViewMessage(JSON.stringify({ type: 'CLOSE' }))).toEqual({ type: 'CLOSE' });
    expect(parseWebViewMessage(JSON.stringify({ type: 'SESSION_LOST' }))).toEqual({
      type: 'SESSION_LOST',
    });
  });

  it('accepts already-parsed objects', () => {
    expect(parseWebViewMessage({ type: 'CLOSE' })).toEqual({ type: 'CLOSE' });
  });

  it('drops unknown extra fields rather than passing them through', () => {
    // The host must never forward page-supplied data it did not ask for.
    expect(parseWebViewMessage({ type: 'CLOSE', payload: { evil: true } })).toEqual({
      type: 'CLOSE',
    });
  });

  it.each([
    ['not json at all', 'unparseable string'],
    ['{"type":"NAVIGATE","url":"https://evil.com"}', 'unknown message type'],
    ['{"type":123}', 'non-string type'],
    ['null', 'json null'],
    ['[]', 'json array is not an object with a type'],
  ])('rejects %j — %s', (input) => {
    expect(parseWebViewMessage(input)).toBeNull();
  });

  it.each([[null], [undefined], [42], [{}], [{ type: undefined }]])(
    'rejects the non-message value %j',
    (input) => {
      expect(parseWebViewMessage(input)).toBeNull();
    }
  );
});

describe('parseWebViewMessage — DOWNLOAD_FILE', () => {
  it('accepts a well-formed payload and narrows to it', () => {
    const parsed = parseWebViewMessage(JSON.stringify(download()));
    expect(parsed).toEqual({
      type: 'DOWNLOAD_FILE',
      filename: 'gruenerator-seite-1.png',
      mime: 'image/png',
      data: 'aGVsbG8=',
    });
    // Compile-time half of the same claim: the union member carries its fields.
    const message = parsed as Extract<WebViewOutboundMessage, { type: 'DOWNLOAD_FILE' }>;
    expect(message.filename).toBe('gruenerator-seite-1.png');
  });

  it('drops extra fields on the payload message too', () => {
    // The twin of the CLOSE case above: reconstruction, not pass-through, is
    // what keeps a page from smuggling a field into host code.
    expect(parseWebViewMessage(download({ cwd: '/etc', evil: true }))).toEqual({
      type: 'DOWNLOAD_FILE',
      filename: 'gruenerator-seite-1.png',
      mime: 'image/png',
      data: 'aGVsbG8=',
    });
  });

  it('keeps spaces in a filename', () => {
    // Real export names carry them — `Haushalt 2027.pptx` from the presentation
    // export. A stricter rule would reject the very files this path exists for.
    const parsed = parseWebViewMessage(download({ filename: 'Haushalt 2027.pptx' }));
    expect(parsed).not.toBeNull();
  });

  it.each([
    ['../../../../Documents/evil.png', 'parent-directory traversal'],
    ['a/b.csv', 'a path, not a base name'],
    ['a\\b.csv', 'a Windows path separator'],
    ['..', 'the parent directory itself'],
    ['.', 'the current directory'],
    ['', 'empty'],
    ['x'.repeat(256), 'longer than any filesystem accepts'],
  ])('rejects the filename %j — %s', (filename) => {
    // The filename becomes a path on the host (`new File(Paths.cache, …)`), so
    // a navigated or injected page must not be able to steer where bytes land.
    expect(parseWebViewMessage(download({ filename }))).toBeNull();
  });

  it('rejects a filename carrying a control character', () => {
    // A NUL truncates the path in several native APIs, so `evil.png\u0000.txt`
    // would be written as `evil.png`.
    expect(parseWebViewMessage(download({ filename: 'evil.png\u0000.txt' }))).toBeNull();
    expect(parseWebViewMessage(download({ filename: 'two\nlines.png' }))).toBeNull();
  });

  it.each([
    [{ filename: 42 }, 'non-string filename'],
    [{ mime: '' }, 'empty mime'],
    [{ mime: null }, 'missing mime'],
    [{ data: '' }, 'empty data'],
    [{ data: 42 }, 'non-string data'],
  ])('rejects %j — %s', (over, _reason) => {
    expect(parseWebViewMessage(download(over))).toBeNull();
  });

  it('rejects a payload over the size cap', () => {
    // Oversized strings do not fail cleanly on the bridge, they stall it — so
    // the cap is a rejection here and a visible error at the sender.
    const tooBig = 'A'.repeat(WEBVIEW_DOWNLOAD_MAX_BASE64_LENGTH + 1);
    expect(parseWebViewMessage(download({ data: tooBig }))).toBeNull();
  });

  it('accepts a payload exactly at the cap', () => {
    const exact = 'A'.repeat(WEBVIEW_DOWNLOAD_MAX_BASE64_LENGTH);
    expect(parseWebViewMessage(download({ data: exact }))).not.toBeNull();
  });
});

describe('parseWebViewMessage — SHARE_FILE', () => {
  const share = (over: Partial<Record<string, unknown>> = {}) =>
    download({ type: 'SHARE_FILE', ...over });

  it('accepts a well-formed payload with title and text', () => {
    expect(
      parseWebViewMessage(JSON.stringify(share({ title: 'Grünerator', text: 'Hallo' })))
    ).toEqual({
      type: 'SHARE_FILE',
      filename: 'gruenerator-seite-1.png',
      mime: 'image/png',
      data: 'aGVsbG8=',
      title: 'Grünerator',
      text: 'Hallo',
    });
  });

  it('leaves title and text out when absent or not strings, and drops extra fields', () => {
    expect(parseWebViewMessage(share({ title: 42, text: null, evil: true }))).toEqual({
      type: 'SHARE_FILE',
      filename: 'gruenerator-seite-1.png',
      mime: 'image/png',
      data: 'aGVsbG8=',
    });
  });

  it.each([
    [{ filename: '../evil.png' }, 'path traversal'],
    [{ mime: '' }, 'empty mime'],
    [{ data: '' }, 'empty data'],
    [{ data: 'A'.repeat(WEBVIEW_DOWNLOAD_MAX_BASE64_LENGTH + 1) }, 'over the cap'],
  ])('rejects %j — %s, like DOWNLOAD_FILE', (over, _reason) => {
    expect(parseWebViewMessage(share(over))).toBeNull();
  });
});

describe('host capabilities', () => {
  const setWindow = (value: unknown) => {
    (globalThis as { window?: unknown }).window = value;
  };
  const original = (globalThis as { window?: unknown }).window;
  afterEach(() => setWindow(original));

  it('injects the capabilities under the global the page reads', () => {
    expect(hostCapabilitiesScript([HOST_CAPABILITY_SHARE])).toBe(
      `window.${HOST_CAPABILITIES_GLOBAL} = ["share"]; true;`
    );
  });

  it('is true only for an announced capability', () => {
    setWindow({
      ReactNativeWebView: { postMessage: () => {} },
      [HOST_CAPABILITIES_GLOBAL]: [HOST_CAPABILITY_SHARE],
    });
    expect(hostSupports(HOST_CAPABILITY_SHARE)).toBe(true);
    expect(hostSupports('other')).toBe(false);
  });

  it('is false for an older host that announced nothing', () => {
    setWindow({ ReactNativeWebView: { postMessage: () => {} } });
    expect(hostSupports(HOST_CAPABILITY_SHARE)).toBe(false);
  });

  it('is false without a native host, even if the global is set', () => {
    setWindow({ [HOST_CAPABILITIES_GLOBAL]: ['share'] });
    expect(hostSupports(HOST_CAPABILITY_SHARE)).toBe(false);
    setWindow(undefined);
    expect(hostSupports(HOST_CAPABILITY_SHARE)).toBe(false);
  });
});

describe('sanitizeDownloadFilename', () => {
  it('leaves an ordinary name alone', () => {
    expect(sanitizeDownloadFilename('Haushalt 2027.pptx')).toBe('Haushalt 2027.pptx');
  });

  it('turns a path separator into a dash instead of dropping it', () => {
    // The case from the review: a document titled `Protokoll 12/2026` is
    // ordinary, and its filename used to be rejected wholesale by the host —
    // silently, because posting a message is not a round trip.
    expect(sanitizeDownloadFilename('Protokoll 12/2026.docx')).toBe('Protokoll 12-2026.docx');
    expect(sanitizeDownloadFilename('An\\Aus.odt')).toBe('An-Aus.odt');
  });

  it('strips control characters', () => {
    expect(sanitizeDownloadFilename('Titel\u0007mit\u0000Steuerzeichen.csv')).toBe(
      'TitelmitSteuerzeichen.csv'
    );
  });

  it('falls back when nothing usable is left', () => {
    expect(sanitizeDownloadFilename('...')).toBe('Download');
    expect(sanitizeDownloadFilename('   ')).toBe('Download');
    expect(sanitizeDownloadFilename('/')).toBe('-');
  });

  it('keeps the extension when it has to cut', () => {
    // A `.pptx` that lost its suffix opens in nothing.
    const long = `${'a'.repeat(400)}.pptx`;
    const result = sanitizeDownloadFilename(long);
    expect(result).toHaveLength(255);
    expect(result.endsWith('.pptx')).toBe(true);
  });

  it('produces something the host actually accepts', () => {
    // The point of the whole exercise: sanitize is the caller-side repair for
    // exactly the predicate the host applies. If the two ever disagree, the
    // export fails without a visible error.
    for (const raw of [
      'Protokoll 12/2026.docx',
      'An\\Aus.odt',
      'Titel\u0007mit\u0000Steuerzeichen.csv',
      '...',
      '   ',
      `${'a'.repeat(400)}.pptx`,
      'Sitzung 12/2026.pptx',
    ]) {
      expect(isSafeDownloadFilename(sanitizeDownloadFilename(raw)), raw).toBe(true);
    }
  });
});

describe('parseWebViewMessage — PRESENTING', () => {
  it('accepts both states and drops extra fields', () => {
    expect(parseWebViewMessage(JSON.stringify({ type: 'PRESENTING', active: true }))).toEqual({
      type: 'PRESENTING',
      active: true,
    });
    expect(parseWebViewMessage({ type: 'PRESENTING', active: false, slide: 3 })).toEqual({
      type: 'PRESENTING',
      active: false,
    });
  });

  it('rejects a state that is not a boolean', () => {
    expect(parseWebViewMessage({ type: 'PRESENTING', active: 'true' })).toBeNull();
    expect(parseWebViewMessage({ type: 'PRESENTING' })).toBeNull();
  });
});

describe('page chrome', () => {
  it('accepts PAGE_CHROME with a boolean state only', () => {
    expect(parseWebViewMessage({ type: 'PAGE_CHROME', active: true, x: 1 })).toEqual({
      type: 'PAGE_CHROME',
      active: true,
    });
    expect(parseWebViewMessage({ type: 'PAGE_CHROME', active: true, loading: true })).toEqual({
      type: 'PAGE_CHROME',
      active: true,
      loading: true,
    });
    expect(parseWebViewMessage({ type: 'PAGE_CHROME', active: true, loading: 'x' })).toEqual({
      type: 'PAGE_CHROME',
      active: true,
    });
    expect(parseWebViewMessage({ type: 'PAGE_CHROME', active: 'yes' })).toBeNull();
    expect(parseWebViewMessage({ type: 'PAGE_CHROME' })).toBeNull();
  });
});

describe('hardware back round-trip (#4403)', () => {
  it('accepts CLOSE_HANDLER and drops extra fields', () => {
    expect(parseWebViewMessage(JSON.stringify({ type: 'CLOSE_HANDLER', active: true }))).toEqual({
      type: 'CLOSE_HANDLER',
      active: true,
    });
    expect(parseWebViewMessage({ type: 'CLOSE_HANDLER', active: false, x: 1 })).toEqual({
      type: 'CLOSE_HANDLER',
      active: false,
    });
  });

  it('rejects CLOSE_HANDLER without a boolean state', () => {
    expect(parseWebViewMessage({ type: 'CLOSE_HANDLER', active: 1 })).toBeNull();
    expect(parseWebViewMessage({ type: 'CLOSE_HANDLER' })).toBeNull();
  });

  it('parseHostMessage accepts REQUEST_CLOSE in both wire forms, reconstructed', () => {
    expect(parseHostMessage({ type: 'REQUEST_CLOSE', evil: true })).toEqual({
      type: 'REQUEST_CLOSE',
    });
    expect(parseHostMessage(JSON.stringify({ type: 'REQUEST_CLOSE' }))).toEqual({
      type: 'REQUEST_CLOSE',
    });
  });

  it('keeps the two directions apart', () => {
    expect(parseWebViewMessage({ type: 'REQUEST_CLOSE' })).toBeNull();
    expect(parseHostMessage({ type: 'CLOSE_HANDLER', active: true })).toBeNull();
  });
});

describe('native editor bar', () => {
  const state = {
    type: 'EDITOR_STATE',
    title: 'Plakat',
    canEdit: true,
    canUndo: true,
    canRedo: false,
  };

  it('accepts EDITOR_STATE and drops extra fields', () => {
    expect(parseWebViewMessage(JSON.stringify({ ...state, evil: 1 }))).toEqual(state);
  });

  it('rejects EDITOR_STATE with a field of the wrong type', () => {
    expect(parseWebViewMessage({ ...state, canUndo: 'yes' })).toBeNull();
    expect(parseWebViewMessage({ ...state, title: null })).toBeNull();
  });

  it('accepts the known commands only', () => {
    for (const command of ['undo', 'redo', 'share']) {
      expect(parseHostMessage({ type: 'EDITOR_COMMAND', command, evil: 1 })).toEqual({
        type: 'EDITOR_COMMAND',
        command,
      });
    }
    expect(parseHostMessage({ type: 'EDITOR_COMMAND', command: 'delete' })).toBeNull();
  });

  it('trims a rename and rejects an empty or over-long title', () => {
    expect(parseHostMessage({ type: 'EDITOR_RENAME', title: '  Neu  ' })).toEqual({
      type: 'EDITOR_RENAME',
      title: 'Neu',
    });
    expect(parseHostMessage({ type: 'EDITOR_RENAME', title: '   ' })).toBeNull();
    expect(
      parseHostMessage({ type: 'EDITOR_RENAME', title: 'x'.repeat(EDITOR_TITLE_MAX_LENGTH + 1) })
    ).toBeNull();
  });

  it('carries history, share and menu entries when the page sends them', () => {
    const full = {
      ...state,
      history: false,
      canShare: false,
      actions: [
        { id: 'chat', label: 'Chat', checked: true },
        { id: 'delete', label: 'Löschen', destructive: true },
      ],
    };
    expect(parseWebViewMessage(full)).toEqual(full);
  });

  it('drops malformed menu entries and caps the list', () => {
    const parsed = parseWebViewMessage({
      ...state,
      actions: [
        { id: 'ok', label: 'Gut', destructive: 'yes', evil: 1 },
        { id: '', label: 'Ohne Id' },
        { id: 'x', label: '' },
        'kaputt',
        ...Array.from({ length: EDITOR_MENU_MAX_ACTIONS + 5 }, (_, i) => ({
          id: `a${i}`,
          label: `Eintrag ${i}`,
        })),
      ],
    });
    expect(parsed?.type === 'EDITOR_STATE' && parsed.actions?.[0]).toEqual({
      id: 'ok',
      label: 'Gut',
    });
    expect(parsed?.type === 'EDITOR_STATE' && parsed.actions?.length).toBe(EDITOR_MENU_MAX_ACTIONS);
  });

  it('carries a labelled primary action and drops a broken one', () => {
    const primaryAction = { id: 'publish', label: 'Veröffentlichen', disabled: true };
    expect(parseWebViewMessage({ ...state, primaryAction: { ...primaryAction, evil: 1 } })).toEqual(
      { ...state, primaryAction }
    );
    expect(
      parseWebViewMessage({
        ...state,
        primaryAction: { id: 'publish', label: 'Los', disabled: 'x' },
      })
    ).toEqual({ ...state, primaryAction: { id: 'publish', label: 'Los' } });
    // A broken action costs the button, not the whole state.
    expect(parseWebViewMessage({ ...state, primaryAction: { id: '', label: 'Los' } })).toEqual(
      state
    );
    expect(parseWebViewMessage({ ...state, primaryAction: 'publish' })).toEqual(state);
  });

  it('accepts a menu pick by id', () => {
    expect(parseHostMessage({ type: 'EDITOR_ACTION', id: 'chat', evil: 1 })).toEqual({
      type: 'EDITOR_ACTION',
      id: 'chat',
    });
    expect(parseHostMessage({ type: 'EDITOR_ACTION', id: '' })).toBeNull();
    expect(parseHostMessage({ type: 'EDITOR_ACTION', id: 7 })).toBeNull();
  });

  it('accepts canDictate as a boolean only', () => {
    expect(parseWebViewMessage({ ...state, canDictate: true })).toEqual({
      ...state,
      canDictate: true,
    });
    expect(parseWebViewMessage({ ...state, canDictate: 'yes' })).toEqual(state);
  });

  it('accepts DICTATION_STATE only with a boolean', () => {
    expect(parseHostMessage({ type: 'DICTATION_STATE', listening: true, evil: 1 })).toEqual({
      type: 'DICTATION_STATE',
      listening: true,
    });
    expect(parseHostMessage({ type: 'DICTATION_STATE', listening: 'yes' })).toBeNull();
  });

  it('accepts DICTATE_TOGGLE from the page and drops extra fields', () => {
    expect(parseWebViewMessage({ type: 'DICTATE_TOGGLE', evil: 1 })).toEqual({
      type: 'DICTATE_TOGGLE',
    });
  });

  it('accepts EDITOR_INSERT_TEXT within the cap and drops extra fields', () => {
    expect(parseHostMessage({ type: 'EDITOR_INSERT_TEXT', text: ' Hallo Welt', evil: 1 })).toEqual({
      type: 'EDITOR_INSERT_TEXT',
      text: ' Hallo Welt',
    });
    expect(parseHostMessage({ type: 'EDITOR_INSERT_TEXT', text: '   ' })).toBeNull();
    expect(parseHostMessage({ type: 'EDITOR_INSERT_TEXT', text: 3 })).toBeNull();
    expect(
      parseHostMessage({
        type: 'EDITOR_INSERT_TEXT',
        text: 'x'.repeat(EDITOR_INSERT_TEXT_MAX_LENGTH + 1),
      })
    ).toBeNull();
    expect(parseWebViewMessage({ type: 'EDITOR_INSERT_TEXT', text: 'x' })).toBeNull();
  });

  it('keeps the two directions apart', () => {
    expect(parseHostMessage(state)).toBeNull();
    expect(parseWebViewMessage({ type: 'EDITOR_ACTION', id: 'chat' })).toBeNull();
    expect(parseWebViewMessage({ type: 'EDITOR_COMMAND', command: 'undo' })).toBeNull();
  });
});

describe('parseWebViewMessage — render replies', () => {
  it('accepts the ready announcement with its protocol version', () => {
    expect(parseWebViewMessage({ type: 'RENDER_HOST_READY', protocolVersion: 1 })).toEqual({
      type: 'RENDER_HOST_READY',
      protocolVersion: 1,
      capabilities: [],
    });
  });

  it('keeps announced capabilities and ignores a malformed list', () => {
    expect(
      parseWebViewMessage({
        type: 'RENDER_HOST_READY',
        protocolVersion: 1,
        capabilities: [RENDER_CAPABILITY_CREATOR],
      })
    ).toEqual({ type: 'RENDER_HOST_READY', protocolVersion: 1, capabilities: ['creator'] });
    expect(
      parseWebViewMessage({ type: 'RENDER_HOST_READY', protocolVersion: 1, capabilities: [1] })
    ).toEqual({ type: 'RENDER_HOST_READY', protocolVersion: 1, capabilities: [] });
  });

  it('accepts a result and an error, each keyed to its request', () => {
    expect(
      parseWebViewMessage({
        type: 'RENDER_RESULT',
        requestId: 'r1',
        image: 'data:image/png;base64,AA',
      })
    ).toEqual({ type: 'RENDER_RESULT', requestId: 'r1', image: 'data:image/png;base64,AA' });
    expect(
      parseWebViewMessage({ type: 'RENDER_ERROR', requestId: 'r1', reason: 'capture timed out' })
    ).toEqual({ type: 'RENDER_ERROR', requestId: 'r1', reason: 'capture timed out' });
  });

  it('rejects an oversized image rather than truncating it', () => {
    const image = 'a'.repeat(WEBVIEW_DOWNLOAD_MAX_BASE64_LENGTH + 1);
    expect(parseWebViewMessage({ type: 'RENDER_RESULT', requestId: 'r1', image })).toBeNull();
  });

  it('drops fields the host did not ask for', () => {
    expect(
      parseWebViewMessage({
        type: 'RENDER_RESULT',
        requestId: 'r1',
        image: 'x',
        evil: true,
      })
    ).toEqual({ type: 'RENDER_RESULT', requestId: 'r1', image: 'x' });
  });

  it.each([
    [{ type: 'RENDER_RESULT', image: 'x' }, 'result without a request id'],
    [{ type: 'RENDER_RESULT', requestId: 'r1' }, 'result without an image'],
    [{ type: 'RENDER_RESULT', requestId: 'r1', image: '' }, 'empty image'],
    [{ type: 'RENDER_RESULT', requestId: 'r1', image: 42 }, 'non-string image'],
    [{ type: 'RENDER_ERROR', requestId: 'r1' }, 'error without a reason'],
    [{ type: 'RENDER_ERROR', reason: 'boom' }, 'error without a request id'],
    [{ type: 'RENDER_HOST_READY' }, 'ready without a version'],
    [{ type: 'RENDER_HOST_READY', protocolVersion: '1' }, 'non-numeric version'],
  ])('rejects %j — %s', (input, _reason) => {
    expect(parseWebViewMessage(input)).toBeNull();
  });
});

describe('parseHostMessage', () => {
  const request = {
    type: 'RENDER_REQUEST',
    requestId: 'r1',
    canvasType: 'zitat',
    initialProps: { headline: 'Windkraft' },
  };

  it('accepts a render request in both wire forms', () => {
    expect(parseHostMessage(request)).toEqual(request);
    expect(parseHostMessage(JSON.stringify(request))).toEqual(request);
  });

  it('reconstructs rather than passing the candidate through', () => {
    expect(parseHostMessage({ ...request, authToken: 'secret' })).toEqual(request);
  });

  it('rejects an outbound message — the two directions are not interchangeable', () => {
    expect(parseHostMessage({ type: 'CLOSE' })).toBeNull();
  });

  it.each([
    [{ ...request, requestId: undefined }, 'no request id'],
    [{ ...request, canvasType: '' }, 'empty canvas type'],
    [{ ...request, initialProps: undefined }, 'no props'],
    // An array satisfies `typeof === 'object'` and would spread into the canvas
    // config as numeric keys.
    [{ ...request, initialProps: [] }, 'array instead of a props object'],
    [{ ...request, initialProps: null }, 'null props'],
    ['not json', 'unparseable string'],
  ])('rejects %j — %s', (input, _reason) => {
    expect(parseHostMessage(input)).toBeNull();
  });
});

describe('compose messages', () => {
  const compose = {
    type: 'COMPOSE_REQUEST',
    requestId: 'r1',
    canvasType: 'freeform',
    initialProps: { creatorSpec: {} },
  };

  it('parseHostMessage accepts a compose request', () => {
    expect(parseHostMessage(compose)).toEqual(compose);
    expect(parseHostMessage(JSON.stringify(compose))).toEqual(compose);
  });

  it('parseHostMessage rejects a compose request without a request id', () => {
    expect(parseHostMessage({ ...compose, requestId: '' })).toBeNull();
    expect(parseHostMessage({ ...compose, requestId: undefined })).toBeNull();
  });

  it('parseWebViewMessage accepts a compose result with and without format', () => {
    const result = {
      type: 'COMPOSE_RESULT',
      requestId: 'r1',
      canvasType: 'freeform',
      initialProps: { pages: [] },
    };
    expect(parseWebViewMessage(result)).toEqual(result);
    expect(parseWebViewMessage({ ...result, format: 'square' })).toEqual({
      ...result,
      format: 'square',
    });
    expect(parseWebViewMessage({ ...result, requestId: '' })).toBeNull();
    expect(parseWebViewMessage({ ...result, initialProps: [] })).toBeNull();
  });

  it('parseWebViewMessage keeps the canvas title of a compose result', () => {
    const result = {
      type: 'COMPOSE_RESULT',
      requestId: 'r1',
      canvasType: 'freeform',
      initialProps: { pages: [] },
      format: 'post-portrait-tall',
      title: 'Busse statt Stau',
    };
    expect(parseWebViewMessage(result)).toEqual(result);
    const { title: _title, ...untitled } = result;
    expect(parseWebViewMessage({ ...result, title: 42 })).toEqual(untitled);
  });
});

describe('creator render messages', () => {
  const spec = {
    locale: 'de-DE',
    slides: [
      {
        background: { kind: 'farbe', color: 'tanne' },
        position: 'oben',
        align: 'links',
        items: [{ type: 'headline', lines: ['Mehr Radwege'] }],
        logo: false,
      },
    ],
  };
  const request = {
    type: 'CREATOR_RENDER_REQUEST',
    requestId: 'c1',
    base: spec,
    attributions: [null],
    patch: [{ op: 'set_color', color: 'mint' }],
    choice: { farbe: 'mint' },
    sheet: true,
  };
  const tweak = {
    id: 'farbe',
    label: 'Farbe',
    value: 'tanne',
    options: [
      { value: 'tanne', label: 'Tanne', short: 'Tanne', disabled: false, swatch: ['#005538'] },
    ],
  };
  const result = {
    type: 'CREATOR_RENDER_RESULT',
    requestId: 'c1',
    base: spec,
    spec,
    tweaks: [tweak],
    images: ['data:image/png;base64,AA'],
    sheet: null,
  };

  it('round-trips a request', () => {
    expect(parseHostMessage(JSON.stringify(request))).toEqual(request);
    expect(parseHostMessage({ ...request, patch: null })).toEqual({ ...request, patch: null });
  });

  it('drops fields the page did not ask for', () => {
    expect(parseHostMessage({ ...request, authToken: 'secret' })).toEqual(request);
  });

  it.each([
    [{ ...request, base: { ...spec, slides: [] } }, 'spec without slides'],
    [{ ...request, base: { locale: 'de-CH', slides: spec.slides } }, 'unknown locale'],
    [{ ...request, patch: [{ op: 'explode' }] }, 'unknown patch op'],
    [{ ...request, attributions: [{ photographer: 1 }] }, 'malformed attribution'],
    [{ ...request, choice: { farbe: 1 } }, 'non-string choice'],
    [{ ...request, sheet: 'yes' }, 'non-boolean sheet'],
    [{ ...request, requestId: '' }, 'empty request id'],
  ])('rejects a request with %# — %s', (input, _reason) => {
    expect(parseHostMessage(input)).toBeNull();
  });

  it('round-trips a result', () => {
    expect(parseWebViewMessage(JSON.stringify(result))).toEqual(result);
    const withSheet = { ...result, sheet: 'data:image/jpeg;base64,BB' };
    expect(parseWebViewMessage(withSheet)).toEqual(withSheet);
  });

  it.each([
    [{ ...result, spec: { ...spec, slides: [] } }, 'invalid spec'],
    [{ ...result, images: [] }, 'no images'],
    [{ ...result, images: ['https://evil.example/x.png'] }, 'image that is not a data URL'],
    [{ ...result, sheet: 'x' }, 'sheet that is not a data URL'],
    [{ ...result, tweaks: [{ ...tweak, options: [{ value: 'x' }] }] }, 'malformed tweak'],
  ])('rejects a result with %# — %s', (input, _reason) => {
    expect(parseWebViewMessage(input)).toBeNull();
  });
});

describe('file transfer messages', () => {
  const begin = (over: Partial<Record<string, unknown>> = {}) => ({
    type: 'FILE_TRANSFER_BEGIN',
    transferId: 't1',
    filename: 'video.mp4',
    mime: 'video/mp4',
    size: 1000,
    ...over,
  });

  it('rebuilds a well-formed begin and drops extra fields', () => {
    expect(parseWebViewMessage({ ...begin(), extra: 1 })).toEqual(begin());
  });

  it('rejects a begin with an unsafe name, no size, or over the cap', () => {
    expect(parseWebViewMessage(begin({ filename: '../x.mp4' }))).toBeNull();
    expect(parseWebViewMessage(begin({ size: 0 }))).toBeNull();
    expect(parseWebViewMessage(begin({ size: 1.5 }))).toBeNull();
    expect(parseWebViewMessage(begin({ size: FILE_TRANSFER_MAX_BYTES + 1 }))).toBeNull();
    expect(parseWebViewMessage(begin({ transferId: 'x'.repeat(65) }))).toBeNull();
  });

  it('caps a chunk and wants an integer index', () => {
    const chunk = { type: 'FILE_TRANSFER_CHUNK', transferId: 't1', index: 0, data: 'aGk=' };
    expect(parseWebViewMessage(chunk)).toEqual(chunk);
    expect(parseWebViewMessage({ ...chunk, index: -1 })).toBeNull();
    expect(
      parseWebViewMessage({ ...chunk, data: 'A'.repeat(FILE_TRANSFER_CHUNK_MAX_BASE64_LENGTH + 1) })
    ).toBeNull();
  });

  it('accepts end and abort with an id only', () => {
    expect(parseWebViewMessage({ type: 'FILE_TRANSFER_END', transferId: 't1' })).toEqual({
      type: 'FILE_TRANSFER_END',
      transferId: 't1',
    });
    expect(parseWebViewMessage({ type: 'FILE_TRANSFER_ABORT' })).toBeNull();
  });

  it('parses the host answers', () => {
    expect(parseHostMessage({ type: 'FILE_TRANSFER_ACK', transferId: 't1', received: 3 })).toEqual({
      type: 'FILE_TRANSFER_ACK',
      transferId: 't1',
      received: 3,
    });
    expect(parseHostMessage({ type: 'FILE_TRANSFER_ACK', transferId: 't1' })).toBeNull();
    expect(
      parseHostMessage({ type: 'FILE_TRANSFER_FAILED', transferId: 't1', reason: 'full' })
    ).toEqual({ type: 'FILE_TRANSFER_FAILED', transferId: 't1', reason: 'full' });
  });
});

describe('site creator preview', () => {
  it('parseWebViewMessage accepts SITE_PREVIEW_READY, reconstructed', () => {
    expect(parseWebViewMessage('{"type":"SITE_PREVIEW_READY","x":1}')).toEqual({
      type: 'SITE_PREVIEW_READY',
    });
  });

  it('parseHostMessage keeps only the known sketch fields', () => {
    expect(
      parseHostMessage({
        type: 'SITE_PREVIEW_SKETCH',
        detail: { name: 'Anna', kopf: 'karte', frage: 'kopf', blog: false, evil: '<script>' },
      })
    ).toEqual({
      type: 'SITE_PREVIEW_SKETCH',
      detail: { name: 'Anna', kopf: 'karte', frage: 'kopf', blog: false },
    });
  });

  it('parseHostMessage rejects a sketch of the wrong shape', () => {
    expect(parseHostMessage({ type: 'SITE_PREVIEW_SKETCH', detail: { name: 42 } })).toBeNull();
    expect(parseHostMessage({ type: 'SITE_PREVIEW_SKETCH', detail: { kopf: 'zelt' } })).toBeNull();
    expect(parseHostMessage({ type: 'SITE_PREVIEW_SKETCH' })).toBeNull();
  });

  it('parseHostMessage accepts SITE_PREVIEW_CREATED only with an address', () => {
    expect(parseHostMessage({ type: 'SITE_PREVIEW_CREATED', detail: { adresse: 'anna' } })).toEqual(
      { type: 'SITE_PREVIEW_CREATED', detail: { adresse: 'anna' } }
    );
    expect(parseHostMessage({ type: 'SITE_PREVIEW_CREATED', detail: {} })).toBeNull();
  });
});

describe('page search', () => {
  it('takes the term from the host up to its length limit', () => {
    expect(parseHostMessage({ type: 'PAGE_SEARCH', term: 'Tempo', x: 1 })).toEqual({
      type: 'PAGE_SEARCH',
      term: 'Tempo',
    });
    expect(parseHostMessage({ type: 'PAGE_SEARCH', term: '' })).not.toBeNull();
    expect(parseHostMessage({ type: 'PAGE_SEARCH', term: 'a'.repeat(201) })).toBeNull();
    expect(parseHostMessage({ type: 'PAGE_SEARCH' })).toBeNull();
  });

  it('takes canSearch and the end of a search from the page', () => {
    expect(parseWebViewMessage({ type: 'PAGE_SEARCH_END', x: 1 })).toEqual({
      type: 'PAGE_SEARCH_END',
    });
    const state = { title: 'Sitzung', canEdit: false, canUndo: false, canRedo: false };
    expect(parseWebViewMessage({ type: 'EDITOR_STATE', ...state, canSearch: true })).toMatchObject({
      canSearch: true,
    });
    expect(
      parseWebViewMessage({ type: 'EDITOR_STATE', ...state, canSearch: 'ja' })
    ).not.toHaveProperty('canSearch');
  });
});
