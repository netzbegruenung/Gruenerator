import { cn, Dialog, DialogContent, DialogDescription, DialogTitle } from '@gruenerator/ui';
import { type ReactElement, type ReactNode } from 'react';

export interface SettingsNavGroup<T extends string> {
  /** Überschrift über der Gruppe; ohne Überschrift stehen die Einträge allein. */
  label?: string;
  items: readonly { id: T; label: string }[];
}

interface SettingsDialogProps<T extends string> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: readonly SettingsNavGroup<T>[];
  active: T;
  onSection: (id: T) => void;
  /** Ein einzelnes Element; wird über `asChild` zur Dialogbeschreibung. */
  description: ReactElement;
  children: ReactNode;
}

/**
 * Hülle der Einstellungsdialoge (Projekte, Boards): Bereiche links, der
 * gewählte Bereich rechts mit seinem Namen als Titel. Als Dialog liegt sie
 * über der App-Seitenleiste, auf schmalen Bildschirmen wird die Navigation
 * zur Zeile.
 */
export function SettingsDialog<T extends string>(p: SettingsDialogProps<T>) {
  const title = p.groups.flatMap((g) => g.items).find((s) => s.id === p.active)?.label;

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-hidden p-0 sm:max-w-3xl sm:rounded-[20px]">
        <div className="grid max-h-[85dvh] min-h-[480px] grid-cols-[220px_minmax(0,1fr)] max-sm:grid-cols-1">
          <nav
            aria-label="Bereiche"
            className="flex flex-col gap-0.5 bg-background-alt px-2.5 py-3.5 max-sm:flex-row max-sm:overflow-x-auto max-sm:p-2"
          >
            {p.groups.map((g) =>
              g.items.length === 0 ? null : (
                <div key={g.label ?? g.items[0].id} className="contents">
                  {g.label && (
                    <span className="px-2.5 pt-2.5 pb-1 text-[12.5px] font-bold text-muted-foreground max-sm:hidden">
                      {g.label}
                    </span>
                  )}
                  {g.items.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-current={s.id === p.active ? 'page' : undefined}
                      onClick={() => p.onSection(s.id)}
                      className={cn(
                        'min-h-[38px] shrink-0 cursor-pointer rounded-[10px] border-none px-2.5 py-2 text-left font-[inherit] text-[14.5px]',
                        s.id === p.active
                          ? 'bg-card font-bold text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.06)]'
                          : 'bg-transparent text-foreground hover:bg-card/60'
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )
            )}
          </nav>
          <div className="flex min-h-0 flex-col gap-1 overflow-y-auto px-[22px] py-[18px]">
            <DialogTitle className="m-0 text-xl font-semibold">{title}</DialogTitle>
            <DialogDescription asChild>{p.description}</DialogDescription>
            {p.children}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Eine Einstellungszeile: Titel und Erklärung links, Bedienelement rechts. */
export function SettingsRow({
  title,
  description,
  children,
  htmlFor,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3.5 border-t border-grey-200 py-[11px] max-sm:flex-col max-sm:items-start dark:border-grey-700">
      <div className="min-w-0">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[15px] font-bold">
            {title}
          </label>
        ) : (
          <span className="text-[15px] font-bold">{title}</span>
        )}
        {description && (
          <p className="m-0 mt-0.5 text-[13.5px] text-muted-foreground">{description}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-1">{children}</div>
    </div>
  );
}
