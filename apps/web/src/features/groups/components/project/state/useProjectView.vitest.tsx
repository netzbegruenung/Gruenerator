import { act, renderHook } from '@testing-library/react';
import { type ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { useProjectView } from './useProjectView';

beforeAll(() => vi.stubGlobal('scrollTo', vi.fn()));

function setup(url: string) {
  return renderHook(
    () => ({
      ...useProjectView({ austausch: true, aufgaben: true }),
      search: useLocation().search,
      navigate: useNavigate(),
    }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
      ),
    }
  );
}

describe('useProjectView', () => {
  it('opens a view as its own history step; the filter does not add one', async () => {
    const { result } = setup('/projekte/a');
    act(() => result.current.openView('workplace'));
    act(() => result.current.setFilter('medien'));
    expect(result.current).toMatchObject({ view: 'workplace', filter: 'medien' });
    expect(result.current.search).toBe('?ansicht=workplace&art=medien');
    await act(async () => void result.current.navigate(-1));
    expect(result.current.view).toBe('uebersicht');
  });

  it('keeps old tab links working', () => {
    expect(setup('/projekte/a?ansicht=office').result.current.filter).toBe('dokumente');
    expect(setup('/projekte/a?ansicht=studio').result.current.filter).toBe('medien');
    expect(setup('/projekte/a?ansicht=aufgaben').result.current.view).toBe('aufgaben');
    expect(setup('/projekte/a?beitrag=s1').result.current.view).toBe('austausch');
  });

  it('leaving a post link drops the post, so the overview stays open', () => {
    const { result } = setup('/projekte/a?beitrag=s1');
    act(() => result.current.openView('uebersicht'));
    expect(result.current).toMatchObject({ view: 'uebersicht', search: '' });
  });
});
