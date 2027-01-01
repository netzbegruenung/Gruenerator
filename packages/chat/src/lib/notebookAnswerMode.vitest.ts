/**
 * Die Modi des Notebook-Composers auf den Startseiten: Magic Search und
 * Manuell. Beide bleiben im Client; der Server kennt nur einen Antwortweg.
 */
import { describe, expect, it } from 'vitest';

import {
  composerSubmitAction,
  DEFAULT_NOTEBOOK_COMPOSER_MODE,
  detectMagicIntent,
  NOTEBOOK_COMPOSER_MODES,
  notebookComposerModeDef,
} from './notebookAnswerMode';

describe('NOTEBOOK_COMPOSER_MODES', () => {
  it('offers Magic Search and Manuell, Magic Search first and recommended', () => {
    expect(NOTEBOOK_COMPOSER_MODES.map((m) => [m.mode, m.label, m.recommended ?? false])).toEqual([
      ['auto', 'Magic Search', true],
      ['manuell', 'Manuell', false],
    ]);
    expect(DEFAULT_NOTEBOOK_COMPOSER_MODE).toBe('auto');
  });

  it('reads a stored value tolerantly, including the former Chat and Präzision', () => {
    expect(notebookComposerModeDef('manuell').label).toBe('Manuell');
    for (const stored of ['chat', 'praezision', 'turbo', null]) {
      expect(notebookComposerModeDef(stored).mode).toBe('auto');
    }
  });
});

describe('detectMagicIntent', () => {
  it.each([
    'Hitzeschutz',
    'Hitzeschutz Kitas',
    'Hitzeschutz, Dokumente seit 30 Tagen',
    'seit 30 Tagen Hitzeschutz',
    'bis 2030 Kohleausstieg',
    'in Bayern Windkraft',
    'Wohnungsbau Wasserstoff',
    'Istanbul Konvention',
    'Kanzleramt Wortprotokoll',
    'Erklärung zum Klimanotstand',
    'Vergleichsmiete Berlin',
    'Schreiben Ministerium',
    'Nennung',
    'Sollwert',
    'Liste Kitas',
    'Vergleichsstudie',
    'Kitas Liste',
    '',
  ])('searches for „%s“', (text) => {
    expect(detectMagicIntent(text)).toBe('suche');
  });

  it.each([
    'was tun die Grünen Berlin für Hitzeschutz?',
    'Wie steht die Partei zur Wärmepumpe',
    'fasse den Antrag zum Hitzeschutz zusammen',
    'Hitzeschutz?',
    'Welche Kommunen haben einen Hitzeaktionsplan',
    'Gibt es Beschlüsse zum Tempolimit',
    'Können Kitas Förderung beantragen',
    '„Warum Hitzeschutz',
    'Hitzeschutz Kitas erklären',
    'Anträge zu Radwegen bitte',
    'Vergleiche die Programme',
    'Erkläre die Position zu Windkraft',
    'fasse den Antrag zusammen',
    'liste alle Anträge zu Mieten',
    'vergleiche Berlin und Hamburg',
    'Sollte die Stadt Radwege bauen',
  ])('chats for „%s“', (text) => {
    expect(detectMagicIntent(text)).toBe('chat');
  });
});

describe('composerSubmitAction', () => {
  it.each([
    ['manuell', 'Was fordert das Saarland?', 'search'],
    ['auto', 'Hitze', 'search'],
    ['auto', 'Was tun die Grünen gegen Hitze?', 'chat'],
  ] as const)('%s + „%s“ → %s', (mode, text, action) => {
    expect(composerSubmitAction(mode, text)).toBe(action);
  });
});
