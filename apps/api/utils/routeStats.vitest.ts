import express from 'express';
import { type AddressInfo } from 'node:net';
import { afterAll, describe, expect, it } from 'vitest';

import { RouteStatsTracker, trackRoutes } from './routeStats.js';

const TOKEN = 'Ab3_-'.repeat(8) + 'xyz';

describe('route statistics', () => {
  const tracker = new RouteStatsTracker();
  const app = express();
  // The order of routes.ts: the tracker first, the feed mount afterwards.
  app.use('/api/*splat', trackRoutes(tracker));
  const feed = express.Router();
  feed.use(async (_req, res) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    res.send('ok');
  });
  app.use('/api/calendar/feed', feed);
  app.get('/api/things/:id', (_req, res) => void res.send('ok'));
  const server = app.listen(0);
  const get = async (path: string) => {
    const { port } = server.address() as AddressInfo;
    await (await fetch(`http://127.0.0.1:${port}${path}`)).text();
    await new Promise((resolve) => setImmediate(resolve));
  };
  afterAll(() => void server.close());

  it('never keeps the token of a calendar feed, however the path is written', async () => {
    await get(`/api/calendar/feed/${TOKEN}.ics`);
    await get(`/API/Calendar/FEED/${TOKEN}.ics?x=1`);
    expect(JSON.stringify(tracker.getStatsObject())).not.toContain(TOKEN);
  });

  it('still counts other routes', async () => {
    await get('/api/things/7');
    expect(Object.keys(tracker.getStatsObject()).length).toBeGreaterThan(0);
  });
});
