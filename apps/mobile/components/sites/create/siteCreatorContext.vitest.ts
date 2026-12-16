import { useAgentStore } from '@gruenerator/chat';
import { parseSiteSketchDetail } from '@gruenerator/shared';
import { describe, expect, it } from 'vitest';

import { SITE_CREATOR_CALLBACKS } from './siteCreatorContext';

describe('site creator chat', () => {
  it('parseSiteSketchDetail übernimmt name/ueber/themen/adresse/kopf/blog/frage und verwirft fremde Felder', () => {
    const sketch = parseSiteSketchDetail({
      name: 'Anna Beispiel',
      ueber: 'Stadträtin',
      themen: ['Radwege'],
      adresse: 'anna',
      kopf: 'karte',
      blog: true,
      frage: 'blog',
      fremd: 'weg',
    });
    expect(sketch).toEqual({
      name: 'Anna Beispiel',
      ueber: 'Stadträtin',
      themen: ['Radwege'],
      adresse: 'anna',
      kopf: 'karte',
      blog: true,
      frage: 'blog',
    });
    expect(parseSiteSketchDetail({ themen: 'kein Array' })).toBeNull();
  });

  it('Ersteller-Callbacks ändern currentThreadId und messageCount des agentStore nicht', () => {
    useAgentStore.setState({ currentThreadId: 'main-thread', messageCount: 4 });
    SITE_CREATOR_CALLBACKS.onThreadCreated?.('creator-thread');
    SITE_CREATOR_CALLBACKS.onComplete?.({} as never);
    expect(useAgentStore.getState().currentThreadId).toBe('main-thread');
    expect(useAgentStore.getState().messageCount).toBe(4);
  });
});
