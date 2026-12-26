import { describe, expect, it } from 'vitest';

import { textFromXml, textToXml } from './translationXml.js';

describe('translation XML', () => {
  it('numbers the runs of each paragraph and list item', () => {
    expect(textToXml('rich', 'Für **alle** & mehr\n\n- eins\n- zwei')).toEqual([
      '<x id="0">Für </x><x id="1">alle</x><x id="2"> &amp; mehr</x>',
      '<x id="0">eins</x>',
      '<x id="0">zwei</x>',
    ]);
  });

  it('puts formatting back by number, also when the order changed', () => {
    const source = 'Lies [das Programm](https://gruene.de/a) **heute**';
    expect(
      textFromXml('rich', source, [
        '<x id="3">Today</x><x id="0"> read </x><x id="1">the programme</x>',
      ])
    ).toBe('**Today** read [the programme](https://gruene.de/a)');
  });

  it('keeps headings and lists', () => {
    const source = '## Titel\n\n- eins\n- zwei';
    expect(
      textFromXml('rich', source, ['<x id="0">Title</x>', '<x id="0">one</x>', '<x id="0">two</x>'])
    ).toBe('## Title\n\n- one\n- two');
  });

  it('keeps bold when a blank moved into it', () => {
    expect(
      textFromXml('rich', 'Ich will **mehr** für alle.', [
        '<x id="0">I want</x><x id="1"> more </x><x id="2">for all.</x>',
      ])
    ).toBe('I want **more** for all.');
  });

  it('gives up on a text whose link or words got lost', () => {
    const source = 'Lies [das](https://gruene.de)';
    expect(textFromXml('rich', source, ['<x id="0">Read</x>'])).toBeNull();
    expect(textFromXml('plain', 'Hallo', [''])).toBeNull();
    expect(textFromXml('plain', 'Hallo', [])).toBeNull();
  });

  it('keeps text DeepL moved out of a run, unescaped and without foreign tags', () => {
    expect(textFromXml('plain', 'A & B', ['A &amp; B <b>&lt;x&gt;</b>'])).toBe('A & B <x>');
  });

  it('carries the highlighted words of a claim', () => {
    const source = 'Für ein ==Berlin==, das hält';
    const xml = textToXml('claim', source);
    expect(xml).toEqual(['<x id="0">Für ein </x><x id="1">Berlin</x><x id="2">, das hält</x>']);
    expect(textFromXml('claim', source, xml)).toBe(source);
  });
});
