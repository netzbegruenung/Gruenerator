import {
  EARLY_ACCESS_FEATURES,
  type EarlyAccessFeature,
  earlyAccessFeatureSchema,
} from '@gruenerator/contracts';
import { type ComponentType } from 'react';

import {
  CalendarIcon,
  CutIcon,
  LecternIcon,
  MailIcon,
  MicIcon,
  PollIcon,
  SiteIcon,
} from './featureIcons';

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
  sites: { sentence: 'Deine eigene Seite, in Minuten gebaut.', Icon: SiteIcon },
  meetings: { sentence: 'Aufnehmen, auswerten, Aufgaben mitnehmen.', Icon: MicIcon },
  kalender: { sentence: 'Alle Termine und Fristen auf einen Blick.', Icon: CalendarIcon },
  parteitage: { sentence: 'Reden nachlesen, anhören und daraus zitieren.', Icon: LecternIcon },
  terminumfragen: { sentence: 'Herausfinden, wann alle können.', Icon: PollIcon },
  'mail-eingang': {
    sentence: 'Leite Mails an deine Grünerator-Adresse weiter und lies sie hier.',
    Icon: MailIcon,
  },
};

export const NEXT_FEATURES: NextFeature[] = earlyAccessFeatureSchema.options.map((id) => ({
  id,
  ...EARLY_ACCESS_FEATURES[id],
  ...TILES[id],
}));
