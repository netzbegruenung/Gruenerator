import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import { type AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { CloudPathError } from '../../utils/validation/cloudPaths.js';

import NextcloudApiClient, {
  NextcloudHttpError,
  WebdavParseError,
  classifyWebdavStatus,
  isWebdavSelfEntry,
  parseWebDAVResponse,
  statusOf,
} from './nextcloudApiClient.js';

// Erzeugt statt ausgeschrieben: ein Passwort-Literal im Test hält der
// Secret-Scanner für ein echtes Geheimnis.
const SECRET = randomUUID();

const PREFIX = '/public.php/webdav';

/**
 * Wächter: der Nextcloud-Client ist bewusst rein lesend (nur PROPFIND und
 * GET). Wolke-Verbindungen laufen über öffentliche Share-Tokens — jede
 * Schreibfähigkeit hier wäre eine Schreibfähigkeit für jeden, der ein Token
 * kennt. Wer PUT/DELETE/MKCOL/MOVE/COPY/PROPPATCH wieder einführt, muss diesen
 * Test bewusst anfassen und das im PR begründen.
 */
describe('read-only guard', () => {
  const source = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), 'nextcloudApiClient.ts'),
    'utf8'
  );

  it('issues no WebDAV write verbs', () => {
    for (const verb of ['MKCOL', 'PROPPATCH', "'PUT'", "'DELETE'", "'MOVE'", "'COPY'"]) {
      expect(source, `write verb ${verb} found in nextcloudApiClient.ts`).not.toContain(verb);
    }
  });

  it('uses no writing axios/fetch helpers', () => {
    for (const call of ['.put(', '.delete(', '.post(', '.patch(', "method: 'PUT'"]) {
      expect(source, `writing helper ${call} found in nextcloudApiClient.ts`).not.toContain(call);
    }
  });
});

describe('isWebdavSelfEntry', () => {
  it('recognises the listed folder in its own listing', () => {
    expect(isWebdavSelfEntry(`${PREFIX}/Stadtrat/`, `${PREFIX}/Stadtrat`)).toBe(true);
  });

  it('keeps a child that merely starts with the same name', () => {
    expect(isWebdavSelfEntry(`${PREFIX}/Stadtrat/Stadtrat/`, `${PREFIX}/Stadtrat`)).toBe(false);
  });

  it('keeps a real subfolder', () => {
    expect(isWebdavSelfEntry(`${PREFIX}/Stadtrat/2026/`, `${PREFIX}/Stadtrat`)).toBe(false);
  });

  it('matches through percent-encoding', () => {
    expect(
      isWebdavSelfEntry(`${PREFIX}/Antr%C3%A4ge%202026/`, `${PREFIX}/Antr%C3%A4ge%202026`)
    ).toBe(true);
  });

  it('matches a nested folder path', () => {
    expect(
      isWebdavSelfEntry(`${PREFIX}/Stadtrat/Antr%C3%A4ge/`, `${PREFIX}/Stadtrat/Antr%C3%A4ge`)
    ).toBe(true);
  });

  it('does not throw on a malformed escape and keeps the entry', () => {
    expect(isWebdavSelfEntry(`${PREFIX}/100%/`, `${PREFIX}/Stadtrat`)).toBe(false);
  });
});

/**
 * #3038: das Namensraum-Präfix ist in XML beliebig. Dieselbe Antwort in vier
 * Schreibweisen muss dieselbe Dateiliste ergeben — vorher lieferten drei davon
 * stumm null Dateien, was jeder Aufrufer als „leerer Ordner" las.
 */
