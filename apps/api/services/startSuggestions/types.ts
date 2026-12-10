import { type StartSuggestion } from '@gruenerator/contracts';

export type SourceKind = 'chat' | 'document' | 'memory';

/** One piece of the person's own work the model may build on. `ref` (c1, d1, m1 …) is what the model cites. */
export interface SourceItem {
  ref: string;
  kind: SourceKind;
  id: string;
  title: string | null;
  excerpt: string;
  updatedAt: string;
}

export interface SuggestionSources {
  userId: string;
  locale: 'de-DE' | 'de-AT';
  hasConsent: boolean;
  memoryEnabled: boolean;
  items: SourceItem[];
}

/** Stored with its sources, so a suggestion whose chat, document or memory is gone is dropped on read. */
export interface CachedSuggestion extends StartSuggestion {
  sources: Array<{ kind: SourceKind; id: string }>;
}
