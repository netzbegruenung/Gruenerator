# CLAUDE-styling.md

Styling, theming, and UI component conventions.

## Tailwind CSS v4

Use for all new code. Import `cn()` from `@/utils/cn` for conditional classes.

**Tokens**: Colors (`bg-primary-500`, `text-foreground`, `bg-background`), Spacing (`p-xs`–`p-2xl`), Shadows (`shadow-sm`–`shadow-xl`), Radius (`rounded-sm`/`md`/`lg`).

### v4 Gotchas

- **`max-w-*` uses spacing scale**, not legacy named sizes. `max-w-md` = 16px (not 28rem). Always use `max-w-[28rem]`. Affected: `max-w-sm` through `max-w-2xl`.
- **`fixed` does not set `inset: 0`.** Use `fixed inset-0 m-auto h-fit w-full max-w-[32rem]` for centered dialogs.
- **`mx-auto` in flex column collapses width.** Add `w-full` alongside `mx-auto` inside `flex flex-col` parents.

### Breite und Zeigergerät sind zwei Fragen

**Umstapeln hängt an der gemessenen Breite, Trefferflächen und Hover-Ersatz am Zeigergerät.** Ein iPad ist beides, ein schmales Desktop-Fenster keines von beidem — deshalb beantwortet ein Breakpoint die Touch-Frage nie.

- **Zeigergerät**: `pointer-coarse:` — Tailwind v4 bringt die Variante mit, es braucht **kein** `@custom-variant` (anders als `kbd:`, das CSS wirklich nicht ausdrücken kann). Dafür und **nur** dafür: Trefferflächen und alles, was heute hinter `group-hover:` versteckt ist. Ein `opacity-0 group-hover:opacity-100` ohne `pointer-coarse:opacity-100` ist auf jedem Telefon dauerhaft unsichtbar.
- **Trefferflächen**: `touch-target` legt per unsichtbarem `::after` die 44px aus WCAG 2.2 „Target Size" über ein Element, ohne dessen Optik zu ändern. Zwei Voraussetzungen: kein Vorfahre mit `overflow: hidden`, und `::after` ist nicht schon belegt (`tabs.tsx` hängt dort seinen Aktiv-Indikator hinein). Wo das Element allein steht und Wachstum nichts verdrängt, ist `coarse:size-11` ehrlicher als eine Phantomfläche — und zwei Phantomflächen mit weniger als 44px Abstand überlappen sich, dann gewinnt die obere.
- **Breite**: der Breakpoint bleibt der Breakpoint — aber miss die eigene Box, nicht das Fenster, wo dieselbe Oberfläche auch in einem Panel stecken kann (`useIsNarrowerThan` aus `@gruenerator/ui`; `useIsMobile` misst das Fenster und ist für Vollbild-Layouts gedacht).

### Legacy Code & Migration

- Design tokens: `apps/web/src/assets/styles/common/variables.css`
- Opportunistic migration: convert CSS to Tailwind when touching files. New features use Tailwind exclusively.

## Theme & Dark Mode

