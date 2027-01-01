import { describe, expect, it } from 'vitest';

import { withoutUnitIds } from '../footageBrief.js';

describe('withoutUnitIds', () => {
  it.each([
    ['durch s9 ersetzt', 'durch einen anderen Satz ersetzt'],
    ['Wiederholung von c1.s3', 'Wiederholung von einem anderen Satz'],
    ['durch Satz s9 und s10 ersetzt', 'durch einen anderen Satz ersetzt'],
    ['wie s2, nur schwächer', 'wie ein anderer Satz, nur schwächer'],
    ['Früherer Versuch (s4)', 'Früherer Versuch'],
    ['s7 ist klarer', 'Ein anderer Satz ist klarer'],
    ['Fährt mit der S1 nach Hause', 'Fährt mit der S1 nach Hause'],
  ])('%s', (reason, shown) => {
    expect(withoutUnitIds(reason)).toBe(shown);
  });
});
