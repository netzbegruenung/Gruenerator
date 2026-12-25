import { type StudioFormatAction } from '@gruenerator/shared/studio';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
  useAnnouncement,
  useIsMobile,
} from '@gruenerator/ui';
import { useId, useRef, useState, type JSX, type ReactNode, type TouchEvent } from 'react';
import { PiCaretDownBold, PiX } from 'react-icons/pi';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import {
  searchFormats,
  type FormatPickerModel,
  type PickerFormat,
  type PickerGroup,
} from '../formatGroups';

import { formatIcon, groupIcon } from './formatIcons';

import { cn } from '@/utils/cn';

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600';
const HEADING =
  'm-0 font-[Raleway,PT_Sans,Arial,sans-serif] text-lg font-semibold text-foreground-heading';

/** The names under a row share one line because every icon keeps the same box. */
const ICON_RATIO = 120 / 92;
const DESKTOP_ICON = 120;
/** In the phone's three columns. */
const PHONE_ICON = 84;

/** A decorative drawing, `width` pixels wide; an empty sheet for a tile this build does not know. */
function Icon({ src, width }: { src: string | null; width: number }): JSX.Element {
  const className =
    'block transition-transform duration-[180ms] motion-safe:group-hover:-translate-y-[3px] motion-reduce:transition-none';
  const height = Math.round(width / ICON_RATIO);
  if (src) return <img src={src} alt="" width={width} height={height} className={className} />;
  return (
    <span
      aria-hidden
      style={{ width: height, height }}
      className={cn(className, 'rounded-lg bg-grey-100 dark:bg-grey-800')}
    />
  );
}

interface StartProps {
  onAction: (action: StudioFormatAction) => void;
  /** The action still running (a PDF on its way up); its tile waits. */
  busy: StudioFormatAction | null;
}

/** One format, its name underneath. It links to its page or hands its action to the Workplace. */
function FormatTile({
  format,
  size,
  onAction,
  busy,
  onStart,
  replace = false,
}: StartProps & {
  format: PickerFormat;
  size: number;
  /** Runs on the choice, before the format opens. */
  onStart?: () => void;
  /** The link takes the place of the current history entry. */
  replace?: boolean;
}): JSX.Element {
  const { action } = format;
  const className = cn(
    'group flex w-full cursor-pointer flex-col items-center gap-2.5 rounded-xl border-0 bg-transparent p-0 text-center text-[15px] leading-tight text-foreground no-underline',
    'max-md:gap-2',
    FOCUS
  );
  const body = (
    <>
      <Icon src={formatIcon(format.id)} width={size} />
      {format.title}
    </>
  );
  if (action === null) {
    return (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Link ist auf 'a' gemappt, jsx-a11y prüft dabei nur href statt to; Enter auf dem Link löst denselben Klick aus
      <Link to={format.href ?? ''} replace={replace} onClick={onStart} className={className}>
        {body}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        onStart?.();
        onAction(action);
      }}
      disabled={busy === action}
      aria-busy={busy === action || undefined}
    >
      {body}
    </button>
  );
}

/** The group's own drawing, or the one of its first format. */
const iconOfGroup = (group: PickerGroup) => groupIcon(group.id) ?? formatIcon(group.formats[0].id);

const GROUP = cn(
  'group flex w-full cursor-pointer flex-col items-center border-0 bg-transparent text-foreground',
  'hover:bg-primary-50 data-[state=open]:bg-primary-50 dark:hover:bg-primary-950 dark:data-[state=open]:bg-primary-950',
  FOCUS
);

const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.dataset.reduceMotion === 'true';

