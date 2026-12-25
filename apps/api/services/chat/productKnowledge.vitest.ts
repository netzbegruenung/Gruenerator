import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildCompactProductIdentity,
  buildProductKnowledgeBlock,
  isMcpMetaQuestion,
  isProductMetaQuestion,
} from './productKnowledge.js';

// Ohne diese Attrappe liefe der Block in den Fail-open-Zweig des Dienstes und
// prüfte damit den Fehlerfall statt des Normalfalls.
vi.mock('../agents/AdminHiddenAgentsService.js', () => ({
  getHiddenAgentIdentifiersCached: vi.fn().mockResolvedValue([]),
}));

vi.mock('../mcp/McpServerRegistry.js', () => ({
  McpServerRegistry: {
    list: vi.fn().mockResolvedValue([
      {
        id: '1',
        name: 'Mein Testserver',
        url: 'https://example.org/mcp',
        authType: 'none',
        hasToken: false,
        enabled: true,
        createdAt: '',
        updatedAt: '',
        toolNames: ['search', 'fetch'],
      },
    ]),
  },
}));

const ENV_KEYS = [
  'SYSTEM_MCP_DB_URL',
  'SYSTEM_MCP_WEATHER_URL',
  'SYSTEM_MCP_ARD_URL',
  'SYSTEM_MCP_TRIVAGO_URL',
  'SYSTEM_MCP_LAW_URL',
  'SYSTEM_MCP_RATEO_URL',
];

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  // Rateo has a built-in default URL; empty is its explicit "off".
  process.env.SYSTEM_MCP_RATEO_URL = '';
});

describe('isProductMetaQuestion', () => {
  it.each([
    'welche mcp server kennst du',
    'Welche MCP-Server kennst du?',
    'was kannst du?',
    'Was kannst du denn alles',
    'was kannst du alles für mich machen?',
    'was kannst du für mich tun?',
    'ist mein eigener mcp schon verbunden?',
    'wie erstelle ich ein sharepic',
    'welche funktionen hat der grünerator',
    'wobei kannst du mir helfen?',
    'was ist der grünerator',
    'wie funktioniert der grünerator?',
    'Hilfe',
    'Hilfe!',
    'Wer bist du?',
  ])('matches "%s"', (q) => {
    expect(isProductMetaQuestion(q)).toBe(true);
  });

  it.each([
    'was kannst du mir über die wärmewende sagen',
    'welche hebel hat eine kommune beim klimaschutz',
    'schreibe einen antrag zu radwegen',
    'wie erstelle ich einen antrag für die fraktion',
    'Erstelle mit dem Grünerator einen Antrag und erkläre die Funktion des Gesetzes.',
    'hallo, wie geht es dir',
    'Hilfe bei meiner Rede zum Haushalt',
    'wer bist du eigentlich, Olaf?',
  ])('does NOT match "%s"', (q) => {
    expect(isProductMetaQuestion(q)).toBe(false);
  });

  it('ignores long pasted texts even when they contain trigger phrases', () => {
    const longText = `was kannst du ${'Lorem ipsum dolor sit amet. '.repeat(30)}`;
    expect(isProductMetaQuestion(longText)).toBe(false);
  });
});

describe('isMcpMetaQuestion', () => {
  it.each([
    'welche mcp server kennst du',
    'kann ich einen eigenen server per mcp anbinden',
    'ist mein mcp schon verbunden?',
  ])('matches "%s"', (q) => {
    expect(isMcpMetaQuestion(q)).toBe(true);
  });

  it('ignores non-MCP questions', () => {
    expect(isMcpMetaQuestion('was kannst du?')).toBe(false);
    expect(isMcpMetaQuestion('welche server nutzt die verwaltung')).toBe(false);
  });
});