describe('parseWebDAVResponse', () => {
  /** Eine Antwort mit dem Ordner selbst, einem Unterordner und einer Datei. */
  function multistatus(p: string): string {
    const t = p ? `${p}:` : '';
    const xmlns = p ? `xmlns:${p}="DAV:"` : 'xmlns="DAV:"';
    return `<?xml version="1.0"?>
<${t}multistatus ${xmlns}>
  <${t}response><${t}href>${PREFIX}/</${t}href>
    <${t}propstat><${t}prop><${t}resourcetype><${t}collection/></${t}resourcetype></${t}prop></${t}propstat>
  </${t}response>
  <${t}response><${t}href>${PREFIX}/Antr%C3%A4ge/</${t}href>
    <${t}propstat><${t}prop>
      <${t}displayname>Anträge</${t}displayname>
      <${t}resourcetype><${t}collection/></${t}resourcetype>
    </${t}prop></${t}propstat>
  </${t}response>
  <${t}response><${t}href>${PREFIX}/rede.pdf</${t}href>
    <${t}propstat><${t}prop>
      <${t}displayname>rede.pdf</${t}displayname>
      <${t}getcontentlength>4096</${t}getcontentlength>
      <${t}getetag>&quot;abc123&quot;</${t}getetag>
      <${t}resourcetype/>
    </${t}prop></${t}propstat>
  </${t}response>
</${t}multistatus>`;
  }

  // `d:` ist, was Nextclouds sabre/dav heute schickt. Die anderen drei sind
  // dasselbe Dokument — und waren bis #3038 ein leerer Ordner.
  for (const prefix of ['d', 'D', 'dav', '']) {
    it(`reads the same listing with prefix "${prefix || '(none)'}"`, () => {
      const files = parseWebDAVResponse(multistatus(prefix), PREFIX);
      expect(files.map((f) => f.name)).toEqual(['Anträge', 'rede.pdf']);
      expect(files[0].isDirectory).toBe(true);
      expect(files[1].isDirectory).toBe(false);
      expect(files[1].size).toBe(4096);
      expect(files[1].etag).toBe('abc123');
    });
  }

  it('separates "the folder is empty" from "I did not read the answer"', () => {
    // Eine Hülle ohne Einträge ist eine gültige leere Antwort …
    expect(parseWebDAVResponse('<d:multistatus xmlns:d="DAV:"></d:multistatus>')).toEqual([]);
    // … alles andere ist ein Fehler und darf nicht als leerer Ordner
    // durchgehen. Genau diese Verwechslung ist der Kern von #3038.
    for (const notWebdav of ['', '<html><body>404</body></html>', '{"error":"nope"}']) {
      expect(() => parseWebDAVResponse(notWebdav)).toThrow(WebdavParseError);
    }
  });

  it('does not let responsedescription swallow the document', () => {
    // Ohne Wortgrenze fängt `response` auch `responsedescription`, und der
    // träge Bereich bis zum nächsten `</d:response>` verschlänge den Rest.
    const xml = `<d:multistatus xmlns:d="DAV:">
      <d:responsedescription>nichts zu sehen</d:responsedescription>
      <d:response><d:href>${PREFIX}/rede.pdf</d:href>
        <d:prop><d:displayname>rede.pdf</d:displayname></d:prop>
      </d:response>
    </d:multistatus>`;
    expect(parseWebDAVResponse(xml, PREFIX).map((f) => f.name)).toEqual(['rede.pdf']);
  });

  it('keeps the other entries when one is unreadable', () => {
    const xml = `<d:multistatus xmlns:d="DAV:">
      <d:response><d:prop><d:displayname>ohne href</d:displayname></d:prop></d:response>
      <d:response><d:href>${PREFIX}/rede.pdf</d:href>
        <d:prop><d:displayname>rede.pdf</d:displayname></d:prop>
      </d:response>
    </d:multistatus>`;
    expect(parseWebDAVResponse(xml, PREFIX).map((f) => f.name)).toEqual(['rede.pdf']);
  });
});

describe('folder entries', () => {
  const entry = (props: string) =>
    `<d:multistatus xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:response><d:href>${PREFIX}/A%20%26%20B/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><d:displayname>A &amp; B</d:displayname>${props}</d:prop></d:propstat></d:response></d:multistatus>`;

  it('counts the children Nextcloud reports and reads an escaped name', () => {
    const xml = entry(
      '<nc:contained-folder-count>2</nc:contained-folder-count><nc:contained-file-count>3</nc:contained-file-count>'
    );
    expect(parseWebDAVResponse(xml, PREFIX)).toMatchObject([{ name: 'A & B', itemCount: 5 }]);
  });

  it('claims no count when the server sends none', () => {
    const xml = entry('<nc:contained-folder-count/><nc:contained-file-count/>');
    expect(parseWebDAVResponse(xml, PREFIX)[0]).not.toHaveProperty('itemCount');
  });
});

