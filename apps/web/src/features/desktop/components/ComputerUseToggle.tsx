/**
 * „Computer bedienen“-Toggle in der Composer-Toolbar (nur Desktop-App).
 *
 * Phase 2: startet über die Tauri-Bridge einen Computer-Use-Lauf
 * (`computer_use_start`) mit den Default-Zielen (Chrome-Profil) und zeigt den
 * Zustand an. „Stoppen“ beendet den Lauf lokal in der App — die Tauri-Seite
 * sperrt damit sofort weitere Schritte und verwirft die Referenzen.
 */
'use client';

import { useComputerUseStore } from '@gruenerator/chat';
import { MonitorPlay, MonitorStop } from 'lucide-react';

import { isDesktopApp } from '../../../utils/platform';

export function ComputerUseToggle() {
  const active = useComputerUseStore((s) => s.active);
  const starting = useComputerUseStore((s) => s.starting);
  const error = useComputerUseStore((s) => s.error);
  const start = useComputerUseStore((s) => s.start);
  const stop = useComputerUseStore((s) => s.stop);

  // Ohne Desktop-Bridge (reines Web) wird der Toggle gar nicht erst gerendert.
  if (!isDesktopApp()) return null;

  const title = error
    ? `Computer bedienen nicht verfügbar: ${error}`
    : active
      ? 'Computer bedienen läuft — stoppen'
      : 'Computer bedienen: Chrome-Ziel für diesen Chat freigeben';

  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={active ? 'Computer bedienen stoppen' : 'Computer bedienen'}
      title={title}
      disabled={starting}
      onClick={() => void (active ? stop() : start())}
      className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-95 disabled:opacity-40 ${
        active
          ? 'bg-primary-600 text-white hover:bg-primary-600/90'
          : 'text-foreground-muted hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800'
      }`}
    >
      {active ? <MonitorStop className="h-4 w-4" /> : <MonitorPlay className="h-4 w-4" />}
    </button>
  );
}