describe('buildCompactProductIdentity', () => {
  it('frames the party per locale via localizePlaceholders', () => {
    expect(buildCompactProductIdentity('de-DE')).toContain('von Bündnis 90/Die Grünen');
    expect(buildCompactProductIdentity('de-AT')).toContain('Die Grüne Alternative');
  });

  it('forbids denying that the product makes graphics and other artifacts (#4367)', () => {
    const identity = buildCompactProductIdentity('de-DE');
    expect(identity).toContain('Sharepics');
    expect(identity).toContain('nur ein Textmodell');
  });

  it('names files from an attached table, so "calendar datei aus tabelle" is not refused', () => {
    // Live 02.12.2026: „Ich kann keine Dateien zum direkten Download (wie z. B.
    // eine .ics-Kalenderdatei) schreiben" — on a turn without the CSV attached.
    const identity = buildCompactProductIdentity('de-DE');
    expect(identity).toContain('aus einer angehängten Tabelle auch Dateien wie Kalender (.ics)');
    expect(identity).toContain('fehlt der Anhang, bitte darum');
  });

  it('compact identity stays under 600 chars', () => {
    for (const locale of ['de-DE', 'de-AT'] as const) {
      expect(buildCompactProductIdentity(locale).trim().length).toBeLessThanOrEqual(600);
    }
  });
});

describe('buildProductKnowledgeBlock', () => {
  it('support routes live in product_knowledge', async () => {
    for (const locale of ['de-DE', 'de-AT'] as const) {
      const block = await buildProductKnowledgeBlock({
        locale,
        userId: null,
        question: 'wo melde ich einen Fehler?',
      });
      expect(block).toContain('Feedback-Button');
      expect(block).toContain('gruenerator.eu/support');
      expect(block).toContain('erfinde keine');
      // Addresses that do not exist must never be offered as a contact.
      expect(block).not.toMatch(/@gruenerator\.eu/);
    }
  });

  it('lists agents, tools and collections; excludes dormant collections', async () => {
    const block = await buildProductKnowledgeBlock({
      locale: 'de-DE',
      userId: null,
      question: 'was kannst du?',
    });
    expect(block).toContain('### Grüneratoren');
    expect(block).toContain('### Werkzeuge');
    expect(block).toContain('Sharepics');
    expect(block).toContain('Grüne Wolke');
    expect(block).toContain('mcp.gruenerator.eu');
    expect(block).not.toContain('Satzungen');
  });

  it('lists only the env-active managed connectors', async () => {
    process.env.SYSTEM_MCP_WEATHER_URL = 'https://weather.example';
    const block = await buildProductKnowledgeBlock({
      locale: 'de-DE',
      userId: null,
      question: 'was kannst du?',
    });
    // The connector's TITLE, not the internal source name — this block is what
    // the assistant reads back to a user, and it has to match the settings list.
    expect(block).toContain('Wetter:');
    expect(block).not.toContain('Deutsche Bahn:');
  });

  it('describes them as directory connectors, not as switches every user already has', async () => {
    process.env.SYSTEM_MCP_WEATHER_URL = 'https://weather.example';
    const block = await buildProductKnowledgeBlock({
      locale: 'de-DE',
      userId: null,
      question: 'was kannst du?',
    });
    expect(block).toContain('mit einem Klick verbinden');
    expect(block).not.toContain('standardmäßig aus');
  });

  it('says so plainly when the deploy has no connectors configured', async () => {
    const block = await buildProductKnowledgeBlock({
      locale: 'de-DE',
      userId: null,
      question: 'was kannst du?',
    });
    expect(block).toContain('keine bereitgestellten Dienste aktiv');
  });

  it('marks DE-only sources for de-AT users', async () => {
    process.env.SYSTEM_MCP_DB_URL = 'https://bahn.example';
    const block = await buildProductKnowledgeBlock({
      locale: 'de-AT',
      userId: null,
      question: 'was kannst du?',
    });
    expect(block).toContain('Daten nur für Deutschland');
  });

  it('includes connected servers only for MCP-flavoured questions with a user', async () => {
    const withMcp = await buildProductKnowledgeBlock({
      locale: 'de-DE',
      userId: 'u1',
      question: 'welche mcp server kennst du',
    });
    expect(withMcp).toContain('Mein Testserver');

    const withoutMcp = await buildProductKnowledgeBlock({
      locale: 'de-DE',
      userId: 'u1',
      question: 'was kannst du?',
    });
    expect(withoutMcp).not.toContain('Mein Testserver');

    const withoutUser = await buildProductKnowledgeBlock({
      locale: 'de-DE',
      userId: null,
      question: 'welche mcp server kennst du',
    });
    expect(withoutUser).not.toContain('Mein Testserver');
  });
});
