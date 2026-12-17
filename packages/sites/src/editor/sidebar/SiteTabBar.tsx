import { SIDEBAR_PANEL_ID, useIsCanvasMobile, type SidebarTab } from '@ggraphic/editor-chrome';
import { cn } from '@gruenerator/ui';
import { memo, type Ref } from 'react';
import { type IconType } from 'react-icons';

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
}

const PHONE_TAB =
  'flex min-h-11 min-w-0 flex-1 cursor-pointer select-none flex-col items-center justify-center gap-0.5 rounded-[22px] border-none bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600';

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
}: SiteTabBarProps<Id>) {
  const isMobile = useIsCanvasMobile();

  if (isMobile) {
    return (
      <nav
        ref={navRef}
        aria-label={ariaLabel}
        data-suppress-feedback-launcher=""
        className={cn(
          'z-[110] flex h-16 items-stretch gap-0.5 rounded-[28px] bg-white px-1.5 py-1 shadow-xl ring-1 ring-black/5 dark:bg-grey-900 dark:ring-white/10',
          // A sheet open: the bar sits in the flow under it, at the same place on the screen.
          docked
            ? 'relative order-2 mx-3 mb-[calc(12px+env(safe-area-inset-bottom))] flex-none'
            : 'absolute inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))]'
        )}
      >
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
