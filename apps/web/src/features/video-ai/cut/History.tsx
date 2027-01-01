/** Undo, redo and the list of versions: one history for the person's and the KI's changes. */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { Popover, PopoverContent, PopoverTrigger } from '@gruenerator/ui';
import { History, Redo2, Undo2 } from 'lucide-react';
import { useState } from 'react';

import { iconButton } from './styles';
import { type Cut } from './useCut';

export function HistoryButtons({ project, cut }: { project: VideoAiProjectDto; cut: Cut }) {
  const [open, setOpen] = useState(false);
  const step = (to: number | null) => () => {
    if (to !== null) cut.show(to);
  };
  return (
    <>
      <button
        type="button"
        aria-label="Rückgängig"
        aria-disabled={cut.undoTo === null}
        className={iconButton}
        onClick={step(cut.undoTo)}
      >
        <Undo2 className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Wiederholen"
        aria-disabled={cut.redoTo === null}
        className={iconButton}
        onClick={step(cut.redoTo)}
      >
        <Redo2 className="size-5" aria-hidden />
      </button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" aria-label="Versionen" className={iconButton}>
            <History className="size-5" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label="Versionen"
          className="max-h-[340px] w-[300px] overflow-auto rounded-[18px] p-2"
        >
          <ol>
            {[...project.versions].reverse().map((v) => (
              <li key={v.version}>
                <button
                  type="button"
                  aria-current={v.version === project.version ? 'true' : undefined}
                  className="min-h-10 w-full cursor-pointer rounded-[10px] px-3 py-1.5 text-left hover:bg-hover-alt aria-current:bg-primary-100 aria-current:font-bold dark:aria-current:bg-primary-700"
                  onClick={() => {
                    setOpen(false);
                    if (v.version !== project.version) cut.show(v.version);
                  }}
                >
                  {v.summary}
                </button>
              </li>
            ))}
          </ol>
        </PopoverContent>
      </Popover>
    </>
  );
}
