/**
 * Draws the tab bar icons of `AppTabBar` (web's nav glyphs) as template PNGs
 * for the iOS tab bar. UIKit's tab bar takes images, not React components, so
 * `NativeTabBar` cannot render the SVG components; without these files it
 * would wear SF Symbols and look different from web and Android.
 *
 * Run after changing a bar icon: `pnpm --filter @gruenerator/mobile tab-icons`
 * (macOS: renders with `sips`). Writes `assets/tab-icons/<id>[-selected]@{1,2,3}x.png`.
 *
 * The geometry is the components' own: `MENU_PATHS`, the home icon's shared
 * geometry, and — copied, keep in step — `FolderCogIcon`/`WorkplaceIcon` from
 * `components/icons/TabIcons.tsx`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as geo from '../../../packages/chat/src/components/icons/grueneratorHomeIconGeometry';
import { toolIconKey } from '../../../packages/shared/src/icons/toolIcons';
import { MENU_PATHS } from '../components/icons/menuPaths';

/** UIKit's tab bar glyph size, in points. */
const POINTS = 25;
/** `AppTabBar` draws the home icon 4 larger than the others (its cog sits small in the frame). */
const HOME_POINTS = Math.round((POINTS * 28) / 24);
const OUT = join(__dirname, '..', 'assets', 'tab-icons');

const stroked = (strokeWidth: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const FOLDER_COG = `<circle cx="18" cy="18" r="3"/><path d="M10.3 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v3.3"/><path d="m21.7 19.4-.9-.3"/><path d="m15.2 16.9-.9-.3"/><path d="m16.6 21.7.3-.9"/><path d="m19.1 15.2.3-.9"/><path d="m19.6 21.7-.4-1"/><path d="m16.8 15.3-.4-1"/><path d="m14.3 19.6 1-.4"/><path d="m20.7 16.8 1-.4"/>`;

const WORKPLACE = `<rect x="3" y="3" width="7.5" height="9" rx="1.5"/><rect x="3" y="15" width="7.5" height="6" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="5.5" rx="1.5"/><rect x="13.5" y="11.5" width="7.5" height="9.5" rx="1.5"/><path d="m13.5 19 2.7-2.7a.8.8 0 0 1 1.1 0L21 20"/><circle cx="18.6" cy="14.4" r=".9" fill="#000" stroke="none"/>`;

/** The home icon at rest (`GrueneratorLoadingIcon loading={false}`): cog and bar. */
const HOME = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${geo.GHI_VIEWBOX}"><defs><clipPath id="c"><path d="${geo.GHI_CLIP_CIRCLE_D}"/></clipPath><clipPath id="g"><path d="${geo.GHI_CLIP_GEAR_D}"/></clipPath></defs><g clip-path="url(#c)"><g clip-path="url(#g)"><path d="${geo.GEAR_CENTER_DOT_D}"/></g></g><g clip-path="url(#g)"><path d="${geo.GEAR_BODY_D}" fill-rule="evenodd"/></g><g transform="translate(${geo.GHI_BAR_TRANSLATE.x}, ${geo.GHI_BAR_TRANSLATE.y})"><path d="${geo.BAR_D}"/></g></svg>`;

const glyph = (key: keyof typeof MENU_PATHS) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MENU_PATHS[key].viewBox}"><path d="${MENU_PATHS[key].d}"/></svg>`;

/** Bar tab id → SVG; `-selected` where the bar draws the active tab bolder. */
const ICONS: Record<string, string> = {
  start: HOME,
  projekte: stroked(1.8, FOLDER_COG),
  'projekte-selected': stroked(2.1, FOLDER_COG),
  studio: stroked(1.5, WORKPLACE),
  'studio-selected': stroked(1.8, WORKPLACE),
  tools: glyph('wrench'),
  marktplatz: glyph(toolIconKey('marktplatz')),
  uebersetzer: glyph(toolIconKey('uebersetzer')),
  parteitage: glyph(toolIconKey('parteitage')),
  sites: glyph(toolIconKey('sites')),
};

mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'tab-icons-'));
for (const [name, svg] of Object.entries(ICONS)) {
  for (const scale of [1, 2, 3]) {
    const px = (name === 'start' ? HOME_POINTS : POINTS) * scale;
    const src = join(tmp, `${name}@${scale}x.svg`);
    writeFileSync(src, svg.replace('<svg ', `<svg width="${px}" height="${px}" `));
    const suffix = scale === 1 ? '' : `@${scale}x`;
    execFileSync('sips', ['-s', 'format', 'png', src, '--out', join(OUT, `${name}${suffix}.png`)], {
      stdio: 'ignore',
    });
  }
}
process.stdout.write(`tab icons → ${OUT}\n`);
