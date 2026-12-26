import { EARLY_ACCESS_FEATURES, type EarlyAccessFeature } from '@gruenerator/contracts';
import { type ComponentType } from 'react';

import { CalendarIcon, CutIcon, MicIcon } from './featureIcons';

export interface NextFeature {
  id: EarlyAccessFeature;
  title: string;
  sentence: string;
  /** Where a granted feature lives. */
  path: string;
  Icon: ComponentType;
}

/** A Record: a feature added to the contract does not compile without its tile. */
const TILES: Record<EarlyAccessFeature, Pick<NextFeature, 'sentence' | 'Icon'>> = {
  'studio-ki-schnitt': { sentence: 'Rohmaterial rein, Reel mit Untertiteln raus.', Icon: CutIcon },
  meetings: { sentence: 'Aufnehmen, auswerten, Aufgaben mitnehmen.', Icon: MicIcon },
  terminumfragen: { sentence: 'Einmal tippen: Ja. Zweimal: zur Not.', Icon: CalendarIcon },
};

export const NEXT_FEATURES: NextFeature[] = (
  ['studio-ki-schnitt', 'meetings', 'terminumfragen'] as const
).map((id) => ({ id, ...EARLY_ACCESS_FEATURES[id], ...TILES[id] }));
