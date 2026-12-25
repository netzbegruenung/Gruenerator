import axios, { type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GrueneApiClient } from './GrueneApiClient.js';

describe('GrueneApiClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('authenticates offboarding calls via Basic Auth, never x-api-key', async () => {
    const seen: InternalAxiosRequestConfig[] = [];
    const adapter: AxiosAdapter = (config) => {
      seen.push(config);
      return Promise.resolve({
        data: { data: [], meta: {} },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      });
    };
    const create = axios.create.bind(axios);
    vi.spyOn(axios, 'create').mockImplementation((cfg) => create({ ...cfg, adapter }));

    const client = new GrueneApiClient({
      GRUENE_API_BASEURL: 'https://api.example.test',
      GRUENE_API_USERNAME: 'gruenerator',
      GRUENE_API_PASSWORD: 'secret',
      BATCH_SIZE: 10,
      REQUEST_LIMIT: 10,
    });
    await client.findUsersToOffboard(1, null);
    await client.batchUpdateOffboardingUsers([]);

    expect(seen).toHaveLength(2);
    for (const config of seen) {
      expect(config.auth).toEqual({ username: 'gruenerator', password: 'secret' });
      expect(config.headers.get('x-api-key')).toBeUndefined();
    }
  });
});
