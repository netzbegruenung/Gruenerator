/**
 * Abschnittsmarken im Rezept-Gerüst: Zerlegen, Einsetzen, Fingerabdruck.
 *
 * Run with: cd apps/api && npx vitest run services/landesverband/recipeSections.vitest.ts
 */
import { describe, expect, it } from 'vitest';

import {
  parseRecipeSections,
  renderRecipeSections,
  sectionBaseHash,
  stripRecipeSectionMarkers,
} from './recipeSections.js';

const body = [
  'Rahmen oben.',
  '',
  '{{lv:abschnitt aufbau "Aufbau und Headline"}}',
  'Headline kurz.',
  '',
  'Lead knapp.',
  '{{/lv:abschnitt}}',
  '',
  '{{lv:abschnitt sprache "Sprache und Ton"}}',
  'Bairisch.',
  '{{/lv:abschnitt}}',
  'Rahmen unten.',
].join('\n');

describe('parseRecipeSections', () => {
  it('liest Schlüssel, Titel und Vorlage in Reihenfolge', () => {
    expect(parseRecipeSections(body)).toEqual([
      { key: 'aufbau', title: 'Aufbau und Headline', defaultText: 'Headline kurz.\n\nLead knapp.' },
      { key: 'sprache', title: 'Sprache und Ton', defaultText: 'Bairisch.' },
    ]);
  });

  it('bietet einen doppelten Schlüssel nur einmal an', () => {
    const twice = `${body}\n{{lv:abschnitt sprache "Nochmal"}}\nX\n{{/lv:abschnitt}}`;
    expect(parseRecipeSections(twice).map((s) => s.key)).toEqual(['aufbau', 'sprache']);
  });

  it('ein Rezept ohne Marken hat keine Abschnitte', () => {
    expect(parseRecipeSections('Nur Text.')).toEqual([]);
  });
});

describe('renderRecipeSections', () => {
  it('ersetzt jeden Abschnitt und lässt den Rahmen stehen', () => {
    const out = renderRecipeSections(body, (s) =>
      s.key === 'sprache' ? 'Sachlich.' : s.defaultText
    );
    expect(out).toBe('Rahmen oben.\n\nHeadline kurz.\n\nLead knapp.\n\nSachlich.\nRahmen unten.');
  });

  it('streicht eine unvollständige Marke, statt sie ans Modell zu geben', () => {
    const broken = 'A\n{{lv:abschnitt x "X"}}\nB';
    expect(stripRecipeSectionMarkers(broken)).toBe('A\nB');
  });

  it('ohne Ebene steht die Vorlage an ihrer Stelle', () => {
    expect(stripRecipeSectionMarkers(body)).not.toContain('{{');
    expect(stripRecipeSectionMarkers(body)).toContain('Bairisch.');
  });
});

describe('sectionBaseHash', () => {
  it('ist stabil über Rand-Leerraum und ändert sich mit dem Inhalt', () => {
    expect(sectionBaseHash(' A \n')).toBe(sectionBaseHash('A'));
    expect(sectionBaseHash('A')).not.toBe(sectionBaseHash('B'));
  });
});
