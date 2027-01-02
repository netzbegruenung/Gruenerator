import { toolIconKey, type ToolIconKey } from '@gruenerator/shared/icons';

import { type AppRoute } from '../../types/routes';

export interface ToolDef {
  id: string;
  title: string;
  description: string;
  /** Shared glyph key — which icon a tool wears is decided in
   *  `@gruenerator/shared/icons`, so web and mobile cannot drift. */
  icon: ToolIconKey;
  route: AppRoute;
}

/**
 * The Studio tool that is not a format: the Workplace lists it after its
 * format strip (Sticker & Hintergründe). Reel (Auto-Untertitel), the Video-Editor
 * and Profilbild are format tiles there.
 */
export const WORKPLACE_TOOLS: ToolDef[] = [
  {
    id: 'sticker',
    title: 'Sticker & Hintergründe',
    description: 'Sticker erstellen & teilen',
    icon: toolIconKey('sticker'),
    route: '/(focused)/sticker',
  },
];
