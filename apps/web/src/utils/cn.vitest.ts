import { cn as uiCn } from '@gruenerator/ui';
import { describe, expect, it } from 'vitest';

import { cn } from './cn';

// tailwind-merge kennt eigene Tokens nicht von selbst: ohne Eintrag gilt
// `text-widget` als Farbe und verschwindet neben `text-foreground`.
describe.each([
  ['@gruenerator/ui', uiCn],
  ['apps/web', cn],
])('cn (%s) with the widget tokens', (_name, merge) => {
  it('keeps size and colour side by side', () => {
    expect(merge('text-widget text-foreground')).toBe('text-widget text-foreground');
    expect(merge('text-widget-title text-muted-foreground')).toBe(
      'text-widget-title text-muted-foreground'
    );
  });

  it('lets the later size and radius win', () => {
    expect(merge('text-sm', 'text-widget')).toBe('text-widget');
    expect(merge('rounded-lg', 'rounded-widget')).toBe('rounded-widget');
  });

  it('keeps font family and weight', () => {
    expect(merge('font-body font-normal')).toBe('font-body font-normal');
  });
});
