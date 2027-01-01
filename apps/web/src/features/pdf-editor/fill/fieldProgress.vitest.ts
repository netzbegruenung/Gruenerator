import type { PdfFieldDef, PdfFieldState } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { PAGE_ID } from '../testFixtures';

import { fieldStatus, nextField, orderFields, todayString } from './fieldProgress';

const def = (id: string, origin: PdfFieldDef['origin'], y = 10): PdfFieldDef => ({
  id,
  origin,
  name: id,
  label: id,
  kind: 'text',
  options: [],
  pageId: PAGE_ID,
  box: { x: 10, y, w: 100, h: 20 },
});
const state = (value: string, confirmed = true): PdfFieldState => ({
  value,
  confirmed,
  filledBy: 'person',
});
const none = new Set<string>();

describe('fieldStatus', () => {
  it('an unconfirmed anchor is check', () => {
    expect(fieldStatus(def('a', 'anchor'), state('x', false), none)).toBe('check');
    expect(fieldStatus(def('a', 'anchor'), null, none)).toBe('check');
  });
  it('an empty acroform field is fill', () => {
    expect(fieldStatus(def('a', 'acroform'), null, none)).toBe('fill');
    expect(fieldStatus(def('a', 'acroform'), state(''), none)).toBe('fill');
  });
  it('a confirmed field with a value in pendingIds is fill', () => {
    expect(fieldStatus(def('a', 'anchor'), state('x'), new Set(['a']))).toBe('fill');
    expect(fieldStatus(def('a', 'anchor'), state('x'), none)).toBe('done');
  });
});

describe('nextField', () => {
  const defs = [def('a', 'acroform', 10), def('b', 'anchor', 20), def('c', 'acroform', 30)];
  it('prefers a position to check over an empty field', () => {
    expect(nextField(defs, { b: state('x', false) }, none, null)).toBe('b');
  });
  it('then goes to the next empty field, wrapping around', () => {
    const states = { a: state(''), b: state('x'), c: state('z') };
    expect(nextField(defs, states, none, 'c')).toBe('a');
  });
  it('returns null at the end', () => {
    const states = { a: state('1'), b: state('2'), c: state('3') };
    expect(nextField(defs, states, none, 'a')).toBeNull();
  });
});

describe('helpers', () => {
  it('orders by page, then reading order', () => {
    const ordered = orderFields([def('b', 'anchor', 40), def('a', 'anchor', 5)], [{ id: PAGE_ID }]);
    expect(ordered.map((d) => d.id)).toEqual(['a', 'b']);
  });
  it('formats a local date as dd.MM.yyyy', () => {
    expect(todayString(new Date(2026, 11, 1))).toBe('01.12.2026');
  });
});
