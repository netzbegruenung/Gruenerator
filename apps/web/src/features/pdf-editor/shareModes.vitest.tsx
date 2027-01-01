import { ShareDialogBody, type DocumentSharing } from '@gruenerator/docs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

const noop = { mutate: () => undefined, isPending: false };

function sharing(mode: 'private' | 'authenticated' | 'public' = 'private'): DocumentSharing {
  return {
    collaborators: [],
    shareSettings: { share_mode: mode, share_permission: 'viewer' },
    userGroups: [],
    documentGroups: [],
    isLoading: false,
    error: null,
    setShareMode: noop,
    setSharePermission: noop,
    updatePermission: noop,
    revokeAccess: noop,
    shareWithGroup: noop,
    updateGroupPermission: noop,
    unshareFromGroup: noop,
  } as unknown as DocumentSharing;
}

describe('share dialog modes', () => {
  it('can hide the public link', () => {
    render(
      <ShareDialogBody
        sharing={sharing()}
        shareUrl="http://x/y"
        shareModes={['private', 'authenticated']}
      />
    );
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Privat', 'Mit Anmeldung']);
  });

  it('offers every mode by default', () => {
    render(<ShareDialogBody sharing={sharing()} shareUrl="http://x/y" />);
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  const HINT = 'Öffentliche Links sind beim PDF-Editor immer nur zum Ansehen.';

  it('offers public with a view-only hint and no editor option', () => {
    render(
      <ShareDialogBody
        sharing={sharing('public')}
        shareUrl="http://x/y"
        shareModes={['private', 'authenticated', 'public']}
        publicViewOnlyHint={HINT}
      />
    );
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(screen.queryByLabelText('Link-Berechtigung')).toBeNull();
  });

  it('keeps the permission select for the login mode', () => {
    render(
      <ShareDialogBody
        sharing={sharing('authenticated')}
        shareUrl="http://x/y"
        publicViewOnlyHint={HINT}
      />
    );
    expect(screen.getByLabelText('Link-Berechtigung')).toBeInTheDocument();
    expect(screen.queryByText(HINT)).toBeNull();
  });
});
