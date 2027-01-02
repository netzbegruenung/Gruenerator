/**
 * HTTP-level tests for `/api/mail-inbox` and the attachment download with the
 * services mocked: config switch, status mapping and download headers. Ownership
 * and the Papierkorb are SQL and live in `mailInboxMessages.db.vitest.ts`, the
 * guards of the prefix in `mailInboxGate.vitest.ts`.
 */
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const services = vi.hoisted(() => ({
  config: { domain: 'mail.example.org' } as object | null,
  ensureAddress: vi.fn(),
  replaceAddress: vi.fn(),
  listSenders: vi.fn(),
  addSender: vi.fn(),
  confirmSender: vi.fn(),
  removeSender: vi.fn(),
  listMessages: vi.fn(),
  getMessage: vi.fn(),
  trashMessage: vi.fn(),
  attachmentForDownload: vi.fn(),
  logged: vi.fn(),
}));

vi.mock('../../services/mailInbox/config.js', () => ({
  mailInboxConfig: () => services.config,
}));
vi.mock('../../services/mailInbox/addresses.js', () => ({
  ensureAddress: services.ensureAddress,
  replaceAddress: services.replaceAddress,
}));
vi.mock('../../services/mailInbox/senders.js', () => ({
  listSenders: services.listSenders,
  addSender: services.addSender,
  confirmSender: services.confirmSender,
  removeSender: services.removeSender,
}));
vi.mock('../../services/mailInbox/messages.js', () => ({
  listMessages: services.listMessages,
  getMessage: services.getMessage,
  trashMessage: services.trashMessage,
  attachmentForDownload: services.attachmentForDownload,
}));
vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({
    error: services.logged,
    warn: services.logged,
    info: vi.fn(),
    debug: vi.fn(),
  }),
}));

const { mountMailInboxContractRouter, requireMailInboxConfigured } =
  await import('./mailInboxContractRouter.js');
const { default: fileRouter } = await import('./mailInboxFileController.js');

const ID = randomUUID();
let server: Server;
let baseUrl = '';
let dir = '';

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mail-door-'));
  await writeFile(path.join(dir, 'file'), '<script>1</script>');
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: 'user-1' } as typeof req.user;
    next();
  });
  app.use('/api/mail-inbox', requireMailInboxConfigured);
  mountMailInboxContractRouter(app);
  app.use('/api/mail-inbox/attachments', fileRouter);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(dir, { recursive: true, force: true });
});

beforeEach(() => {
  vi.resetAllMocks();
  services.config = { domain: 'mail.example.org' };
});

const call = (method: string, url: string, body?: unknown) =>
  fetch(`${baseUrl}/api/mail-inbox${url}`, {
    method,
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });

const attachment = (name: string, file = 'file') =>
  services.attachmentForDownload.mockResolvedValue({
    path: path.join(dir, file),
    name,
    sizeBytes: 999,
  });

it('answers 404 everywhere without config', async () => {
  services.config = null;
  for (const url of ['', '/messages', `/attachments/${ID}`]) {
    expect((await call('GET', url)).status).toBe(404);
  }
  expect(services.ensureAddress).not.toHaveBeenCalled();
  expect(services.attachmentForDownload).not.toHaveBeenCalled();
});

describe('contract routes', () => {
  it('gives the address and the senders', async () => {
    services.ensureAddress.mockResolvedValue('anna-abc123@mail.example.org');
    services.listSenders.mockResolvedValue([]);
    const res = await call('GET', '');
    expect(await res.json()).toEqual({ address: 'anna-abc123@mail.example.org', senders: [] });
    expect(services.ensureAddress).toHaveBeenCalledWith('user-1');
  });

  it.each([
    ['SENDER_TAKEN', 409],
    ['SENDER_LIMIT', 409],
    ['RATE_LIMITED', 429],
  ] as const)('answers %s with %i', async (code, status) => {
    services.addSender.mockResolvedValue({ ok: false, code });
    const res = await call('POST', '/senders', { email: 'eva@example.org' });
    expect(res.status).toBe(status);
  });

  it('answers 410 for a used link', async () => {
    services.confirmSender.mockResolvedValue(null);
    expect((await call('POST', '/senders/confirm', { token: 't' })).status).toBe(410);
  });

  it('answers 404 for what the person does not have', async () => {
    services.getMessage.mockResolvedValue(null);
    services.trashMessage.mockResolvedValue(false);
    services.removeSender.mockResolvedValue(false);
    expect((await call('GET', `/messages/${ID}`)).status).toBe(404);
    expect((await call('DELETE', `/messages/${ID}`)).status).toBe(404);
    expect((await call('DELETE', `/senders/${ID}`)).status).toBe(404);
  });

  it('hands out neither the text of an error nor logs it', async () => {
    services.addSender.mockRejectedValue(new Error('duplicate key eva@example.org'));
    const res = await call('POST', '/senders', { email: 'eva@example.org' });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('eva@example.org');
    expect(JSON.stringify(services.logged.mock.calls)).not.toContain('eva@example.org');
  });
});

describe('download', () => {
  it.each([
    ['rechnung.html', 'rechnung.html', 'rechnung.html'],
    [
      'Bericht für Jörg (1).pdf',
      'Bericht f_r J_rg (1).pdf',
      'Bericht%20f%C3%BCr%20J%C3%B6rg%20%281%29.pdf',
    ],
  ])('sends %s as a download', async (name, ascii, extended) => {
    attachment(name);
    const res = await call('GET', `/attachments/${ID}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/octet-stream');
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="${ascii}"; filename*=UTF-8''${extended}`
    );
    // The size of the file on disk, not the recorded one.
    expect(res.headers.get('content-length')).toBe('18');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.text()).toBe('<script>1</script>');
    expect(services.attachmentForDownload).toHaveBeenCalledWith('user-1', ID);
  });

  it('answers 404 for a foreign attachment and for a file that is gone', async () => {
    services.attachmentForDownload.mockResolvedValue(null);
    expect((await call('GET', `/attachments/${ID}`)).status).toBe(404);
    attachment('plan.txt', 'missing');
    const res = await call('GET', `/attachments/${ID}`);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain(dir);
  });
});
