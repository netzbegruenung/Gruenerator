import { STUDIO_FORMATS } from '@gruenerator/shared/studio';
import { describe, expect, it } from '@jest/globals';
import { render } from '@testing-library/react-native';

import { FormatSymbol } from './formatSymbols';

describe('FormatSymbol', () => {
  const cases = STUDIO_FORMATS.flatMap((format) =>
    (['de-DE', 'de-AT'] as const).map((locale) => [format.id, locale] as const)
  );

  it.each(cases)('renders %s for %s, hidden from accessibility', async (id, locale) => {
    const view = await render(<FormatSymbol id={id} locale={locale} height={72} />);
    const root = view.toJSON() as { props: Record<string, unknown> } | null;
    expect(root).not.toBeNull();
    expect(root?.props.accessibilityElementsHidden).toBe(true);
    expect(root?.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});
