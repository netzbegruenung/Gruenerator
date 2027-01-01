import { type Meeting } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { searchMeeting } from './meetingSearch';

const meeting = {
  transcript: [
    { start: 0, end: 4, speaker: 'Lena', text: 'Tempo 30 (Schulstraße) kostet 100 % mehr.' },
    { start: 4, end: 9, speaker: 'Tarik', text: 'İzmir ist weit, Tempo auch. Tempo!' },
  ],
  analysis: {
    summary: 'Es ging um Tempo 30.',
    topics: [],
    decisions: [{ text: 'Antrag auf Tempo 30 stellen' }],
    tasks: [
      { text: 'Tempo messen', person: 'Tarik' },
      { text: 'Flyer drucken', person: null },
    ],
  },
} as unknown as Meeting;

const found = (term: string) =>
  searchMeeting(meeting, term).map(({ label, text, ranges }) => [
    label,
    ranges.map(([from, to]) => text.slice(from, to)),
  ]);

describe('searchMeeting', () => {
  it('finds in all four parts, whatever the case', () => {
    expect(found(' tempo ')).toEqual([
      ['Transkript · Lena', ['Tempo']],
      ['Transkript · Tarik', ['Tempo', 'Tempo']],
      ['Zusammenfassung', ['Tempo']],
      ['Beschlüsse', ['Tempo']],
      ['Aufgaben', ['Tempo']],
    ]);
  });

  it('points at the transcript segment, and only there', () => {
    expect(searchMeeting(meeting, 'tempo').map(({ segment }) => segment)).toEqual([
      0,
      1,
      null,
      null,
      null,
    ]);
  });

  it('takes everything literally', () => {
    expect(found('(schul')).toEqual([['Transkript · Lena', ['(Schul']]]);
    expect(found('100 %')).toEqual([['Transkript · Lena', ['100 %']]]);
    expect(found('.*')).toEqual([]);
    expect(found('schulstraße')).toEqual([['Transkript · Lena', ['Schulstraße']]]);
    expect(found('SCHULSTRASSE')).toEqual([]);
  });

  it('finds a task by its person, and nothing without a term', () => {
    expect(found('tarik')).toEqual([['Aufgaben', ['Tarik']]]);
    expect(found('  ')).toEqual([]);
  });
});
