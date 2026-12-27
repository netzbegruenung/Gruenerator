/** All sentences of the open scene in order, the ones cut out struck through in their place. */
import { type VideoAiOp, type VideoAiSentence } from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { ArrowDown, ArrowUp, Check, Minus, Pencil, Undo2 } from 'lucide-react';
import { Fragment, useState } from 'react';

import { formatTime } from '../format';

import { isIn, sentenceAt, type SceneView } from './sceneView';
import { accentButton, textButton } from './styles';

const tool = cn(textButton, 'bg-background px-2.5');

/** Dotted like a spelling hint: the transcription was not sure what it heard here. */
function Caption({ sentence }: { sentence: VideoAiSentence }) {
  const doubtful = sentence.doubtful ?? [];
  if (doubtful.length === 0) return sentence.caption;
  return sentence.caption.split(' ').map((word, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      {doubtful.includes(word) ? (
        <span className="underline decoration-dotted decoration-2 underline-offset-4">
          {word}
          <span className="sr-only"> (vielleicht falsch gehört)</span>
        </span>
      ) : (
        word
      )}
    </Fragment>
  ));
}

export function SentenceList({
  scene,
  time,
  selected,
  onSelect,
  onPlayFrom,
  apply,
}: {
  scene: SceneView;
  time: number;
  selected: string | null;
  onSelect: (unitId: string | null) => void;
  onPlayFrom: (seconds: number) => void;
  apply: (ops: VideoAiOp[]) => void;
}) {
  const [draft, setDraft] = useState<{ unitId: string; text: string } | null>(null);
  const playing = sentenceAt(scene, time)?.unitId ?? null;
  const live = scene.sentences.filter(isIn);

  const saveDraft = (sentence: VideoAiSentence) => {
    const to = draft?.text.replace(/\s+/g, ' ').trim() ?? '';
    setDraft(null);
    if (to !== '' && to !== sentence.caption) {
      apply([{ kind: 'correct_caption', unitId: sentence.unitId, from: sentence.caption, to }]);
    }
  };

  const hasDoubt = live.some((s) => (s.doubtful?.length ?? 0) > 0);

  return (
    <>
      {hasDoubt && (
        <p aria-hidden className="px-3.5 pb-1.5 text-sm text-muted-foreground">
          <span className="underline decoration-dotted decoration-2 underline-offset-4">
            Gepunktet
          </span>
          : vielleicht falsch gehört
        </p>
      )}
      <ul aria-label="Sätze" className="flex flex-col gap-0.5">
        {scene.sentences.map((s) => {
          const start = s.outStart;
          if (start === null) {
            return (
              <li key={s.unitId} className="py-2 pr-3.5 pl-[66px]">
                <del className="text-[17px] text-muted-foreground">{s.caption}</del>
                <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                  <span>{s.reason || 'Von dir rausgenommen'}</span>
                  <button
                    type="button"
                    className={accentButton}
                    onClick={() => apply([{ kind: 'restore_unit', unitId: s.unitId }])}
                  >
                    <Undo2 className="size-4" aria-hidden />
                    Zurückholen
                  </button>
                </div>
              </li>
            );
          }
          const isSelected = selected === s.unitId;
          const isEditing = draft?.unitId === s.unitId;
          const at = live.indexOf(s);
          const move = (direction: 'earlier' | 'later') =>
            apply([{ kind: 'move_unit', unitId: s.unitId, direction }]);
          return (
            <li
              key={s.unitId}
              className={cn(
                'flex gap-3.5 rounded-[14px] py-2 pr-3.5 pl-2.5',
                (isSelected || playing === s.unitId) && 'bg-primary-100 dark:bg-primary-700'
              )}
            >
              <button
                type="button"
                aria-label={`Ab ${formatTime(start)} abspielen`}
                className="h-[26px] w-[42px] shrink-0 cursor-pointer text-right text-sm text-foreground tabular-nums"
                onClick={() => onPlayFrom(start)}
              >
                {formatTime(start)}
              </button>
              <div className="min-w-0 flex-1">
                {isEditing ? (
                  <textarea
                    aria-label="Satz bearbeiten"
                    // eslint-disable-next-line jsx-a11y/no-autofocus -- opened by „Ändern“ right here
                    autoFocus
                    rows={4}
                    maxLength={1000}
                    value={draft.text}
                    className="w-full resize-none rounded-[10px] border-[1.5px] border-primary-500 bg-background px-2.5 py-2 text-[17px] leading-normal outline-none"
                    onChange={(e) => setDraft({ unitId: s.unitId, text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setDraft(null);
                      else if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        saveDraft(s);
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    aria-expanded={isSelected}
                    className="block w-full cursor-pointer text-left text-[17px] leading-normal"
                    onClick={() => {
                      setDraft(null);
                      onSelect(isSelected ? null : s.unitId);
                    }}
                  >
                    <Caption sentence={s} />
                  </button>
                )}
                {isSelected && (
                  <div className="mt-2 mb-1 -ml-1.5 flex flex-wrap gap-1">
                    <button
                      type="button"
                      className={tool}
                      onClick={() => {
                        onSelect(null);
                        apply([{ kind: 'remove_segment', unitId: s.unitId }]);
                      }}
                    >
                      <Minus className="size-4" aria-hidden />
                      Raus
                    </button>
                    <button
                      type="button"
                      className={tool}
                      onClick={() =>
                        isEditing ? saveDraft(s) : setDraft({ unitId: s.unitId, text: s.caption })
                      }
                    >
                      {isEditing ? (
                        <Check className="size-4" aria-hidden />
                      ) : (
                        <Pencil className="size-4" aria-hidden />
                      )}
                      {isEditing ? 'Fertig' : 'Ändern'}
                    </button>
                    <button
                      type="button"
                      className={tool}
                      disabled={at === 0}
                      onClick={() => move('earlier')}
                    >
                      <ArrowUp className="size-4" aria-hidden />
                      Früher
                    </button>
                    <button
                      type="button"
                      className={tool}
                      disabled={at === live.length - 1}
                      onClick={() => move('later')}
                    >
                      <ArrowDown className="size-4" aria-hidden />
                      Später
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
