import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { renderWithProviders, screen, waitFor, axe } from '../../../test-utils';

import { AssignRoleForm } from './RoleAssignments';

const url = 'http://localhost/api/auth/admin/landesverbaende';
beforeAll(() =>
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }))
);

it('keeps project and primary LV opt-in and sends only the selected role', async () => {
  const saved = vi.fn();
  const onDone = vi.fn();
  server.use(
    http.get(url, () =>
      HttpResponse.json({
        success: true,
        data: [
          { id: 'berlin', name: 'Berlin' },
          { id: 'hessen', name: 'Hessen' },
        ],
      })
    ),
    http.get(url + '/berlin/roles', () =>
      HttpResponse.json({
        primaryId: 'hessen',
        projectAvailable: true,
        selectedUserInProject: false,
        people: [],
        options: [
          { key: 'landesgeschaeftsstelle', label: 'LGS' },
          { key: 'landtagsfraktion', label: 'Fraktion' },
        ],
      })
    ),
    http.post(url + '/berlin/roles', async ({ request }) => {
      saved(await request.json());
      return HttpResponse.json({ success: true });
    })
  );
  const userId = '84e23b53-4d82-456e-a56a-eb8ba93b638e';
  const { user, container } = renderWithProviders(
    <AssignRoleForm lvId="berlin" userId={userId} onDone={onDone} />
  );
  const select = await screen.findByRole('combobox');
  expect(select).toHaveValue('landesgeschaeftsstelle');
  expect(screen.getByLabelText(/Primären Landesverband/)).not.toBeChecked();
  const project = screen.getByLabelText(/Als Mitglied/);
  expect(project).not.toBeChecked();
  expect(await axe(container)).toHaveNoViolations();
  await user.selectOptions(select, 'landtagsfraktion');
  await user.click(project);
  await user.click(screen.getByRole('button', { name: 'Rolle zuweisen' }));
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  expect(saved).toHaveBeenCalledWith({
    userId,
    role: 'landtagsfraktion',
    addToProject: true,
    makePrimary: false,
  });
});