/**
 * Wörtlich von Nextcloud 31.0.14 (`PROPFIND public.php/webdav`, Depth 1) für
 * einen Link auf eine einzelne Datei: die Wurzel IST die Datei — kein
 * `<collection/>`, `displayname` ist der Dateiname, und es gibt keinen
 * weiteren Eintrag. GET auf dieselbe href liefert den Inhalt.
 */
const FILE_SHARE_ROOT = `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:s="http://sabredav.org/ns" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns"><d:response><d:href>/public.php/webdav/</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>19</d:getcontentlength><d:displayname>Antrag.txt</d:displayname><d:getetag>&quot;a06ef3f6504eae26908be45104661bae&quot;</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;

describe('single-file share', () => {
  it('lists the shared file instead of an empty folder', () => {
    // Bis hierher fiel die Wurzel immer weg, weil sie als Ordner galt — der
    // Link bestand den Test und zeigte danach überall „leer".
    expect(parseWebDAVResponse(FILE_SHARE_ROOT, PREFIX)).toEqual([
      {
        href: '/public.php/webdav/',
        name: 'Antrag.txt',
        size: 19,
        lastModified: null,
        etag: 'a06ef3f6504eae26908be45104661bae',
        isDirectory: false,
      },
    ]);
  });

  function clientAnswering(body: string): NextcloudApiClient {
    const client = new NextcloudApiClient({
      shareLink: 'https://wolke.example/s/AbCdEf',
      password: null,
    });
    const axios = (client as unknown as { axiosInstance: { request: unknown } }).axiosInstance;
    axios.request = vi.fn().mockResolvedValue({ status: 207, data: body });
    return client;
  }

  it('fails the connection test with file_share', async () => {
    await expect(clientAnswering(FILE_SHARE_ROOT).testConnection()).resolves.toMatchObject({
      success: false,
      errorCode: 'file_share',
    });
  });

  it('still passes a folder share', async () => {
    const folderRoot = `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/public.php/webdav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response></d:multistatus>`;
    await expect(clientAnswering(folderRoot).testConnection()).resolves.toMatchObject({
      success: true,
    });
  });

  it('reports name and rights of the shared folder', async () => {
    // Wörtlich von wolke.netzbegruenung.de, 22.12.2026, Ordnername ersetzt.
    const root = `<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:response><d:href>/public.php/webdav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><d:displayname>Anträge &amp; Beschlüsse</d:displayname><oc:permissions>RG</oc:permissions></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;
    await expect(clientAnswering(root).testConnection()).resolves.toMatchObject({
      success: true,
      folderName: 'Anträge & Beschlüsse',
      permissions: 'RG',
    });
    // Das Token als Name ist keiner.
    await expect(
      clientAnswering(root.replace('Anträge &amp; Beschlüsse', 'AbCdEf')).testConnection()
    ).resolves.toMatchObject({ success: true, folderName: null });
  });
});

/**
 * #3043: der Pfad-Wächter sitzt an der Transportschicht, weil es NEUN Aufrufer
 * gibt und vier davon einen Pfad annehmen, den jemand anderes geschrieben hat.
 * Der Konstruktor genügt hier — `create()` würde eine DNS-Auflösung auslösen,
 * und der Wächter greift bewusst davor, es geht ohnehin nichts hinaus.
 */
