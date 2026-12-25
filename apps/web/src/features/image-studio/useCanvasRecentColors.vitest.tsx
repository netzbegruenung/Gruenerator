import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { type ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { server } from '../../test/msw-server';
import {
  USER_DEFAULTS_QUERY_KEY,
  type UserDefaultsQueryData,
} from '../user-defaults/userDefaultsQueries';

import { useCanvasRecentColors } from './useCanvasRecentColors';

const ENDPOINT = '*/api/auth/profile/user-defaults';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => {
  server.resetHandlers();
  useAuthStore.setState({ isAuthenticated: false });
});

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

/** Serves the account blob and records every PATCH body, like the real endpoint would store it. */
function account(initial: unknown) {
  let stored: Record<string, Record<string, unknown>> = { canvasEditor: { recentColors: initial } };
  const writes: unknown[] = [];
  server.use(
    http.get(ENDPOINT, () =>
      HttpResponse.json({ userDefaults: stored, modelCostRestricted: true })
    ),
    http.patch(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { generator: string; key: string; value: unknown };
      writes.push(body);
      stored = {
        ...stored,
        [body.generator]: { ...stored[body.generator], [body.key]: body.value },
      };
      return HttpResponse.json({
        success: true,
        userDefaults: stored,
        modelCostRestricted: true,
        message: 'ok',
      });
    })
  );
  return writes;
}

describe('useCanvasRecentColors (MSW)', () => {
  it('reads the recent colours from the account', async () => {
    useAuthStore.setState({ isAuthenticated: true });
    account(['#005538', '#F5F1E9']);
    const { result } = renderHook(() => useCanvasRecentColors(), { wrapper });
    await waitFor(() => expect(result.current.colors).toEqual(['#005538', '#F5F1E9']));
  });

  it('drops what is not a string from the stored list', async () => {
    useAuthStore.setState({ isAuthenticated: true });
    account(['#005538', 7, null]);
    const { result } = renderHook(() => useCanvasRecentColors(), { wrapper });
    await waitFor(() => expect(result.current.colors).toEqual(['#005538']));
  });

  it('writes a pick to the account, newest first, without a duplicate', async () => {
    useAuthStore.setState({ isAuthenticated: true });
    const writes = account(['#005538', '#F5F1E9']);
    const { result } = renderHook(() => useCanvasRecentColors(), { wrapper });
    await waitFor(() => expect(result.current.colors).toHaveLength(2));

    act(() => result.current.push('#f5f1e9'));

    await waitFor(() => expect(writes).toHaveLength(1));
    const { value } = writes[0] as { value: string[] };
    expect(value).toHaveLength(2);
    expect(value[0]!.toLowerCase()).toBe('#f5f1e9');
    expect(value[1]).toBe('#005538');
  });

  it('keeps both of two picks in a row', async () => {
    useAuthStore.setState({ isAuthenticated: true });
    const writes = account([]);
    const { result } = renderHook(() => useCanvasRecentColors(), { wrapper });
    await waitFor(() => expect(writes).toHaveLength(0));
    await waitFor(() => expect(result.current.colors).toEqual([]));

    act(() => {
      result.current.push('#005538');
      result.current.push('#E6007E');
    });

    await waitFor(() => expect(writes).toHaveLength(2));
    const last = (writes[1] as { value: string[] }).value.map((c) => c.toLowerCase());
    expect(last).toEqual(['#e6007e', '#005538']);
  });

  it('keeps the query payload shape and modelCostRestricted when a pick is written', async () => {
    useAuthStore.setState({ isAuthenticated: true });
    account(['#005538']);
    let client!: QueryClient;
    const wrapperWithClient = ({ children }: { children: ReactNode }) => {
      client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    };
    const { result } = renderHook(() => useCanvasRecentColors(), { wrapper: wrapperWithClient });
    await waitFor(() => expect(result.current.colors).toEqual(['#005538']));

    act(() => result.current.push('#E6007E'));

    // The optimistic cache write must update `userDefaults` inside the payload and keep the
    // server-side account flag — a bare blob here is what lost stored colours (#6639).
    await waitFor(() => {
      const data = client.getQueryData<UserDefaultsQueryData>(USER_DEFAULTS_QUERY_KEY);
      expect(data?.modelCostRestricted).toBe(true);
      expect(data?.userDefaults?.canvasEditor?.recentColors).toHaveLength(2);
    });
  });

  it('without a session keeps the list in the editor and never calls the API', () => {
    const writes = account(['#005538']);
    const { result } = renderHook(() => useCanvasRecentColors(), { wrapper });
    expect(result.current.colors).toEqual([]);

    act(() => result.current.push('#E6007E'));

    expect(result.current.colors.map((c) => c.toLowerCase())).toEqual(['#e6007e']);
    expect(writes).toHaveLength(0);
  });
});
