import { describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useMentionCatalog } from './useMentionablesSync';

jest.mock('@gruenerator/chat', () => ({}));
jest.mock('@gruenerator/shared/api', () => ({}));
jest.mock('@gruenerator/shared/grueneratoren', () => ({}));
jest.mock('@gruenerator/shared/hooks', () => ({}));

let catalogue: string[] = [];
const readCatalogue = () => catalogue;

function Names() {
  return <Text>{`Liste:${useMentionCatalog(readCatalogue).join(',')}`}</Text>;
}

describe('useMentionCatalog', () => {
  it('shows a list that arrives after the surface opened', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    await render(
      <QueryClientProvider client={client}>
        <Names />
      </QueryClientProvider>
    );
    expect(screen.getByText('Liste:')).toBeTruthy();

    await act(async () => {
      await client.fetchQuery({
        queryKey: ['mention-user-agents'],
        queryFn: () => {
          catalogue = ['anna'];
          return catalogue;
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByText('Liste:anna')).toBeTruthy();
  });
});
