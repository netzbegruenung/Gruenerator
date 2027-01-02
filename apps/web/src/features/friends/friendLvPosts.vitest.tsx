import { type FriendLvPostsResponse } from '@gruenerator/contracts';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { FriendLvPostsCard } from './FriendLvPostsCard';

import { axe, renderWithProviders, screen } from '@/test-utils';

const post = (landesverband: string): FriendLvPostsResponse['posts'][number] => ({
  id: landesverband,
  url: `https://www.instagram.com/p/${landesverband}/`,
  caption: `Mehr Züge für ${landesverband}.`,
  publishedAt: '2026-12-31T08:00:00Z',
  imagePath: `/lv-social/images/${landesverband}.webp`,
  account: 'gruene',
  landesverband,
});
function Card({ names }: { names: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <FriendLvPostsCard
      data={{ posts: names.map(post) }}
      locale="de"
      open={open}
      onToggle={() => setOpen(!open)}
    />
  );
}
const show = (names: string[]) => renderWithProviders(<Card names={names} />);

const TITLE = { name: 'Zuletzt aus den Landesverbänden' };

it('zeigt Bild, Text, Landesverband und Datum als Link zum Post', async () => {
  const { container } = show(['Bayern']);
  const link = screen.getByRole('link', { name: /Mehr Züge für Bayern/ });
  expect(link).toHaveAttribute('href', 'https://www.instagram.com/p/Bayern/');
  expect(link).toHaveTextContent('Bayern · 31. Dez.');
  expect(container.querySelector('img')?.getAttribute('src')).toContain(
    '/lv-social/images/Bayern.webp'
  );
  expect(screen.queryByRole('button', TITLE)).toBeNull();
  expect(await axe(container)).toHaveNoViolations();
});

it('zeigt drei und klappt über den Titel alle Landesverbände auf', async () => {
  const { user } = show(['Bayern', 'Berlin', 'Bremen', 'Hessen', 'Saarland']);
  expect(screen.getAllByRole('link')).toHaveLength(3);
  await user.click(screen.getByRole('button', TITLE));
  expect(screen.getAllByRole('link')).toHaveLength(5);
});
