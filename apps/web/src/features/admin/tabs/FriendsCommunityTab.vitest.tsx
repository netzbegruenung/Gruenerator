import { beforeEach, describe, expect, it, vi } from 'vitest';

const list = vi.hoisted(() => vi.fn());
const listPosts = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getContractsClient: () => ({ adminSharepicQuality: { list, listPosts } }),
}));

import FriendsCommunityTab from './FriendsCommunityTab';

import { axe, renderWithProviders, screen } from '@/test-utils';

const post = (n: number) => ({
  messageId: `00000000-0000-4000-8000-00000000000${n}`,
  createdAt: '2027-01-02T10:00:00.000Z',
  content: `Post ${n}\nZweite Zeile`,
  recipe: 'Instagram',
});
const page = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

describe('FriendsCommunityTab', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue(page([]));
    listPosts.mockReset();
  });

  it('lists shared posts behind their own tab and loads the next page', async () => {
    listPosts.mockResolvedValueOnce(page([post(1)], 'c1')).mockResolvedValueOnce(page([post(2)]));
    const { user, container } = renderWithProviders(<FriendsCommunityTab />);
    expect(await screen.findByText('Noch keine geteilten Sharepics.')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Posts' }));
    expect(await screen.findByText(/Post 1/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mehr laden' }));
    expect(await screen.findByText(/Post 2/)).toBeInTheDocument();
    expect(listPosts).toHaveBeenLastCalledWith({ query: { cursor: 'c1' } });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says so when loading fails', async () => {
    listPosts.mockResolvedValue({ status: 500, body: { success: false, message: 'x' } });
    const { user } = renderWithProviders(<FriendsCommunityTab />);
    await user.click(screen.getByRole('tab', { name: 'Posts' }));
    expect(await screen.findByText('Die Posts konnten nicht geladen werden.')).toBeInTheDocument();
  });
});
