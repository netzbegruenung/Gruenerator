import { type ReactNode } from 'react';

import SidebarToggle from '../../../../components/layout/SidebarToggle/SidebarToggle';

/**
 * Was statt der Projektseite steht (lädt, nicht gefunden, kein Zugriff). Ohne
 * Projektkopf braucht das Handy trotzdem den Weg ins Menü.
 */
export function ProjectNotice({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-xl md:pt-xl">
      <div className="-mx-2.5 flex h-14 items-center md:hidden">
        <SidebarToggle variant="ghost" />
      </div>
      {children}
    </div>
  );
}
