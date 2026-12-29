import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const mounts = vi.hoisted(() => vi.fn());
vi.mock('../editor/SiteEditor', () => ({
  SiteEditor: () => {
    useEffect(() => void mounts(), []);
    return <p>Editor</p>;
  },
}));
vi.mock('../hooks/useSite', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSiteByHandle: () => ({
    site: { id: 's1', subdomain: 'anna' },
    role: 'admin',
    locale: 'de-DE',
    isLoading: false,
  }),
}));
vi.mock('../blog/blogApi', () => ({
  useSitePosts: () => ({ data: { posts: [{ id: 'p1', documentId: null }] } }),
}));
vi.mock('../SitesContext', () => ({ useSitesPaths: () => ({}) }));

import { EditPage } from './EditPage';

function Page() {
  const [postId, setPostId] = useState<string | null>(null);
  return (
    <>
      <button type="button" onClick={() => setPostId(postId ? null : 'p1')}>
        {postId ? 'zur Liste' : 'zum Artikel'}
      </button>
      <EditPage handle="anna" blog={{ postId }} />
    </>
  );
}

describe('EditPage, Blog ohne Dokument', () => {
  it('behält den Editor zwischen Liste und Artikel', async () => {
    render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'zum Artikel' }));
    await userEvent.click(screen.getByRole('button', { name: 'zur Liste' }));
    expect(screen.getByText('Editor')).toBeInTheDocument();
    expect(mounts).toHaveBeenCalledOnce();
  });
});
