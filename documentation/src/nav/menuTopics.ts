// The mobile main menu (startpage, and "← Alle Themen" on a docs page): the
// sidebar's groups, each leading to its overview page. The guide groups are read
// from their _category_.json, so a new folder shows up here by itself. A wrong
// address fails the build through `onBrokenLinks`.
// Node only (reads files): import this from docusaurus.config.ts alone.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Category = { label: string; position: number; link?: { slug?: string } };

/** Docusaurus' default address of a category page, e.g. /docs/category/bilder--videos. */
const categoryPath = (label: string): string =>
  `/docs/category/${label
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-')}`;

export function menuTopics(siteDir: string): { label: string; to: string }[] {
  const guides = join(siteDir, 'docs/guides');
  const groups = readdirSync(guides)
    .map((dir) => join(guides, dir, '_category_.json'))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, 'utf8')) as Category)
    .sort((a, b) => a.position - b.position)
    .map(({ label, link }) => ({
      label,
      to: link?.slug ? `/docs${link.slug}` : categoryPath(label),
    }));

  return [
    { label: 'Übersicht', to: '/docs/guides' },
    { label: 'Videoguides', to: '/docs/guides/videos' },
    ...groups,
    { label: 'Über den Grünerator', to: categoryPath('Über den Grünerator') },
    { label: 'Sonstiges', to: categoryPath('Sonstiges') },
  ];
}