describe('path guard', () => {
  const client = new NextcloudApiClient({
    shareLink: 'https://wolke.example/s/AbCdEf',
    password: null,
  });
  const escapes = [
    '../../secrets',
    `${PREFIX}/../../remote.php/dav`,
    '%2e%2e/secrets',
    // Der Zweig, auf den es hier ankommt: ein Pfad MIT WebDAV-Präfix wird von
    // `downloadFile` roh durchgereicht, Prozent-Kodierung überlebt also bis auf
    // die Leitung — und ein kodierter Trenner hielt die Punkt-Segmente
    // zusammen, bis der Wächter nach dem Dekodieren neu trennte.
    `${PREFIX}/..%2f..%2fremote.php/dav`,
  ];

  for (const bad of escapes) {
    it(`refuses to list "${bad}"`, async () => {
      await expect(client.listFolder(bad)).rejects.toThrow(CloudPathError);
    });

    it(`refuses to download "${bad}"`, async () => {
      await expect(client.downloadFile(bad)).rejects.toThrow(CloudPathError);
    });
  }

  it('reports the refusal as itself, not as a generic listing failure', async () => {
    // Der Wächter steht VOR dem try. Stünde er darin, käme er als
    // „Failed to list folder" heraus und jeder Aufrufer müsste raten.
    await expect(client.listFolder('../x')).rejects.toThrow(/nicht aus der Freigabe/);
  });
});

/**
 * Geprüft wird nur der Host aus dem Freigabe-Link, einmal in `create()`. Jede
 * Anfrage danach muss genau dort bleiben: kein Redirect auf einen anderen Host,
 * und beim Verbinden keine interne Adresse hinter dem geprüften Namen.
 *
 * Die Basis wird nach dem Konstruktor auf einen lokalen http-Server umgebogen.
 * Der Konstruktor lässt nur https durch, `create()` nur öffentliche Hosts —
 * beides soll hier nicht nachgestellt werden, es geht um die Anfragen danach.
 */
