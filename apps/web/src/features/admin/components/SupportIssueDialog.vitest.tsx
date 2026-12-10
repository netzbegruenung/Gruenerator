import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { axe } from '../../../test-utils';

import { SupportIssueControl } from './SupportIssueDialog';

const draft = vi.hoisted(() => ({ mutate: vi.fn(), state: {} as Record<string, unknown> }));
const create = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../../support/supportQueries', () => ({
  useAdminIssueDraft: () => ({ mutate: draft.mutate, reset: vi.fn(), ...draft.state }),
  useAdminCreateIssue: () => create,
}));
vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  toast,
}));

const baseDraft = {
  kind: 'bug',
  title: 'PDF export hangs',
  body: '## Summary\nHangs at 90 %',
  area: 'web',
  reason: null,
};

beforeEach(() => {
  draft.mutate.mockReset();
  draft.state = { data: baseDraft, isPending: false, isError: false, error: null };
  create.mutateAsync.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
});

describe('SupportIssueControl', () => {
  it('is disabled with a hint when no GitHub token is configured', () => {
    render(<SupportIssueControl threadId="t1" githubIssue={null} enabled={false} />);
    const button = screen.getByRole('button', { name: /Issue-Entwurf/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('GitHub-Anbindung nicht eingerichtet');
  });

  it('links the existing issue instead of offering a draft', () => {
    render(
      <SupportIssueControl
        threadId="t1"
        githubIssue={{ number: 12, url: 'https://github.com/netzbegruenung/Gruenerator/issues/12' }}
        enabled
      />
    );
    expect(screen.getByRole('link', { name: 'Issue #12' })).toHaveAttribute(
      'href',
      'https://github.com/netzbegruenung/Gruenerator/issues/12'
    );
    expect(screen.queryByRole('button', { name: /Issue-Entwurf/ })).toBeNull();
  });

  it('drafts on open and shows editable, prefilled fields', async () => {
    const user = userEvent.setup();
    render(<SupportIssueControl threadId="t1" githubIssue={null} enabled />);
    await user.click(screen.getByRole('button', { name: /Issue-Entwurf/ }));
    expect(draft.mutate).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Titel')).toHaveValue('PDF export hangs');
    expect(screen.getByLabelText('Text')).toHaveValue('## Summary\nHangs at 90 %');
    expect(screen.getByLabelText('Art')).toHaveValue('bug');
    expect(screen.getByLabelText('Bereich')).toHaveValue('web');
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it('shows the reason of a no_issue verdict and still allows creating', async () => {
    draft.state = {
      ...draft.state,
      data: { ...baseDraft, kind: 'no_issue', reason: 'Usage question.' },
    };
    const user = userEvent.setup();
    render(<SupportIssueControl threadId="t1" githubIssue={null} enabled />);
    await user.click(screen.getByRole('button', { name: /Issue-Entwurf/ }));
    expect(screen.getByText(/Usage question\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Issue anlegen' })).toBeEnabled();
  });

  it('creates the edited issue, toasts the link and closes', async () => {
    create.mutateAsync.mockResolvedValue({
      number: 7,
      url: 'https://github.com/netzbegruenung/Gruenerator/issues/7',
    });
    const user = userEvent.setup();
    render(<SupportIssueControl threadId="t1" githubIssue={null} enabled />);
    await user.click(screen.getByRole('button', { name: /Issue-Entwurf/ }));
    const title = screen.getByLabelText('Titel');
    await user.clear(title);
    await user.type(title, 'Edited title');
    await user.click(screen.getByRole('button', { name: 'Issue anlegen' }));
    expect(create.mutateAsync).toHaveBeenCalledWith({
      kind: 'bug',
      area: 'web',
      title: 'Edited title',
      body: '## Summary\nHangs at 90 %',
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(String(toast.success.mock.calls[0]?.[0])).toContain('#7');
    await waitFor(() => expect(screen.queryByLabelText('Titel')).toBeNull());
  });

  it('shows the server message when creating fails', async () => {
    create.mutateAsync.mockRejectedValue(new Error('Zu diesem Anliegen gibt es schon ein Issue.'));
    const user = userEvent.setup();
    render(<SupportIssueControl threadId="t1" githubIssue={null} enabled />);
    await user.click(screen.getByRole('button', { name: /Issue-Entwurf/ }));
    await user.click(screen.getByRole('button', { name: 'Issue anlegen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Zu diesem Anliegen gibt es schon ein Issue.'
    );
  });

  it('offers a retry when drafting fails', async () => {
    draft.state = { data: undefined, isPending: false, isError: true, error: new Error('x') };
    const user = userEvent.setup();
    render(<SupportIssueControl threadId="t1" githubIssue={null} enabled />);
    await user.click(screen.getByRole('button', { name: /Issue-Entwurf/ }));
    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(draft.mutate).toHaveBeenCalledTimes(2);
  });
});
