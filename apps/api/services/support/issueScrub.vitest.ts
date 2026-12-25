import { describe, expect, it } from 'vitest';

import { scrubIssueText, scrubPageUrl } from './issueScrub.js';

const anna = { name: 'Anna Muster', username: 'amuster', email: 'anna@x.de' };

describe('scrubIssueText', () => {
  it('replaces the person name and email', () => {
    const out = scrubIssueText('Hallo, ich bin Anna Muster, anna@x.de', anna);
    expect(out).not.toMatch(/Anna|Muster|anna@x\.de/);
    expect(out).toContain('the user');
    expect(out).toContain('[email]');
  });

  it('replaces any email, not only the person own', () => {
    expect(scrubIssueText('Schreib an max.mustermann@gruene.de', anna)).toBe('Schreib an [email]');
  });

  it('matches name parts case-insensitively', () => {
    expect(scrubIssueText('Gruß, anna (amuster)', anna)).toBe('Gruß, the user (the user)');
  });

  it('leaves name parts shorter than 3 characters alone', () => {
    const out = scrubIssueText('Es geht um die Liste', {
      name: 'Al Es',
      username: null,
      email: null,
    });
    expect(out).toBe('Es geht um die Liste');
  });

  it('does not touch words that only contain a name part', () => {
    expect(scrubIssueText('Die Annahme stimmt', anna)).toBe('Die Annahme stimmt');
  });

  it('does not double the placeholder when a name part is a common word', () => {
    const dev = { name: 'Development User', username: null, email: null };
    expect(scrubIssueText('The user reports that Development User sees it.', dev)).toBe(
      'The user reports that the user sees it.'
    );
  });

  it('replaces each part of a hyphenated name', () => {
    const p = { name: 'Anna Müller-Lang', username: null, email: null };
    expect(scrubIssueText('Frau Müller und Herr Lang', p)).toBe('Frau the user und Herr the user');
  });

  it('redacts share paths written without a host', () => {
    expect(scrubIssueText('siehe /e/abc123 und /join-group/SECRET', anna)).toBe(
      'siehe /e/[redacted] und /join-group/[redacted]'
    );
  });

  it('neutralizes github mentions', () => {
    expect(scrubIssueText('cc @octocat', anna)).toBe('cc @<!---->octocat');
  });

  it('redacts share tokens inside free text urls', () => {
    expect(scrubIssueText('Link: https://gruenerator.eu/e/abc123?x=1 geht nicht', anna)).toBe(
      'Link: https://gruenerator.eu/e/[redacted] geht nicht'
    );
  });
});

describe('scrubPageUrl', () => {
  it('drops query and hash and redacts share tokens', () => {
    expect(scrubPageUrl('https://gruenerator.eu/e/abc123?x=1#y')).toBe(
      'https://gruenerator.eu/e/[redacted]'
    );
  });

  it.each([
    '/share/tok',
    '/boards/public/tok',
    '/office/tok',
    '/subtitler/share/tok',
    '/vorlagen/v/tok',
    '/docs/tok',
    '/erklaert/tok',
    '/podcast/tok',
  ])('redacts the segment after %s', (path) => {
    const prefix = path.slice(0, path.lastIndexOf('/'));
    expect(scrubPageUrl(`https://gruenerator.eu${path}`)).toBe(
      `https://gruenerator.eu${prefix}/[redacted]`
    );
  });

  it('redacts invite tokens', () => {
    expect(scrubPageUrl('https://gruenerator.eu/join-group/SECRET123')).toBe(
      'https://gruenerator.eu/join-group/[redacted]'
    );
  });

  it.each(['//share/tok', '/Share/tok', '/e%2Ftok'])('normalizes %s before matching', (path) => {
    expect(scrubPageUrl(`https://gruenerator.eu${path}`)).toMatch(/\[redacted\]$/);
  });

  it('redacts token-like segments on unknown routes', () => {
    expect(scrubPageUrl('https://gruenerator.eu/neu/aB3dE5gH7jK9mN1pQ')).toBe(
      'https://gruenerator.eu/neu/[redacted]'
    );
    expect(scrubPageUrl('https://gruenerator.eu/studio/ki-schnitt')).toBe(
      'https://gruenerator.eu/studio/ki-schnitt'
    );
  });

  it('replaces uuid segments', () => {
    expect(scrubPageUrl('https://gruenerator.eu/chat/2f1c1b8e-8f5e-4a4e-9c0e-0a7d2c6f3b11/x')).toBe(
      'https://gruenerator.eu/chat/[id]/x'
    );
  });

  it('keeps plain paths', () => {
    expect(scrubPageUrl('https://gruenerator.eu/studio')).toBe('https://gruenerator.eu/studio');
  });

  it('marks invalid urls', () => {
    expect(scrubPageUrl('not a url')).toBe('[invalid url]');
  });
});
