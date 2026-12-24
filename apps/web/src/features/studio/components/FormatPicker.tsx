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

import { useAuthStore } from '../../../stores/authStore';
import {
  searchFormats,
  type FormatPickerModel,
  type PickerFormat,
  type PickerGroup,
} from '../formatGroups';

import { FormatThumb } from './formatThumbs';

import { cn } from '@/utils/cn';

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600';
const HEADING =
  'm-0 font-[Raleway,PT_Sans,Arial,sans-serif] text-[17px] font-semibold text-foreground-heading';

/** The example design in the format's real proportions, its longer side `size` pixels. */
function Picture({ format, size }: { format: PickerFormat; size: number }): JSX.Element {
  const locale = useAuthStore((state) => state.locale) === 'de-AT' ? 'de-AT' : 'de-DE';
  const [width, height] = format.ratio;
  const scale = size / Math.max(width, height);
  return (
    <span
      aria-hidden
      style={{ width: width * scale, height: height * scale }}
      className="block overflow-hidden rounded-md bg-white shadow-sm ring-1 ring-black/5"
    >
      {format.drawing ? (
        <FormatThumb format={format.drawing.id} locale={locale} />
      ) : (
        <span className="block size-full bg-grey-100 dark:bg-grey-800" />
      )}
    </span>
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
  bold = false,
  onAction,
  busy,
  onStart,
  replace = false,
}: StartProps & {
  format: PickerFormat;
  size: number;
  bold?: boolean;
  /** Runs on the choice, before the format opens. */
  onStart?: () => void;
  /** The link takes the place of the current history entry. */
  replace?: boolean;
}): JSX.Element {
  const { action } = format;
  const className = cn(
    'group flex w-full cursor-pointer flex-col items-center gap-2.5 rounded-xl border-0 bg-transparent p-0 text-center text-base leading-tight text-foreground no-underline',
    'max-md:gap-2 max-md:text-[15px]',
    bold && 'font-bold',
    FOCUS
  );
  const body = (
    <>
      <span
        style={{ height: size + 3 }}
        className="flex items-center transition-transform group-hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none"
      >
        <Picture format={format} size={size} />
      </span>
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

/** Two or three of the group's pictures, spread like cards in a hand; the last lies on top. */
function Fan({ formats, compact }: { formats: PickerFormat[]; compact: boolean }): JSX.Element {
  const [spread, angle] = formats.length === 3 ? [34, 9] : formats.length === 2 ? [19, 7] : [0, 0];
  const size = compact ? 48 : 62;
  const side = [-1, 1, 0];
  return (
    <span
      aria-hidden
      className={cn(
        'relative block w-full',
        compact ? 'h-[58px]' : 'h-[88px] min-w-[112px] scale-[.84] @min-[1290px]:scale-100'
      )}
    >
      {formats.map((format, index) => (
        <span
          key={format.id}
          style={{
            transform: `translate(-50%, -50%) translateX(${side[index] * spread * (size / 62)}px) rotate(${side[index] * angle}deg)`,
          }}
          className="absolute top-1/2 left-1/2"
        >
          <Picture format={format} size={size} />
        </span>
      ))}
    </span>
  );
}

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
      <PopoverTrigger ref={triggerRef} className={cn(GROUP, 'rounded-2xl px-1 py-3')}>
        <Fan formats={group.fan} compact={false} />
        <span className="mt-3 flex items-center gap-1 text-base font-bold @min-[1130px]:whitespace-nowrap">
          <span id={labelId}>{group.title}</span>
          <PiCaretDownBold
            aria-hidden
            className="size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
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
        style={{ gridTemplateColumns: `repeat(${group.columns}, 144px)` }}
        className="grid w-auto gap-x-2 gap-y-5 rounded-2xl border-grey-200 p-5 shadow-xl dark:border-grey-700"
      >
        {group.formats.map((format) => (
          <FormatTile
            key={format.id}
            format={format}
            size={97}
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
      <SheetTrigger
        className={cn(GROUP, 'gap-1.5 rounded-xl px-0 py-1.5 text-[15px] leading-tight font-bold')}
      >
        <Fan formats={group.fan} compact />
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
          <SheetTitle className={cn(HEADING, 'text-xl')}>{group.title}</SheetTitle>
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
              size={87}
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
          <FormatTile key={format.id} format={format} size={76} {...start} />
        ))}
      </div>
      <hr className="my-5 border-0 border-t border-grey-200 dark:border-grey-700" />
      <h2 className={cn(HEADING, 'mb-3')}>Alle Formate</h2>
      <div className="grid grid-cols-3 gap-y-3">
        {model.groups.map((group) =>
          group.formats.length === 1 ? (
            <div key={group.id} className="py-1.5">
              <FormatTile format={group.formats[0]} size={52} bold {...start} />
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
            <FormatTile format={model.importTile} size={52} bold {...start} />
          </div>
        )}
      </div>
    </>
  );
}

/** The tiles share the full width: in columns while the two sections stand on top of each other. */
const ROW =
  'grid grid-cols-4 gap-y-4 @min-[880px]:grid-cols-7 @min-[1130px]:flex @min-[1130px]:gap-0';

function DesktopFormats({
  model,
  ...start
}: StartProps & { model: FormatPickerModel }): JSX.Element {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-7 @min-[1130px]:flex-row @min-[1130px]:gap-0">
      <section style={{ flexGrow: model.forYou.length }} className="@min-[1130px]:pr-4">
        <h2 className={cn(HEADING, 'mb-2')}>Für dich</h2>
        <div className={cn(ROW, 'pt-3')}>
          {model.forYou.map((format) => (
            <div key={format.id} className="grow">
              <FormatTile format={format} size={97} {...start} />
            </div>
          ))}
        </div>
      </section>
      <section
        style={{ flexGrow: model.groups.length }}
        className="border-grey-200 dark:border-grey-700 @min-[1130px]:border-l @min-[1130px]:pl-4"
      >
        <h2 className={cn(HEADING, 'mb-2')}>Alle Formate</h2>
        <div className={ROW}>
          {model.groups.map((group) => (
            <div key={group.id} className="grow">
              {group.formats.length === 1 ? (
                <div className="py-3">
                  <FormatTile format={group.formats[0]} size={89} bold {...start} />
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
          <FormatTile format={format} size={phone ? 80 : 97} {...start} />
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
        <div className="md:min-h-[399px] @min-[1130px]:md:min-h-[176px]">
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
