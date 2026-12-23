import { useComputerUseStore } from '@gruenerator/chat';
import { MonitorPlay, MonitorStop } from 'lucide-react';
import { toast } from 'sonner';

/** Gives this chat a tab in the person's own Chrome, or takes it away again. Desktop app only. */
export function ComputerUseToggle() {
  const active = useComputerUseStore((s) => s.runId != null);
  const starting = useComputerUseStore((s) => s.starting);

  const toggle = () => {
    const { start, stop } = useComputerUseStore.getState();
    if (active) return stop();
    toast.promise(start(), {
      loading: 'Bestätige den Zugriff in Chrome.',
      success: 'Der Chat kann jetzt Chrome bedienen.',
      // Tauri rejects with the plain message of the Rust command.
      error: (reason) => ({ message: String(reason), duration: 15_000 }),
    });
  };

  const label = active ? 'Computer bedienen beenden' : 'Computer bedienen';
  const Icon = active ? MonitorStop : MonitorPlay;
  return (
    <button
      type="button"
      aria-label={label}
      title={active ? label : 'Computer bedienen: Chrome für diesen Chat freigeben'}
      disabled={starting}
      onClick={toggle}
      className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-95 disabled:opacity-40 ${
        active
          ? 'bg-primary-600 text-white hover:bg-primary-600/90'
          : 'text-foreground-muted hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}
