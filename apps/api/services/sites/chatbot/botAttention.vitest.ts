import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  set: vi.fn(),
  notify: vi.fn(),
  ready: true,
}));

vi.mock('../../../utils/redis/client.js', () => ({
  redisClient: {
    get isReady() {
      return h.ready;
    },
    set: h.set,
  },
}));
vi.mock('../../notifications/NotificationService.js', () => ({ createNotification: h.notify }));
vi.mock('./siteChatbots.js', () => ({ chatbotSlug: () => 'frag-anna-abc123' }));

const { mostlyUnhelpful, notifyChatbotAttention } = await import('./botAttention.js');

const BOT = {
  row: { id: 'bot-1', name: 'Frag Anna' },
  ownerId: 'owner-1',
  notebookIds: [],
  systemNotebookIds: [],
} as unknown as Parameters<typeof notifyChatbotAttention>[0];

beforeEach(() => {
  h.set.mockReset().mockResolvedValue('OK');
  h.notify.mockReset().mockResolvedValue(undefined);
  h.ready = true;
});

describe('mostlyUnhelpful', () => {
  it('needs ten thumbs and more than half of them down', () => {
    expect(mostlyUnhelpful(0, 9)).toBe(false);
    expect(mostlyUnhelpful(5, 5)).toBe(false);
    expect(mostlyUnhelpful(4, 6)).toBe(true);
  });
});

describe('notifyChatbotAttention', () => {
  it('tells the owner, linking the Chatbot editor', async () => {
    await notifyChatbotAttention(BOT, 'day_limit', new Date('2026-12-22T10:00:00Z'));
    expect(h.set).toHaveBeenCalledWith('chatbot:attention:bot-1:2026-12-22', 'day_limit', {
      NX: true,
      EX: 26 * 60 * 60,
    });
    expect(h.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner-1',
        type: 'chatbot_attention',
        title: '„Frag Anna“ hat sein Tageslimit erreicht',
        actionUrl: '/sites/chatbots/frag-anna-abc123',
      })
    );
  });

  it('stays quiet when it already told her today, and without Redis', async () => {
    h.set.mockResolvedValue(null);
    await notifyChatbotAttention(BOT, 'unhelpful');
    h.ready = false;
    await notifyChatbotAttention(BOT, 'unhelpful');
    expect(h.notify).not.toHaveBeenCalled();
  });
});
