import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { useAgentStore } from '../../stores/chatStore';
import { axe } from '../../test-utils';

import { ThreadLoadErrorBanner } from './ThreadLoadErrorBanner';

afterEach(() => {
  useAgentStore.setState({ threadRouteError: false });
});

describe('ThreadLoadErrorBanner', () => {
  it('renders nothing while the route is fine', () => {
    const { container } = render(<ThreadLoadErrorBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('announces the failure accessibly and retries on click', async () => {
    useAgentStore.setState({ threadRouteError: true });
    const before = useAgentStore.getState().threadRouteRetry;
    const { container } = render(<ThreadLoadErrorBanner />);

    expect(screen.getByRole('alert')).toHaveTextContent('Chat konnte nicht geladen werden');
    expect(await axe(container)).toHaveNoViolations();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(useAgentStore.getState().threadRouteRetry).toBe(before + 1);
    expect(useAgentStore.getState().threadRouteError).toBe(false);
  });
});
