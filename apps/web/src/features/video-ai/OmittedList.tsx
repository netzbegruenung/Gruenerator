/** "Rausgeschnitten": what the KI left out, where it is from, and the way back in. */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { Button } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Scissors, Undo2 } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';

import { formatTime } from './format';
import { useProjectStore } from './useProjectStore';
import { applyOps } from './videoAiApi';

const COLLAPSED = 5;

export function OmittedList({ project }: { project: VideoAiProjectDto }) {
  const id = useId();
  const { scope, store, baseVersion } = useProjectStore(project);
  const [all, setAll] = useState(false);
  const restore = useMutation({
    scope,
    mutationFn: (unitId: string) =>
      applyOps(project.id, {
        baseVersion: baseVersion(),
        ops: [{ kind: 'restore_unit', unitId }],
      }),
    onSuccess: store,
    onError: (error) => toast.error(error.message),
  });
  const { omitted } = project;
  if (omitted.length === 0) return null;
  return (
    <section aria-labelledby={`${id}-cut`} className="space-y-xs">
      <h2
        id={`${id}-cut`}
        className="flex items-center gap-xs text-lg font-semibold text-foreground-heading"
      >
        <Scissors className="h-4 w-4" aria-hidden /> Rausgeschnitten
      </h2>
      <ul id={`${id}-list`} className="space-y-xs">
        {(all ? omitted : omitted.slice(0, COLLAPSED)).map((o) => {
          const source = [
            o.clipTitle,
            typeof o.start === 'number' ? `ab ${formatTime(o.start)}` : null,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <li
              key={o.unitId}
              className="flex flex-col items-start gap-xs text-sm sm:flex-row sm:gap-sm"
            >
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                „{o.text}“ <span className="text-muted-foreground">– {o.reason}</span>
                {source && <p className="text-xs text-muted-foreground">{source}</p>}
              </div>
              {!project.handedOff && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => restore.mutate(o.unitId)}
                  disabled={restore.isPending}
                >
                  <Undo2 aria-hidden /> Zurückholen
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {omitted.length > COLLAPSED && (
        <Button
          variant="outline"
          size="sm"
          aria-expanded={all}
          aria-controls={`${id}-list`}
          onClick={() => setAll((v) => !v)}
        >
          {all ? 'Weniger anzeigen' : `Alle anzeigen (${omitted.length})`}
        </Button>
      )}
    </section>
  );
}
