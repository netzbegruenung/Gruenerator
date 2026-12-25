import { memo } from 'react';

import useSidebarStore from '../../../stores/sidebarStore';
import { useSidebarHoverOpen } from '../Sidebar/useSidebarHover';

import { FiSidebar } from '@/config/shellIcons.generated';
import { cn } from '@/utils/cn';

interface SidebarToggleProps {
  /** 'ghost' keeps the button fully transparent on mobile too (no frosted backdrop). */
  variant?: 'default' | 'ghost';
}

const SidebarToggle = memo(({ variant = 'default' }: SidebarToggleProps) => {
  const isOpen = useSidebarStore((state) => state.isOpen);
  const toggle = useSidebarStore((state) => state.toggle);
  const hoverOpen = useSidebarHoverOpen();

  return (
    <button
      className={cn(
        'flex items-center justify-center w-10 h-10 pointer-coarse:w-11 pointer-coarse:h-11 p-0 border-none cursor-pointer rounded-sm transition-colors duration-150 hover:bg-hover-alt bg-transparent',
        variant === 'default' &&
          'max-sm:bg-background/80 max-sm:backdrop-blur-sm max-sm:shadow-sm max-sm:rounded-lg'
      )}
      onClick={toggle}
      {...hoverOpen}
      aria-label={isOpen ? 'Menü schließen' : 'Menü öffnen'}
      aria-expanded={isOpen}
    >
      <FiSidebar className="text-lg text-foreground-heading" aria-hidden="true" />
    </button>
  );
});

SidebarToggle.displayName = 'SidebarToggle';

export default SidebarToggle;
