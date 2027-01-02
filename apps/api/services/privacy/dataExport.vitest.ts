/**
 * Aufbau des Export-ZIPs: Dateinamen, Inhalte, kein Volltext im
 * Dokument-Index, und der Deckel greift als eigener Fehler.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';

import {
  buildExportZip,
  DataExportTooLargeError,
  type ExportData,
  importedFile,
} from './dataExport.js';

function data(overrides: Partial<ExportData> = {}): ExportData {
  return {
    exportedAt: '2026-12-03T10:00:00.000Z',
    profile: { display_name: 'Jana' },
    chats: [
      {
        id: '0123456789abcdef',
        title: 'Neue Kita am Lindenweg',
        createdAt: null,
        messages: [{ role: 'user', content: 'Hallo', createdAt: null }],
        attachments: [],
      },
    ],
    memories: [{ kind: 'fakt', text: 'Ich bin im OV Mitte.' }],
    documents: [
      {
        id: 'doc0000011',
        title: 'Satzung',
        filename: 'satzung.pdf',
        sourceUrl: null,
        createdAt: null,
        text: '§1 Name',
      },
      {
        id: 'doc0000022',
        title: 'Scan',
        filename: 'scan.png',
        sourceUrl: null,
        createdAt: null,
        text: null,
      },
    ],
    agents: [],
    recipes: [],
    templates: [],
    shares: { items: [], unavailable: [] },
    usage: {},
    media: [{ title: 'Plakat' }],
    support: [
      {
        title: 'Export bricht ab',
        status: 'erledigt',
        messages: [{ from: 'support', text: 'Gern geholfen!', createdAt: null }],
      },
    ],
    meetings: {
      eigene: [{ titel: 'Fraktionssitzung', notizen: 'nur für mich' }],
      chats: [{ meetingId: 'm1', role: 'user', text: 'Was wurde beschlossen?', createdAt: null }],
    },
    terminumfragen: { eigene: [{ titel: 'Vorstand' }], antworten: [] },
    termine: {
      kalender: [{ name: 'Partei' }],
      termine: [{ titel: 'Zahnarzt' }],
      erinnerungen: [{ terminId: 't1', vorlauf: '30m' }],
    },
    reisekosten: {
      angaben: { funktion: 'Delegierte', ort: 'Alfter' },
      abrechnungen: [{ titel: 'BDK', status: 'entwurf' }],
    },
    kalender: { abos: [{ name: 'Verein', art: 'link' }], links: [] },
    mailEingang: { adresse: 'jana-abc123@mail.example.org', absender: [], mails: [] },
    friends: {
      einstellungen: [{ friend: 'social' }],
      laeufe: [],
      hinweise: [],
      sharepics: [],
      eigenePosts: [],
      kennzahlen: [],
    },
    ...overrides,
  };
}

function entries(zip: Buffer): Map<string, string> {
  return new Map(
    new AdmZip(zip).getEntries().map((e) => [e.entryName, e.getData().toString('utf8')])
  );
}

describe('buildExportZip', () => {
  it('legt jede Datenart in ihre Datei', () => {
    const files = entries(buildExportZip(data()));

    expect([...files.keys()].sort()).toEqual([
      'README.txt',
      'agents.json',
      'chats/neue-kita-am-lindenweg-01234567.json',
      'dokumente/index.json',
      'dokumente/satzung-doc00000.md',
      'erinnerungen.json',
      'friends.json',
      'geteilte-inhalte.json',
      'kalender.json',
      'mail-eingang.json',
      'medien-liste.json',
      'meetings.json',
      'nutzung.json',
      'profil.json',
      'reisekosten.json',
      'rezepte.json',
      'support.json',
      'termine.json',
      'terminumfragen.json',
      'vorlagen.json',
    ]);
    expect(JSON.parse(files.get('profil.json') ?? '')).toEqual({ display_name: 'Jana' });
    expect(files.get('dokumente/satzung-doc00000.md')).toBe('# Satzung\n\n§1 Name\n');
    expect(files.get('README.txt')).toContain(
      'Deine Chats mit allen Nachrichten und dem Text deiner Anhänge (1)'
    );
    expect(JSON.parse(files.get('reisekosten.json') ?? '')).toEqual({
      angaben: { funktion: 'Delegierte', ort: 'Alfter' },
      abrechnungen: [{ titel: 'BDK', status: 'entwurf' }],
    });
    expect(JSON.parse(files.get('support.json') ?? '')).toEqual([
      {
        title: 'Export bricht ab',
        status: 'erledigt',
        messages: [{ from: 'support', text: 'Gern geholfen!', createdAt: null }],
      },
    ]);
  });

  it('führt im Dokument-Index nur Metadaten, den Text nur in der .md', () => {
    const index = JSON.parse(entries(buildExportZip(data())).get('dokumente/index.json') ?? '');
    expect(index).toHaveLength(2);
    expect(index[0]).not.toHaveProperty('text');
  });

  it('bricht über dem Deckel mit DataExportTooLargeError ab', () => {
    const huge = 'x'.repeat(80 * 1024 * 1024);
    const chats = [0, 1].map((i) => ({
      id: `chat000${i}abcdef`,
      title: `Chat ${i}`,
      createdAt: null,
      messages: [{ role: 'user', content: huge, createdAt: null }],
      attachments: [],
    }));
    expect(() => buildExportZip(data({ chats }))).toThrow(DataExportTooLargeError);
  });
});

it('names the Mail-Eingang only for someone who used it', () => {
  const unused = { adresse: null, absender: [], mails: [] };
  const without = new AdmZip(buildExportZip(data({ mailEingang: unused })));
  expect(without.getEntry('mail-eingang.json')).toBeNull();
  expect(without.readAsText('README.txt')).not.toMatch(/mail-eingang/i);

  const withSender = { ...unused, absender: [{ adresse: 'jana@example.org' }] };
  const used = new AdmZip(buildExportZip(data({ mailEingang: withSender })));
  expect(used.getEntry('mail-eingang.json')).not.toBeNull();
  expect(used.readAsText('README.txt')).toContain('mail-eingang.json');
});

it('packs own meetings and own questions about shared ones', () => {
  const zip = new AdmZip(buildExportZip(data()));
  const meetings = JSON.parse(zip.readAsText('meetings.json'));
  expect(meetings.eigene[0].notizen).toBe('nur für mich');
  expect(meetings.chats[0].text).toBe('Was wurde beschlossen?');
  expect(zip.readAsText('README.txt')).toContain('meetings.json');
});

it('packs own appointments with their calendars', () => {
  const zip = new AdmZip(buildExportZip(data()));
  expect(JSON.parse(zip.readAsText('termine.json'))).toEqual({
    kalender: [{ name: 'Partei' }],
    termine: [{ titel: 'Zahnarzt' }],
    erinnerungen: [{ terminId: 't1', vorlauf: '30m' }],
  });
  expect(zip.readAsText('README.txt')).toContain('termine.json');
});

describe('eine importierte Kalenderdatei', () => {
  it('wird benannt statt den Export zu kippen, wenn sie sich nicht entschlüsseln lässt', () => {
    expect(importedFile('kein:gueltiger:wert')).toEqual({
      datei: null,
      hinweis: 'Die Datei konnte nicht entschlüsselt werden.',
    });
  });
});
