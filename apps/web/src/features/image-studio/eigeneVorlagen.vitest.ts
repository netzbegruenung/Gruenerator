import {
  GRUENERATOR_TEMPLATE_TYPE,
  type CanvasListItem,
  type UserTemplate,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getState = vi.fn();
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@gruenerator/shared/api')>()),
  getContractsClient: () => ({ canvas: { getState } }),
}));

const { eigeneVorlagen, loadCanvasPages, RECENT_DESIGNS } = await import('./eigeneVorlagen');

const template = (over: Partial<UserTemplate>): UserTemplate => ({
  id: 't1',
  title: 'OV-Termin',
  description: null,
  type: 'template',
  template_type: GRUENERATOR_TEMPLATE_TYPE,
  external_url: null,
  preview_image_url: '/t1.png',
  images: [],
  categories: [],
  tags: [],
  content_data: { canvasId: 'snap-1', canvasType: 'freeform', format: 'post-portrait' },
  is_private: true,
  status: 'draft',
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
  ...over,
});

const canvas = (over: Partial<CanvasListItem>): CanvasListItem => ({
  id: 'c1',
  title: 'Radweg jetzt',
  created_by: 'me',
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  permissions: null,
  is_public: false,
  template_type: 'freeform',
  base_template_id: null,
  thumbnail_url: null,
  page_count: 1,
  format: 'post-portrait',
  ...over,
});

const OPTS = { userId: 'me', openCanvasId: 'open' };

beforeEach(() => getState.mockReset());

describe('eigeneVorlagen', () => {
  it('puts the saved Vorlagen first, then the designs, newest first', () => {
    const result = eigeneVorlagen(
      [template({ id: 'alt' }), template({ id: 'neu', updated_at: '2026-11-25T10:00:00Z' })],
      [
        canvas({ id: 'c-alt', updated_at: '2026-10-01T10:00:00Z' }),
        canvas({ id: 'c-neu', updated_at: '2026-11-29T10:00:00Z' }),
      ],
      OPTS
    );
    expect(result.map((e) => [e.kind, e.id])).toEqual([
      ['vorlage', 'neu'],
      ['vorlage', 'alt'],
      ['design', 'c-neu'],
      ['design', 'c-alt'],
    ]);
    expect(result[0]).toMatchObject({ format: 'post-portrait', thumb: '/t1.png' });
  });

  it('leaves out other kinds of templates and ones without a snapshot', () => {
    const result = eigeneVorlagen(
      [template({ template_type: 'canva' }), template({ id: 't2', content_data: {} })],
      [],
      OPTS
    );
    expect(result).toEqual([]);
  });

  it('leaves out the open design, others’ designs and the snapshots of the Vorlagen', () => {
    const result = eigeneVorlagen(
      [template({})],
      [
        canvas({ id: 'open' }),
        canvas({ id: 'fremd', created_by: 'someone' }),
        canvas({ id: 'snap-1' }),
        canvas({ id: 'mine' }),
      ],
      OPTS
    );
    expect(result.filter((e) => e.kind === 'design').map((e) => e.id)).toEqual(['mine']);
  });

  it(`offers at most ${RECENT_DESIGNS} designs`, () => {
    const many = Array.from({ length: RECENT_DESIGNS + 3 }, (_, i) => canvas({ id: `c${i}` }));
    expect(eigeneVorlagen([], many, OPTS)).toHaveLength(RECENT_DESIGNS);
  });

  it('loads a Vorlage’s pages from its snapshot, not from a design', async () => {
    getState.mockResolvedValue({ status: 200, body: { pageDefs: [] } });
    const [vorlage] = eigeneVorlagen([template({})], [], OPTS);
    await expect(vorlage!.compose()).rejects.toThrow('canvas has no pages');
    expect(getState).toHaveBeenCalledWith({ params: { id: 'snap-1' }, query: { pages: 'defs' } });
  });
});

describe('loadCanvasPages', () => {
  it('keeps every page with its template', async () => {
    getState.mockResolvedValue({
      status: 200,
      body: {
        state: {},
        source: 'yjs',
        version: null,
        pageDefs: [
          { id: 'p1', configId: 'freeform', state: { a: 1 } },
          { id: 'p2', configId: 'dreizeilen', state: { b: 2 } },
        ],
      },
    });
    expect(await loadCanvasPages('c1')).toEqual([
      { configId: 'freeform', state: { a: 1 } },
      { configId: 'dreizeilen', state: { b: 2 } },
    ]);
  });

  it('fails on an error answer', async () => {
    getState.mockResolvedValue({ status: 403, body: { error: 'Access denied' } });
    await expect(loadCanvasPages('c1')).rejects.toThrow('HTTP 403');
  });
});