- Dark mode: `[data-theme="dark"]` on `<html>`. Toggled by `useDarkMode.ts`. Always test both modes.
- **Use semantic tokens**: `text-foreground` (not `text-grey-800 dark:text-grey-100`), `text-foreground-heading`, `bg-background`, `bg-background-alt`, `bg-background-pure`.
- **Color architecture**: Values in `variables.css` as `-val` CSS vars with light/dark pairs. `@theme` in `index.css` is a pure mapping layer. Never hardcode hex in `@theme`.
- **`@layer` order**: `base < legacy < components < utilities`. Package CSS with `:root` defaults → `layer(legacy)`, not `layer(components)`.
- **`dark:` variant**: Configured via `@custom-variant dark` in `index.css`. For gradients, always add `dark:from-*` explicitly.
- **Text colours must pass 4.5:1 in both modes.** Only `grey-400`/`grey-500` switch with the theme; every other grey step and the dark greens are fixed. Muted text → `text-muted-foreground`. `text-primary-600/700/800` → add `dark:text-primary-400`; `text-secondary-600/700` → `dark:text-secondary-400`. Solid primary surfaces with white text → `bg-primary-600` (dark `bg-primary` is #52907A, 3.73:1 with white). `node scripts/check-text-contrast.mjs` (CI) blocks new violations; details in `docs/CLAUDE-a11y.md`.

## CSS Variable Names — Do NOT Invent

| Wrong (undefined)       | Correct (defined)                                      |
|-------------------------|--------------------------------------------------------|
| `--text-primary`        | `--font-color` or `text-foreground`                    |
| `--text-tertiary`       | `--font-color-muted` or `text-muted-foreground`        |
| `--border-default/color`| `--border-subtle` / `--card-border` or Tailwind border tokens |
| `--border-radius*`      | Use `rounded-lg` directly                              |
| `--background-hover`    | `--hover-color-alt` or `bg-hover-alt`                  |
| `--background-active/subtle` | Use `bg-grey-100 dark:bg-grey-800`                |
| `--bg-color`            | `--background-color` or `bg-background`                |
| `--primary-color`       | `--primary-600` or `text-primary-600 dark:text-primary-400` |

Prefer Tailwind utilities over `var(--)`. Only use variables confirmed in `variables.css`.

## Design System Building Blocks (`@gruenerator/ui`)

**Do NOT hand-roll page chrome, buttons, inputs, cards, or section headers.** Reach for the shared components first — match the patterns `apps/web/src/features/groups/components/` (widget cards) and `apps/web/src/features/agents/*` use. Hand-rolled `<button className="rounded bg-primary-600 …">`, raw `<input className="border …">`, or bespoke `<h2>+count` headers are a smell; reviewers push back.

| Need | Use | Notes |
|------|-----|-------|
| Page wrapper | `PageContainer` (`@/components/common/PageContainer`) | `maxWidth="sm\|md\|lg"`, optional `title`/`subtitle` render the centered page header. Gives consistent padding + gradient. |
| Section header | `SectionHeader` from `@gruenerator/ui` | `title` + optional `actions`/`onCreate`/`searchQuery`. Never hand-roll `<h2>+button`. |
| Buttons | `Button` from `@gruenerator/ui` | Variants: `brand` (primary pill), `brand-outline`, `brand-ghost`, `brand-danger`, plus `default`/`outline`/`ghost`/`destructive`/`link`. Sizes `sm`/`default`/`lg`/`icon`. |
| Text / number fields | `Input` from `@gruenerator/ui` | Forwards all `<input>` props. `bg-input-bg`, h-11. |
| Multi-line | `Textarea` from `@gruenerator/ui` | |
| Cards | `Card` / `CardGrid` / `CardActionsMenu` | Card list items: clickable card + hover-lift + `DropdownMenu` kebab (see `features/agents/AgentCard.tsx`). |
| Dialogs | `Dialog` + `DialogContent`/`DialogHeader`/`DialogTitle`/`DialogDescription`/`DialogFooter` | Confirm/edit modals. |
| Widget cards | `WidgetCard`, `DialogFrame`, `SettingRow` … | The calm card look of the project pages, see _Widget cards_ below. |
| Dropdown menus | `DropdownMenu*` | Card actions; `DropdownMenuItem variant="destructive"` for delete. |
| AI prompt box | `AIPromptInput` | One-shot "describe it" entry points; pass `useDictation={useVoxtralDictation}` + `examples`. |
| Multi-step form | `MultiStepForm` + `MultiStepForm.Step` | Wizards. |
| Avatars / icons | `Avatar`; agent icons via the Phosphor picker pattern (`features/agents/icons/`) | |

Native `<select>` is acceptable when the shadcn `Select` is overkill — style it to match `Input`: `h-11 w-full rounded-sm border-0 bg-input-bg px-sm text-sm text-input-text outline-none focus-visible:ring-[3px] focus-visible:ring-ring` (the `selectCls` convention in the agents feature). For a richer/searchable select, use `Select` from `@gruenerator/ui`.

Reference implementation for a full feature using these: the agent editor at `apps/web/src/features/agents/` (`AgentSettingsPage`, `AgentCard`).

### Widget cards (the look of the project pages)

White cards with a soft shadow instead of a border, PT Sans titles without bold, one text action per card, no counters. Raleway carries only the one big page heading. Used by the project page; other pages keep their own card styles, so nothing is converted just because it could be.

| Need | Use |
|------|-----|
| A card with icon, title, action, content | `WidgetCard` (`onTitle` opens the full view, `badge` for "3 neu"). `WidgetPlacementContext` decides the form: `main`/`side` column, `list` row on phones (opens a bottom sheet), `sheet`. |
| A clickable row inside a card | `WidgetRow` (`size="lg"` for two lines or a leading picture; `asChild` around a router `Link`). For rows that hold a stretched link plus buttons: `widgetRowVariants`. |
| Loading, empty, failed | `WidgetNote` |
| Text action in the card head | class `widgetAction` on a button or `Link` |
| Several areas in one card, each opening a dialog | `WidgetSummaryRow` inside a `widgetFrame` container |
| Phone list that is built by hand | `widgetListFrame` + `WidgetListRow` |
| Dialog that belongs to such a card | `DialogFrame` inside `Dialog` (bottom sheet on phones) |
| A setting in such a dialog | `SettingRow`, collapsed ones in `AdvancedSettings` |

Tokens (`@theme` in `index.css`): `rounded-widget` (24px, cards and dialogs), `rounded-control` (14px, buttons in the card head, tiles), `rounded-md` (12px, rows), `text-widget-title` (17px), `text-widget` (15px), `font-body` (PT Sans; headings are Raleway by default). A new custom `text-*`/`rounded-*`/`font-*` token also has to be registered in `packages/ui/src/lib/cn.ts` and `apps/web/src/utils/cn.ts`, otherwise tailwind-merge takes `text-widget` for a colour and silently drops it next to `text-foreground`.

The draggable grid itself (`WidgetBoard`) stays in `features/groups`: it is tied to the project's card ids and storage.

### List pages (`/projekte`, `/meetings`)

One entry per row on the page itself, a thin line between them, no cards.

| Need | Use |
|------|-----|
| Page width and side room | class `entryListPage` on `PageContainer` |
| Title, pill tabs, search, button „Neu“ | `ListHeader` from `@/components/common/ListHeader` (`actions` fill the menu, `tools` are icon buttons with class `listHeaderTool`). The version in `@gruenerator/ui` takes `onNavigate` and any `action`. |
| The list | `EntryList` |
| A row with a menu or a button | `EntryRow` from `@/components/common/EntryRow` |
| A row with its own link or behaviour | `EntryContent` inside a `Link` with class `entryRowLink` (static: `entryRow`) |
| The tile in front | `ProjectThumb`, `NotebookThumb`, `RecipeThumb`, `RecordingThumb`, `PollThumb`, `PeopleThumb`, `ImageThumb`. A new kind of entry gets its own flat motif in `entry-thumbs.tsx`, no icon. |

### Shadows and dark mode

`shadow-sm` to `shadow-xl` get their geometry from `@theme` and their colour from `--shadow-*-color` in `variables.css` (light and dark). Never put a whole shadow into the dark block: the `theme` layer beats `legacy`, so the override is ignored.

## shadcn/ui Components

Prefer shadcn/ui for new UI. For chat, prefer Assistant UI (`@assistant-ui/react`) first. Always add via CLI:

```bash
cd apps/web && npx shadcn@latest add <component-name>
cd packages/chat && npx shadcn@latest add <component-name>
```

**Post-CLI adaptations:** (1) Fix import order (external before `react`). (2) Replace tokens: `bg-popover` → `bg-background-pure`, `border` → `border border-grey-200 dark:border-grey-700`, `shadow-md` → `shadow-lg`. (3) Remove `"use client"`. (4) Reference `dropdown-menu.tsx`/`dialog.tsx` as style guide.

**`apps/web` config**: `aliases.utils` → `@/utils/cn`, `style` → `new-york`, components in `src/components/ui/`.

**`packages/chat` caveat**: Replace `@/` path aliases with relative imports — Vite resolves `@/` from the consuming app.

## Docs App

`apps/docs` and `packages/docs` use `@blocknote/shadcn` for editor UI. Dark mode via `data-theme`.

- **Avatars**: Use `getAvatarDisplayProps()` and `getRobotAvatarPath()` from `@gruenerator/shared/avatar`.
