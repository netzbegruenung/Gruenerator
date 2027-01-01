import { type ExportMeetingBody, type Meeting } from '@gruenerator/contracts';
import {
  announce,
  Button,
  Dialog,
  DialogFrame,
  useAnnouncement,
  WidgetNote,
  WidgetRow,
} from '@gruenerator/ui';
import { PiKanban, PiPlus } from 'react-icons/pi';

import { messageOf, useExportBoards, useExportTasks } from '../useMeetings';

import { plainButton, primaryButton, quietButton } from './buttons';
import { ErrorText } from './ErrorText';
import { UnreviewedHint } from './UnreviewedHint';

export function ExportDialog({
  meeting,
  count,
  onClose,
}: {
  meeting: Meeting;
  count: number;
  onClose: () => void;
}) {
  const boards = useExportBoards(meeting.id);
  const exporting = useExportTasks(meeting.id);
  const { data: result, variables: last, isPending, error } = exporting;
  const run = (body: ExportMeetingBody) =>
    exporting.mutate(body, {
      onSuccess: ({ isExported, boardTitle }) => {
        if (!isExported) return;
        announce(`Exportiert nach „${boardTitle}“`);
        onClose();
      },
    });
  const choose = (target: ExportMeetingBody['target']) =>
    run({ exportId: crypto.randomUUID(), target, confirmed: false });
  const question =
    result && !result.isExported
      ? `Diese Aufgaben wurden schon nach „${result.boardTitle}“ exportiert. Trotzdem noch einmal exportieren?`
      : '';
  useAnnouncement(isPending ? 'Aufgaben werden exportiert …' : question);

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame
        title={count === 1 ? '1 Aufgabe exportieren' : `${count} Aufgaben exportieren`}
        description="Aus jeder Aufgabe wird eine Karte."
        className="sm:max-w-[440px]"
      >
        <UnreviewedHint meeting={meeting} />
        {isPending ? (
          <WidgetNote>Aufgaben werden exportiert …</WidgetNote>
        ) : last && question ? (
          <>
            <p className="m-0">{question}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={plainButton} onClick={() => exporting.reset()}>
                Abbrechen
              </button>
              <button
                type="button"
                className={primaryButton}
                onClick={() => run({ ...last, confirmed: true })}
              >
                Exportieren
              </button>
            </div>
          </>
        ) : last && error ? (
          <>
            <ErrorText>{messageOf(error)}</ErrorText>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={plainButton} onClick={() => exporting.reset()}>
                Anderes Board
              </button>
              {/* The same export again: what already arrived is not written twice. */}
              <button type="button" className={primaryButton} onClick={() => run(last)}>
                Nochmal versuchen
              </button>
            </div>
          </>
        ) : boards.isPending ? (
          <WidgetNote>Boards werden geladen …</WidgetNote>
        ) : !boards.data ? (
          <div className="flex flex-col items-start gap-sm">
            <WidgetNote>{messageOf(boards.error)}</WidgetNote>
            <Button
              variant="brand-outline"
              className={quietButton}
              onClick={() => void boards.refetch()}
            >
              Nochmal versuchen
            </Button>
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            <li>
              <WidgetRow onClick={() => choose({ kind: 'new' })}>
                <PiPlus aria-hidden className="size-5 shrink-0" />
                Neues Board
              </WidgetRow>
            </li>
            {boards.data.map(({ id, title }) => (
              <li key={id}>
                <WidgetRow onClick={() => choose({ kind: 'board', boardId: id })}>
                  <PiKanban aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate">{title}</span>
                </WidgetRow>
              </li>
            ))}
          </ul>
        )}
      </DialogFrame>
    </Dialog>
  );
}