describe('outbound requests stay on the validated host', () => {
  async function listen(handler: RequestListener) {
    let hits = 0;
    const server = createServer((req, res) => {
      hits++;
      handler(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return {
      port,
      origin: `http://127.0.0.1:${port}`,
      hits: () => hits,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  }

  function clientAt(origin: string, password: string | null = null): NextcloudApiClient {
    const client = new NextcloudApiClient({
      shareLink: 'https://wolke.example/s/AbCdEf',
      password,
    });
    const internals = client as unknown as { baseURL: string; webdavUrl: string };
    internals.baseURL = origin;
    internals.webdavUrl = `${origin}/public.php/webdav`;
    return client;
  }

  it('opens a password-protected share with the password, and names the missing one', async () => {
    // Nachgebaut nach wolke.netzbegruenung.de (gemessen 01.12.2026): ein
    // gültiges Token ohne bzw. mit falschem Passwort bekommt diesen Body.
    const expected = `Basic ${Buffer.from(`AbCdEf:${SECRET}`).toString('base64')}`;
    const share = await listen((req, res) => {
      if (req.headers.authorization !== expected) {
        res
          .writeHead(401)
          .end(
            '<?xml version="1.0"?><d:error xmlns:d="DAV:" xmlns:s="http://sabredav.org/ns"><s:exception>Sabre\\DAV\\Exception\\NotAuthenticated</s:exception><s:message>Cannot authenticate over ajax calls</s:message></d:error>'
          );
        return;
      }
      res
        .writeHead(207)
        .end(
          '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/public.php/webdav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response></d:multistatus>'
        );
    });
    try {
      await expect(clientAt(share.origin).testConnection()).resolves.toMatchObject({
        success: false,
        errorCode: 'password_required',
      });
      await expect(clientAt(share.origin, randomUUID()).testConnection()).resolves.toMatchObject({
        errorCode: 'password_required',
      });
      await expect(clientAt(share.origin, SECRET).testConnection()).resolves.toMatchObject({
        success: true,
      });
    } finally {
      await share.close();
    }
  });

  it('does not follow a redirect, neither for PROPFIND nor for GET', async () => {
    const elsewhere = await listen((_req, res) => res.end('nicht von der Freigabe'));
    const share = await listen((_req, res) => {
      res.writeHead(302, { Location: `${elsewhere.origin}/anywhere` }).end();
    });
    try {
      const client = clientAt(share.origin);
      await expect(client.listFolder()).rejects.toMatchObject({ status: 302 });
      await expect(client.downloadFile('rede.pdf')).rejects.toMatchObject({ status: 302 });
      expect(share.hits()).toBe(2);
      expect(elsewhere.hits()).toBe(0);
    } finally {
      await share.close();
      await elsewhere.close();
    }
  });

  it('refuses the socket when the host name resolves to a private address', async () => {
    // `localhost` steht für einen Namen, der bei `create()` öffentlich war und
    // beim Verbinden auf eine interne Adresse zeigt (DNS-Rebinding).
    const share = await listen((_req, res) => {
      res.writeHead(207).end('<d:multistatus xmlns:d="DAV:"></d:multistatus>');
    });
    try {
      const client = clientAt(`http://localhost:${share.port}`);
      await expect(client.listFolder()).rejects.toThrow(/Network error/);
      expect(share.hits()).toBe(0);
    } finally {
      await share.close();
    }
  });
});

describe('classifyWebdavStatus', () => {
  // Live-measured semantics of public.php/webdav: auth is checked BEFORE path
  // resolution, so 401 always means the token was rejected — never a wrong
  // path. The sabre message tells a known token with a missing or wrong
  // password apart from an unknown token (measured 01.12.2026). 405 on a read verb
  // is a file-drop (upload only) share.
  it('maps the measured status codes to their one meaning', () => {
    expect(classifyWebdavStatus(401)).toBe('invalid_link');
    expect(classifyWebdavStatus(401, 'Username or password was incorrect')).toBe('invalid_link');
    expect(classifyWebdavStatus(401, 'Cannot authenticate over ajax calls')).toBe(
      'password_required'
    );
    expect(classifyWebdavStatus(403)).toBe('forbidden');
    expect(classifyWebdavStatus(404)).toBe('not_found');
    expect(classifyWebdavStatus(405)).toBe('file_drop');
  });

  it('leaves everything else unclassified', () => {
    expect(classifyWebdavStatus(500)).toBe('unknown');
    expect(classifyWebdavStatus(undefined)).toBe('unknown');
  });
});

describe('NextcloudHttpError', () => {
  it('carries the status through, and statusOf reads it back', () => {
    const err = new NextcloudHttpError('nope', 405, 'Method Not Allowed');
    expect(statusOf(err)).toBe(405);
    expect(err.name).toBe('NextcloudHttpError');
  });

  it('statusOf yields undefined for foreign errors', () => {
    expect(statusOf(new Error('x'))).toBeUndefined();
    expect(statusOf('not even an error')).toBeUndefined();
  });
});

describe('logging', () => {
  it('names no share token, path or URL, on success and on failure', async () => {
    const token = `Tok${randomUUID().replace(/-/g, '')}`;
    const lines: string[] = [];
    const capture = (...args: unknown[]) => void lines.push(JSON.stringify(args));
    const spies = [
      vi.spyOn(console, 'log').mockImplementation(capture),
      vi.spyOn(console, 'error').mockImplementation(capture),
    ];
    let status = 200;
    const server = createServer((_req, res) => {
      res.statusCode = status;
      res.end('geheim.txt body');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const client = new NextcloudApiClient({
        shareLink: `https://wolke.example.org/s/${token}`,
        password: SECRET,
      });
      // The constructor insists on https; point the built client at the local server.
      const base = `http://127.0.0.1:${port}`;
      Object.assign(client, { baseURL: base, webdavUrl: `${base}${PREFIX}` });
      Object.assign(
        (client as unknown as { axiosInstance: { defaults: object } }).axiosInstance.defaults,
        {
          lookup: undefined,
        }
      );

      await client.downloadFile('Personalakten/geheim.txt');
      status = 404;
      await expect(client.downloadFile('Personalakten/geheim.txt')).rejects.toThrow();
      await expect(client.listFolder('Personalakten')).rejects.toThrow();

      const all = lines.join('\n');
      expect(all).toContain('404');
      for (const secret of [
        token.substring(0, 8),
        'Personalakten',
        'geheim',
        'http',
        'wolke.example.org',
      ]) {
        expect(all).not.toContain(secret);
      }
    } finally {
      spies.forEach((spy) => spy.mockRestore());
      server.close();
    }
  });
});
