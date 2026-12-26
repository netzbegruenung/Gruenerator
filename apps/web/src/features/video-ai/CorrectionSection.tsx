/**
 * "Was soll anders werden?": a wish in the person's words, with places marked
 * in the preview. The KI's reply stays on the page beside the field, because
 * it can say that part of the wish did not work.
 */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { Button, Textarea, useAnnouncement } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Clock, Loader2, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { formatTime } from './format';
import { useProjectStore } from './useProjectStore';
import { revise } from './videoAiApi';

const MAX_TIMES = 5;
const MAX_FEEDBACK_CHARS = 1000;

export function CorrectionSection({
  project,
  time,
}: {
  project: VideoAiProjectDto;
  /** Where the preview stands, in seconds. */
  time: number;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const { scope, store, baseVersion } = useProjectStore(project);
  const [times, setTimes] = useState<number[]>([]);
  const [feedback, setFeedback] = useState('');
  const round = useMutation({
    scope,
    mutationFn: (wish: { feedback: string; times: number[] }) =>
      revise(project.id, { baseVersion: baseVersion(), ...wish }),
    onSuccess: ({ project: next }) => {
      store(next);
      setFeedback('');
      setTimes([]);
    },
  });
  const running = round.isPending;
  useAnnouncement(running ? 'Die KI arbeitet an deiner Korrektur …' : (round.data?.reply ?? ''));
  useAnnouncement(round.error?.message ?? '', 'assertive');

  const send = () => {
    if (running) return;
    if (feedback.trim().length < 2) field.current?.focus();
    else round.mutate({ feedback: feedback.trim(), times });
  };

  return (
    <section aria-labelledby={`${id}-fix`} className="space-y-xs">
      <h2 id={`${id}-fix`} className="text-lg font-semibold text-foreground-heading">
        Was soll anders werden?
      </h2>
      <Textarea
        ref={field}
        aria-labelledby={`${id}-fix`}
        value={feedback}
        maxLength={MAX_FEEDBACK_CHARS}
        readOnly={running}
        onChange={(e) => setFeedback(e.target.value)}
        placeholder="Zum Beispiel: Den Satz an der Stelle raus, und das Logo ans Ende."
      />
      <div className="flex flex-wrap items-center gap-xs">
        <Button
          variant="outline"
          size="sm"
          disabled={running}
          onClick={() => {
            const at = Math.round(time * 10) / 10;
            setTimes((t) => (t.length < MAX_TIMES && !t.includes(at) ? [...t, at] : t));
          }}
        >
          <Clock aria-hidden /> Stelle {formatTime(time)} merken
        </Button>
        {times.map((t) => (
          <button
            key={t}
            type="button"
            disabled={running}
            onClick={() => setTimes((list) => list.filter((x) => x !== t))}
            className="inline-flex min-h-6 items-center gap-1 rounded-full bg-grey-100 px-xs py-0.5 text-xs dark:bg-grey-800"
            aria-label={`Stelle ${formatTime(t)} entfernen`}
          >
            @{formatTime(t)} <X className="h-3 w-3" aria-hidden />
          </button>
        ))}
      </div>
      {/* Not `disabled`: the focus stays here while the round runs. */}
      <Button
        variant="outline"
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        aria-disabled={feedback.trim().length < 2 || running}
        onClick={send}
      >
        {running && <Loader2 className="animate-spin" aria-hidden />}
        Korrigieren (0,1 Baum)
      </Button>
      {running && (
        <p className="text-sm text-muted-foreground">
          Die KI arbeitet an deiner Korrektur. Bis dahin siehst du in der Vorschau noch die alte
          Fassung.
        </p>
      )}
      {round.isError && <p className="text-sm text-destructive">{round.error.message}</p>}
      {round.isSuccess && (
        <div className="space-y-1 rounded-lg bg-background-alt p-sm text-sm">
          <p className="text-muted-foreground">Dein Wunsch: „{round.variables.feedback}“</p>
          <p>{round.data.reply}</p>
        </div>
      )}
    </section>
  );
}
