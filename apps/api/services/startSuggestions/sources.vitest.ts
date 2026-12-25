import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('../memory/index.js', () => ({ memoryService: { listApplicable: vi.fn(async () => []) } }));

const { loadSuggestionSources } = await import('./sources.js');

beforeEach(() => {
  query.mockReset();
  query.mockImplementation(async (sql: string) =>
    sql.includes('FROM profiles')
      ? [{ locale: 'de-DE', ai_consent_at: new Date(), memory_enabled: true }]
      : []
  );
});

describe('loadSuggestionSources', () => {
  it('never loads whole document bodies for a 300-character excerpt', async () => {
    await loadSuggestionSources('u1');
    const docSql = query.mock.calls
      .map(([sql]) => sql as string)
      .find((sql) => sql.includes('collaborative_documents'));
    expect(docSql).toMatch(/left\(cd\.content, \$\d+\)/);
    expect(docSql).not.toMatch(/,\s*cd\.content\)/);
  });

  it('schlägt keine Friend-Chats als letzte Arbeit vor', async () => {
    await loadSuggestionSources('u1');
    const chatSql = query.mock.calls
      .map(([sql]) => sql as string)
      .find((sql) => sql.includes('FROM chat_threads'));
    expect(chatSql).toContain('t.friend_id IS NULL');
  });
});
