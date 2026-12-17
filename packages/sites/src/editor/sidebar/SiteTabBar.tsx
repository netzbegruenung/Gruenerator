import { SIDEBAR_PANEL_ID, useIsCanvasMobile, type SidebarTab } from '@ggraphic/editor-chrome';
import { cn } from '@gruenerator/ui';
import { memo, useState, type CSSProperties, type Ref } from 'react';
import { type IconType } from 'react-icons';
import { FiMenu } from 'react-icons/fi';

/** One more phone-only entry after the tabs (not a tab: it opens a menu above the bar). */
export interface SiteTabBarExtra {
  icon: IconType;
  label: string;
  ariaLabel: string;
  expanded: boolean;
  onClick: () => void;
}

interface SiteTabBarProps<Id extends string> {
  tabs: SidebarTab<Id>[];
  activeTab: Id | null;
  onTabClick: (tabId: Id) => void;
  /** Accessible name of the bar's `<nav>`. */
  ariaLabel: string;
  /** Phone only: an entry after the tabs. */
  extra?: SiteTabBarExtra | null;
  /** Phone only: a sheet is open, the bar sits in the flow below it instead of floating. */
  docked?: boolean;
  /** The `<nav>`, for anchoring a menu to it. */
  navRef?: Ref<HTMLElement>;
  /**
   * Phone only: the preview is scrolled down. As on iOS 26 the bar shrinks to a small pill with
   * the open tab's icon; a tap on it, or scrolling back up, opens it again.
   */
  minimized?: boolean;
}

/** Width of one tab in the floating bar: room for „Einstellungen“ (63px) and the icon pill. */
const TAB_WIDTH = 68;

const PHONE_TAB =
  'flex min-h-11 min-w-0 flex-1 basis-0 cursor-pointer select-none flex-col items-center justify-center gap-0.5 rounded-[22px] border-none bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600';

function PhoneEntry({
  icon: Icon,
  label,
  ariaLabel,
  active,
  expanded,
  controls,
  tour,
  onClick,
}: {
  icon: IconType;
  label: string;
  ariaLabel: string;
  active: boolean;
  expanded: boolean;
  controls: boolean;
  tour: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cn(
        PHONE_TAB,
        active ? 'text-[var(--editor-active-fg)]' : 'text-[var(--editor-text-secondary)]'
      )}
      onClick={onClick}
      aria-label={ariaLabel}
      aria-expanded={expanded}
      aria-controls={controls ? SIDEBAR_PANEL_ID : undefined}
      data-tour={tour}
    >
      <span
        className={cn(
          'flex h-8 w-[52px] items-center justify-center rounded-2xl transition-colors duration-150 motion-reduce:transition-none',
          active && 'bg-[var(--editor-active-bg)]'
        )}
      >
        <Icon size={20} />
      </span>
      <span className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-[11px] font-bold tracking-[-0.01em]">
        {label}
      </span>
    </button>
  );
}

