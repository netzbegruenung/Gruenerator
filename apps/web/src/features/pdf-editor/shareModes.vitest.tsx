import { ShareDialogBody, type DocumentSharing } from '@gruenerator/docs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

const noop = { mutate: () => undefined, isPending: false };

function sharing(): DocumentSharing {
  return {
    collaborators: [],
    shareSettings: { share_mode: 'private', share_permission: 'viewer' },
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
});
