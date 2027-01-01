import { describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';

import { HEADER_BACK_HIT_SLOP, HEADER_BACK_ICON_SIZE, HeaderBackButton } from './HeaderBackButton';

describe('HeaderBackButton', () => {
  it('is a labelled button with a touch target of at least 44 pt (#6271)', async () => {
    const view = await render(<HeaderBackButton onPress={jest.fn()} />);
    const button = view.getByRole('button', { name: 'Zurück' });
    expect(button.props.hitSlop).toBe(HEADER_BACK_HIT_SLOP);
    expect(HEADER_BACK_ICON_SIZE + 2 * HEADER_BACK_HIT_SLOP).toBeGreaterThanOrEqual(44);
  });
});
