import {
  ARTIFACT_TYPE_META,
  subtypeToArtifactKind,
  type ArtifactKind,
} from '@gruenerator/shared/docs';
import { BookOpenText, Code2, Globe } from 'lucide-react';

import type { ActiveArtifact } from '../../stores/artifactLiveStore';
import type { ComponentType } from 'react';

export type PanelKind =
  ArtifactKind | 'karussell' | 'social' | 'html' | 'svg' | 'research' | 'browser';

export interface PanelKindMeta {
  label: string;
  color: string;
  bg: string;
  Icon: ComponentType<{ className?: string }>;
}

type ExtraKind = Exclude<PanelKind, ArtifactKind>;

const SHARE = ARTIFACT_TYPE_META.sharepic;
const NEUTRAL = { color: 'var(--color-foreground-muted)', bg: 'var(--color-background-alt)' };

const EXTRA_META: Record<ExtraKind, PanelKindMeta> = {
  karussell: { label: 'Karussell', color: SHARE.color, bg: SHARE.bg, Icon: SHARE.Icon },
  social: { label: 'Social-Post', color: SHARE.color, bg: SHARE.bg, Icon: SHARE.Icon },
  html: { label: 'HTML', ...NEUTRAL, Icon: Code2 },
  svg: { label: 'SVG', ...NEUTRAL, Icon: Code2 },
  research: { label: 'Recherche', ...NEUTRAL, Icon: BookOpenText },
  browser: { label: 'Browser', ...NEUTRAL, Icon: Globe },
};

function isArtifactKind(kind: PanelKind): kind is ArtifactKind {
  return kind in ARTIFACT_TYPE_META;
}

export function panelKindMeta(kind: PanelKind): PanelKindMeta {
  return isArtifactKind(kind) ? ARTIFACT_TYPE_META[kind] : EXTRA_META[kind];
}

export function artifactPanelKind(active: ActiveArtifact): PanelKind {
  if (active.type === 'document') return subtypeToArtifactKind(active.subtype);
  if (active.type === 'research_log') return 'research';
  if (active.type === 'browser_session') return 'browser';
  return active.type;
}

/** Server labels that say what a card is, not what it shows. */
const GENERIC_SHAREPIC_LABELS = new Set(['Sharepic', 'Überarbeitet']);

/**
 * Panel/switcher title of a sharepic or carousel: the first slide's text when
 * there is one, else a descriptive template label, else the kind. „Überarbeitet“
 * is the server's revision badge, so it becomes `revised`, never the title.
 */
export function sharepicHeading(
  variant: { label?: string; altText?: string; initialProps: Record<string, unknown> },
  kindLabel: 'Sharepic' | 'Karussell'
): { title: string; revised: boolean } {
  const name = variant.altText?.trim();
  const label = variant.label && !GENERIC_SHAREPIC_LABELS.has(variant.label) ? variant.label : null;
  return {
    title: name || label || kindLabel,
    revised: variant.initialProps.revisionOf != null || variant.label === 'Überarbeitet',
  };
}