/** Desktop: the group's formats in a panel under it. */
function GroupDropdown({
  group,
  open,
  onOpenChange,
  ...start
}: StartProps & {
  group: PickerGroup;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): JSX.Element {
  const labelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger ref={triggerRef} className={cn(GROUP, 'rounded-2xl px-0 py-2')}>
        <Icon src={iconOfGroup(group)} width={DESKTOP_ICON} />
        <span className="mt-2.5 flex items-center gap-1 text-[15px] leading-tight">
          <span id={labelId}>{group.title}</span>
          <PiCaretDownBold
            aria-hidden
            className="size-3.5 shrink-0 text-grey-500 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
          />
        </span>
      </PopoverTrigger>
      <PopoverContent
        align={group.align}
        sideOffset={8}
        // Always under the group: with no room there the page scrolls instead of the panel flipping up.
        collisionPadding={{ left: 16, right: 16, bottom: -10_000 }}
        aria-labelledby={labelId}
        onOpenAutoFocus={(event) => {
          const trigger = triggerRef.current;
          if (!trigger || !(event.target instanceof HTMLElement)) return;
          trigger.style.scrollMarginBottom = `${event.target.offsetHeight + 24}px`;
          trigger.scrollIntoView({
            block: 'nearest',
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          });
        }}
        onCloseAutoFocus={(event) => {
          // Another group already has the focus: taking it back would close that one again.
          if (document.activeElement !== document.body) event.preventDefault();
        }}
        style={{ gridTemplateColumns: `repeat(${group.columns}, 136px)` }}
        className="grid w-auto gap-x-2 gap-y-5 rounded-2xl border-grey-200 p-5 shadow-[0_8px_24px_rgba(0,0,0,.12)] dark:border-grey-700"
      >
        {group.formats.map((format) => (
          <FormatTile
            key={format.id}
            format={format}
            size={DESKTOP_ICON}
            onStart={() => onOpenChange(false)}
            {...start}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
}

const SWIPE_CLOSE_PX = 80;

/** Pulling the sheet down moves it along; past the threshold it closes. */
function useSwipeDown(onClose: () => void) {
  const startY = useRef<number | null>(null);
  const move = (el: HTMLElement, y: number | null) => {
    el.style.transition = y === null ? '' : 'none';
    el.style.transform = y === null ? '' : `translateY(${y}px)`;
  };
  const distance = (e: TouchEvent) =>
    startY.current === null ? 0 : Math.max(0, (e.changedTouches[0]?.clientY ?? 0) - startY.current);
  return {
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      // A sheet scrolled down scrolls back up first.
      startY.current = e.currentTarget.scrollTop > 0 ? null : (e.touches[0]?.clientY ?? null);
    },
    onTouchMove: (e: TouchEvent<HTMLElement>) => {
      if (startY.current !== null) move(e.currentTarget, distance(e));
    },
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      const pulled = distance(e);
      startY.current = null;
      if (pulled > SWIPE_CLOSE_PX) onClose();
      else move(e.currentTarget, null);
    },
    onTouchCancel: (e: TouchEvent<HTMLElement>) => {
      startY.current = null;
      move(e.currentTarget, null);
    },
  };
}

/** Phone: the group's formats in a sheet from the bottom. */
function GroupSheet({
  group,
  open,
  onOpenChange,
  onStart,
  ...start
}: StartProps & {
  group: PickerGroup;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStart: (format: PickerFormat) => void;
}): JSX.Element {
  const swipe = useSwipeDown(() => onOpenChange(false));
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger className={cn(GROUP, 'gap-2 rounded-xl px-0 py-1.5 text-[15px] leading-tight')}>
        <Icon src={iconOfGroup(group)} width={PHONE_ICON} />
        {group.title}
      </SheetTrigger>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        className="max-h-[85dvh] gap-0 overflow-y-auto overscroll-contain rounded-t-3xl px-3 pt-3 pb-[max(2.25rem,env(safe-area-inset-bottom))]"
        {...swipe}
      >
        <span aria-hidden className="mx-auto mb-2 h-1 w-9 shrink-0 rounded-full bg-grey-400" />
        <div className="mb-3 flex items-center justify-between pl-2">
          <SheetTitle className={HEADING}>{group.title}</SheetTitle>
          <SheetClose
            aria-label="Schließen"
            className={cn(
              'flex size-11 cursor-pointer items-center justify-center rounded-xl border-0 bg-transparent text-foreground hover:bg-grey-100 dark:hover:bg-grey-800',
              FOCUS
            )}
          >
            <PiX aria-hidden className="size-5" />
          </SheetClose>
        </div>
        <div className="grid grid-cols-3 gap-y-5">
          {group.formats.map((format) => (
            <FormatTile
              key={format.id}
              format={format}
              size={104}
              replace
              onStart={() => onStart(format)}
              {...start}
            />
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

const sheetOf = (state: unknown): string | null =>
  typeof state === 'object' &&
  state !== null &&
  'formatGroup' in state &&
  typeof state.formatGroup === 'string'
    ? state.formatGroup
    : null;

/** The open sheet is a history entry of its own, so the phone's back gesture closes it. */
function useSheetInHistory() {
  const navigate = useNavigate();
  const location = useLocation();
  const here = { pathname: location.pathname, search: location.search };
  return {
    openId: sheetOf(location.state),
    onOpenChange: (id: string, open: boolean) =>
      void (open ? navigate(here, { state: { formatGroup: id } }) : navigate(-1)),
    /** A link replaces the entry itself; an action stays on the page, so the entry becomes the page again. */
    onStart: (format: PickerFormat) => {
      if (format.action !== null) void navigate(here, { replace: true, state: null });
    },
  };
}

function PhoneFormats({ model, ...start }: StartProps & { model: FormatPickerModel }): JSX.Element {
  const sheet = useSheetInHistory();
  return (
    <>
      <h2 className={cn(HEADING, 'mb-3')}>Für dich</h2>
      <div className="grid grid-cols-3">
        {model.forYou.map((format) => (
          <FormatTile key={format.id} format={format} size={104} {...start} />
        ))}
      </div>
      <hr className="my-5 border-0 border-t border-grey-200 dark:border-grey-700" />
      <h2 className={cn(HEADING, 'mb-3')}>Alle Formate</h2>
      <div className="grid grid-cols-3 gap-y-3">
        {model.groups.map((group) =>
          group.formats.length === 1 ? (
            <div key={group.id} className="py-1.5">
              <FormatTile format={group.formats[0]} size={PHONE_ICON} {...start} />
            </div>
          ) : (
            <GroupSheet
              key={group.id}
              group={group}
              open={sheet.openId === group.id}
              onOpenChange={(open) => sheet.onOpenChange(group.id, open)}
              onStart={sheet.onStart}
              {...start}
            />
          )
        )}
        {model.importTile && (
          <div className="py-1.5">
            <FormatTile format={model.importTile} size={PHONE_ICON} {...start} />
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The tiles share the full width: in columns while the two sections stand on top
 * of each other, side by side once all of them fit at full size. That takes 1135px
 * for nine tiles and 120px more for the tenth, which admins have.
 */
const COLUMNS = 'grid grid-cols-4 gap-y-4 @min-[880px]:grid-cols-7';
const LAYOUTS = {
  upToNine: {
    sections: '@min-[1140px]:flex-row @min-[1140px]:gap-0',
    row: '@min-[1140px]:flex @min-[1140px]:gap-0',
    first: '@min-[1140px]:pr-4',
    second: '@min-[1140px]:border-l @min-[1140px]:pl-4',
    height: '@min-[1140px]:md:min-h-[173px]',
  },
  more: {
    sections: '@min-[1260px]:flex-row @min-[1260px]:gap-0',
    row: '@min-[1260px]:flex @min-[1260px]:gap-0',
    first: '@min-[1260px]:pr-4',
    second: '@min-[1260px]:border-l @min-[1260px]:pl-4',
    height: '@min-[1260px]:md:min-h-[173px]',
  },
};
const layoutOf = (model: FormatPickerModel) =>
  model.forYou.length + model.groups.length > 9 ? LAYOUTS.more : LAYOUTS.upToNine;

function DesktopFormats({
  model,
  ...start
}: StartProps & { model: FormatPickerModel }): JSX.Element {
  const [openId, setOpenId] = useState<string | null>(null);
  const layout = layoutOf(model);
  return (
    <div className={cn('flex flex-col gap-7', layout.sections)}>
      <section style={{ flexGrow: model.forYou.length }} className={layout.first}>
        <h2 className={cn(HEADING, 'mb-2')}>Für dich</h2>
        <div className={cn(COLUMNS, layout.row, 'pt-2')}>
          {model.forYou.map((format) => (
            <div key={format.id} className="grow">
              <FormatTile format={format} size={DESKTOP_ICON} {...start} />
            </div>
          ))}
        </div>
      </section>
      <section
        style={{ flexGrow: model.groups.length }}
        className={cn('border-[#e6e6e6] dark:border-grey-700', layout.second)}
      >
        <h2 className={cn(HEADING, 'mb-2')}>Alle Formate</h2>
        <div className={cn(COLUMNS, layout.row)}>
          {model.groups.map((group) => (
            <div key={group.id} className="grow">
              {group.formats.length === 1 ? (
                <div className="py-2">
                  <FormatTile format={group.formats[0]} size={DESKTOP_ICON} {...start} />
                </div>
              ) : (
                <GroupDropdown
                  group={group}
                  open={openId === group.id}
                  onOpenChange={(open) =>
                    setOpenId((current) =>
                      open ? group.id : current === group.id ? null : current
                    )
                  }
                  {...start}
                />
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function SearchResults({
  results,
  phone,
  ...start
}: StartProps & { results: PickerFormat[]; phone: boolean }): ReactNode {
  if (results.length === 0) {
    return (
      <p className="m-0 pt-6 text-center text-grey-600 dark:text-grey-400">
        Kein Format gefunden. Drück Enter, um deine Inhalte zu durchsuchen.
      </p>
    );
  }
  return (
    <ul
      aria-label="Passende Formate"
      className="m-0 grid list-none grid-cols-3 gap-y-5 p-0 pt-2 md:flex md:flex-wrap md:justify-center md:gap-x-4 md:gap-y-6 md:pt-8"
    >
      {results.map((format) => (
        <li key={format.id} className="md:w-[136px]">
          <FormatTile format={format} size={phone ? 104 : DESKTOP_ICON} {...start} />
        </li>
      ))}
    </ul>
  );
}

/**
 * „Neu erstellen": what the Workplace starts something in. A few formats stand
 * open under „Für dich", the rest in groups; typing in the page's search field
 * puts the matching formats in their place.
 */
export function FormatPicker({
  model,
  query,
  onAction,
  busy = null,
}: Omit<StartProps, 'busy'> & {
  model: FormatPickerModel;
  /** What the page's search field holds. */
  query: string;
  busy?: StudioFormatAction | null;
}): JSX.Element {
  const phone = useIsMobile();
  const searching = query.trim() !== '';
  const results = searchFormats(model.groups, query);
  const start = { onAction, busy };
  const found = results.length === 1 ? '1 Format gefunden' : `${results.length} Formate gefunden`;
  useAnnouncement(searching ? found : '');

  return (
    <nav aria-label="Neu erstellen" className="@container">
      {searching ? (
        // As high as the groups it replaces, so the library below stays put while typing.
        <div
          className={cn('md:min-h-[518px] @min-[880px]:md:min-h-[366px]', layoutOf(model).height)}
        >
          <SearchResults results={results} phone={phone} {...start} />
        </div>
      ) : phone ? (
        <PhoneFormats model={model} {...start} />
      ) : (
        <DesktopFormats model={model} {...start} />
      )}
    </nav>
  );
}
