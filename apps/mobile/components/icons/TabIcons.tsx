import Svg, { Circle, Path, Rect } from 'react-native-svg';

interface IconProps {
  color: string;
  size: number;
  /** Line width on the 24 grid; the tab bar draws the active tab a touch bolder. */
  strokeWidth?: number;
}

/**
 * Web's `projekte` nav icon (`LuFolderCog`, `apps/web/src/config/icons.ts`),
 * copied from react-icons so the app's tab and the web sidebar wear the same glyph.
 */
export function FolderCogIcon({ color, size, strokeWidth = 2 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Circle cx="18" cy="18" r="3" />
      <Path d="M10.3 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v3.3" />
      <Path d="m21.7 19.4-.9-.3" />
      <Path d="m15.2 16.9-.9-.3" />
      <Path d="m16.6 21.7.3-.9" />
      <Path d="m19.1 15.2.3-.9" />
      <Path d="m19.6 21.7-.4-1" />
      <Path d="m16.8 15.3-.4-1" />
      <Path d="m14.3 19.6 1-.4" />
      <Path d="m20.7 16.8 1-.4" />
    </Svg>
  );
}

/**
 * Web's `workplace` nav icon (`apps/web/src/components/icons/WorkplaceIcon.tsx`):
 * four panels, the tall one with a picture in it.
 */
export function WorkplaceIcon({ color, size, strokeWidth = 1.5 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Rect x="3" y="3" width="7.5" height="9" rx="1.5" />
      <Rect x="3" y="15" width="7.5" height="6" rx="1.5" />
      <Rect x="13.5" y="3" width="7.5" height="5.5" rx="1.5" />
      <Rect x="13.5" y="11.5" width="7.5" height="9.5" rx="1.5" />
      <Path d="m13.5 19 2.7-2.7a.8.8 0 0 1 1.1 0L21 20" />
      <Circle cx="18.6" cy="14.4" r=".9" fill={color} stroke="none" />
    </Svg>
  );
}

/**
 * The two places' own glyphs, wherever Projekte or the Workplace is drawn (tab
 * bar, Tools tiles): web's nav icons, not the shared tool keys. `null` for any
 * other id, which then wears its `toolIconKey` glyph.
 */
export function placeIcon(id: string, size: number, color: string, active = false) {
  switch (id) {
    case 'projekte':
      return <FolderCogIcon size={size} color={color} strokeWidth={active ? 2.1 : 1.8} />;
    case 'studio':
      return <WorkplaceIcon size={size} color={color} strokeWidth={active ? 1.8 : 1.5} />;
    default:
      return null;
  }
}
