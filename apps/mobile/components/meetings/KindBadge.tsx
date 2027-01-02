import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import Svg, { Path } from 'react-native-svg';

import { Badge } from '../common/CardSection';
import { useProjectSurface } from '../projekte/projectSurface';

/** The glyphs of web's calendar (`apps/web/src/features/meetings/kalender/sources.tsx`). */
const PATHS = {
  // react-icons/pi → PiCalendarBlank
  event:
    'M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z',
  // react-icons/pi → PiWaveform
  recording:
    'M56,96v64a8,8,0,0,1-16,0V96a8,8,0,0,1,16,0ZM88,24a8,8,0,0,0-8,8V224a8,8,0,0,0,16,0V32A8,8,0,0,0,88,24Zm40,32a8,8,0,0,0-8,8V192a8,8,0,0,0,16,0V64A8,8,0,0,0,128,56Zm40,32a8,8,0,0,0-8,8v64a8,8,0,0,0,16,0V96A8,8,0,0,0,168,88Zm40-16a8,8,0,0,0-8,8v96a8,8,0,0,0,16,0V80A8,8,0,0,0,208,72Z',
  // react-icons/pi → PiCalendarDots
  poll: 'M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Zm-68-76a12,12,0,1,1-12-12A12,12,0,0,1,140,132Zm44,0a12,12,0,1,1-12-12A12,12,0,0,1,184,132ZM96,172a12,12,0,1,1-12-12A12,12,0,0,1,96,172Zm44,0a12,12,0,1,1-12-12A12,12,0,0,1,140,172Zm44,0a12,12,0,1,1-12-12A12,12,0,0,1,184,172Z',
  // react-icons/pi → PiCheckSquare
  card: 'M173.66,98.34a8,8,0,0,1,0,11.32l-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35A8,8,0,0,1,173.66,98.34ZM224,48V208a16,16,0,0,1-16,16H48a16,16,0,0,1-16-16V48A16,16,0,0,1,48,32H208A16,16,0,0,1,224,48ZM208,208V48H48V208H208Z',
};
export type EntryKind = keyof typeof PATHS;

export const KIND_LABELS: Record<EntryKind, string> = {
  event: 'Termin',
  recording: 'Aufnahme',
  poll: SCHEDULE_POLL_COPY.name,
  card: 'Aufgabe',
};

/** The symbol of an entry. */
export function KindBadge({ kind }: { kind: EntryKind }) {
  const surface = useProjectSurface();
  return (
    <Badge>
      <Svg width={22} height={22} viewBox="0 0 256 256" fill={surface.muted}>
        <Path d={PATHS[kind]} />
      </Svg>
    </Badge>
  );
}
