import { type ArticleDoc, type UnsplashCredits } from '@gruenerator/contracts';
import { type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ImageCreditsProvider } from './ImageCredit.js';
import { SiteImage } from './SiteImage.js';
import { SiteRichText } from './SiteRichText.js';

const PHOTO = 'https://images.unsplash.com/photo-1500000000000-abcdef123456?ixid=M3w1MDB8MHwx';
const CREDITS: UnsplashCredits = {
  [PHOTO]: {
    photographer: 'Ada Lens',
    profileUrl: 'https://unsplash.com/@ada?utm_source=gruenerator',
  },
};
const html = (node: ReactNode, credits = CREDITS) =>
  renderToStaticMarkup(<ImageCreditsProvider credits={credits}>{node}</ImageCreditsProvider>);

describe('Unsplash credit at the image', () => {
  it('names and links the photographer and Unsplash, and sizes the photo on Unsplash', () => {
    const out = html(<SiteImage url={PHOTO} slot="aside" />);
    expect(out).toContain(
      '<a href="https://unsplash.com/@ada?utm_source=gruenerator">Ada Lens</a>'
    );
    expect(out).toContain(
      'href="https://unsplash.com/?utm_source=gruenerator&amp;utm_medium=referral"'
    );
    expect(out).toContain(`${PHOTO}&amp;w=800&amp;fm=webp`);
    expect(out).toContain('400w');
  });

  it('still names Unsplash when no credit is recorded', () => {
    const out = html(<SiteImage url={PHOTO} slot="aside" />, {});
    expect(out).toContain('Foto: <a href="https://unsplash.com/');
    expect(out).not.toContain('Ada Lens');
  });

  it('inside a card the credit is text: links cannot nest', () => {
    const out = html(<SiteImage url={PHOTO} slot="card" creditLinks={false} />);
    expect(out).toContain('Foto: Ada Lens / Unsplash');
    expect(out).not.toContain('<a ');
  });

  it('an own image carries no credit', () => {
    const out = html(<SiteImage url="/api/share/abcdefgh/preview" slot="aside" />);
    expect(out).not.toContain('Foto:');
    expect(out).not.toContain('<small');
  });

  it('an article picture from Unsplash is credited in its caption instead of a typed credit', () => {
    const doc: ArticleDoc = {
      type: 'doc',
      content: [
        {
          type: 'image',
          attrs: { src: PHOTO, alt: 'Radweg', caption: 'Neue Radstraße', credit: 'Foto: falsch' },
        },
      ],
    };
    const out = html(<SiteRichText content={doc} />);
    expect(out).toContain('Neue Radstraße · Foto: <a href="https://unsplash.com/@ada');
    expect(out).not.toContain('falsch');
  });
});