function SiteTabBarImpl<Id extends string>({
  tabs,
  activeTab,
  onTabClick,
  ariaLabel,
  extra = null,
  docked = false,
  navRef,
  minimized = false,
}: SiteTabBarProps<Id>) {
  const isMobile = useIsCanvasMobile();
  // A tap on the small pill opens the bar until the preview has scrolled back up.
  const [tapped, setTapped] = useState(false);
  const [wasMinimized, setWasMinimized] = useState(minimized);
  if (wasMinimized !== minimized) {
    setWasMinimized(minimized);
    if (!minimized) setTapped(false);
  }
  const small = isMobile && minimized && !docked && !tapped;

  if (isMobile) {
    const active = tabs.find((tab) => tab.id === activeTab) ?? null;
    const SmallIcon = active?.icon ?? FiMenu;
    const count = tabs.length + (extra ? 1 : 0);
    // As wide as its tabs (68px each, 2px apart, 6px padding), centred; never wider than the
    // screen less 12px each side. Small: a 56px pill at the left edge. Width and position are
    // numbers, so the change between them animates.
    const full = count * TAB_WIDTH + (count - 1) * 2 + 12;
    const size: CSSProperties = small
      ? { width: 56 }
      : { width: `min(${full}px, calc(100% - 24px))` };
    const place: CSSProperties = docked
      ? {}
      : { left: small ? '12px' : `max(12px, calc(50% - ${full / 2}px))` };
    return (
      <nav
        ref={navRef}
        aria-label={ariaLabel}
        data-suppress-feedback-launcher=""
        style={{ ...size, ...place }}
        className={cn(
          'z-[110] flex items-stretch gap-0.5 rounded-[28px] bg-white shadow-xl ring-1 ring-black/5 dark:bg-grey-900 dark:ring-white/10',
          'transition-[left,width,height] duration-[280ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
          small ? 'h-14 p-1' : 'h-16 px-1.5 py-1',
          // A sheet open: the bar sits in the flow under it, at the same place on the screen.
          docked
            ? 'relative order-2 mx-auto mb-[calc(12px+env(safe-area-inset-bottom))] flex-none'
            : 'absolute bottom-[calc(12px+env(safe-area-inset-bottom))]'
        )}
      >
        {small ? (
          <button
            type="button"
            onClick={() => setTapped(true)}
            aria-label={
              active ? `Bereiche einblenden, offen: ${active.label}` : 'Bereiche einblenden'
            }
            aria-expanded={false}
            className={cn(
              PHONE_TAB,
              active ? 'text-[var(--editor-active-fg)]' : 'text-[var(--editor-text-secondary)]'
            )}
          >
            <SmallIcon size={22} aria-hidden="true" />
          </button>
        ) : (
          <>
            {tabs.map((tab) => (
              <PhoneEntry
                key={tab.id}
                icon={tab.icon}
                label={tab.label}
                ariaLabel={tab.ariaLabel}
                active={activeTab === tab.id}
                expanded={activeTab === tab.id}
                controls
                tour={`canvas-tab-${tab.id}`}
                onClick={() => onTabClick(tab.id)}
              />
            ))}
            {extra && (
              <PhoneEntry
                icon={extra.icon}
                label={extra.label}
                ariaLabel={extra.ariaLabel}
                active={extra.expanded}
                expanded={extra.expanded}
                controls={false}
                tour="canvas-tab-layers"
                onClick={extra.onClick}
              />
            )}
          </>
        )}
      </nav>
    );
  }

  return (
    <nav
      ref={navRef}
      aria-label={ariaLabel}
      data-tour="canvas-tabs"
      className="sidebar-tab-bar flex h-full w-[76px] shrink-0 flex-col items-center justify-start gap-1 border-r border-[var(--editor-border)] bg-[var(--editor-surface)] pt-2"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            className={cn(
              'sidebar-tab-bar__tab flex w-[62px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[10px] border-none bg-transparent py-[9px] text-[var(--editor-text-secondary)] transition-[background-color,color] duration-200 hover:enabled:bg-[var(--editor-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none [&>svg]:size-[21px] [&>svg]:shrink-0',
              active &&
                'sidebar-tab-bar__tab--active bg-[var(--editor-active-bg)] font-bold text-[var(--editor-active-fg)]'
            )}
            onClick={() => onTabClick(tab.id)}
            aria-label={tab.ariaLabel}
            aria-expanded={active}
            aria-controls={SIDEBAR_PANEL_ID}
            title={tab.label}
            data-tour={`canvas-tab-${tab.id}`}
          >
            <Icon size={21} />
            <span className="sidebar-tab-bar__label max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-[10.5px] font-semibold">
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/**
 * The editor's section tabs: a vertical rail on desktop, a floating pill over the preview on a
 * phone. A copy of ggraphic's `SidebarTabBar` (which is a full-width strip at the bottom of a
 * phone), adapted for the floating bar and the phone-only layers entry; the box that decides
 * "phone" and the panel id are ggraphic's own.
 */
export const SiteTabBar = memo(SiteTabBarImpl) as typeof SiteTabBarImpl;
