import { Button, EntryList, useAnnouncement, WidgetNote } from '@gruenerator/ui';
import { Fragment, type ReactNode } from 'react';

/** Ein Projekt, Notebook oder Rezept als Zeile einer Liste auf `/projekte`. */
export interface ProjekteEntry {
  key: string;
  title: string;
  /** Mit Namen der Art, wo Verschiedenes untereinander steht. */
  render: (isMixed: boolean) => ReactNode;
}

/**
 * Eine Liste auf `/projekte`, nach dem Suchwort im Kopf gefiltert. `note` steht
 * da, solange es ohne Suche nichts zu zeigen gibt (lädt, gescheitert, leer).
 */
export function ProjekteEntries({
  entries,
  search,
  note,
  isPending,
  isMixed = false,
  onCreate,
}: {
  entries: ProjekteEntry[];
  search: string;
  note: ReactNode;
  isPending: boolean;
  isMixed?: boolean;
  /** Legt ein Projekt mit dem gesuchten Namen an, wenn es noch keins gibt. */
  onCreate?: (name: string) => void;
}) {
  const term = search.toLocaleLowerCase('de');
  const found = entries.filter((e) => e.title.toLocaleLowerCase('de').includes(term));
  useAnnouncement(search && !isPending ? `${found.length} Treffer` : '');

  if (found.length > 0) {
    return (
      <EntryList>
        {found.map((e) => (
          <Fragment key={e.key}>{e.render(isMixed)}</Fragment>
        ))}
      </EntryList>
    );
  }
  if (!search || isPending || entries.length === 0) return <WidgetNote>{note}</WidgetNote>;
  return (
    <div className="flex flex-col items-start gap-sm">
      <WidgetNote>Nichts gefunden. Versuch es mit einem anderen Begriff.</WidgetNote>
      {onCreate && (
        <Button
          variant="brand-outline"
          className="h-auto min-h-11 max-w-full px-5 text-widget font-normal whitespace-normal"
          onClick={() => onCreate(search)}
        >
          {`„${search}“ als Projekt anlegen`}
        </Button>
      )}
    </div>
  );
}
