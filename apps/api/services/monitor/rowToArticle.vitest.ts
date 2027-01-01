import { monitorArticleSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { rowToArticle } from './MonitorService.js';

const row = {
  url: 'https://example.org/a',
  title: 'A',
  excerpt: null,
  source: 'WDR',
  locale: 'de',
  primary_topic: null,
  topic_scores: null,
};

describe('rowToArticle', () => {
  it('turns the Date pg returns for timestamptz into an ISO string', () => {
    const article = rowToArticle({ ...row, published_at: new Date('2026-12-31T10:00:00Z') });
    expect(article.publishedAt).toBe('2026-12-31T10:00:00.000Z');
    expect(monitorArticleSchema.safeParse(article).success).toBe(true);
  });

  it('keeps a missing date null', () => {
    expect(rowToArticle({ ...row, published_at: null }).publishedAt).toBeNull();
  });
});
