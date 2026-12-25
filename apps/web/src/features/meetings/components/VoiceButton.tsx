import { type Meeting, type MeetingReviewChange, type MeetingVoice } from '@gruenerator/contracts';
import { cn, Popover, PopoverContent, PopoverTrigger } from '@gruenerator/ui';
import { useId, useRef, useState, type RefObject } from 'react';

import { speakerName } from '../people';

import { plainButton, primaryButton } from './buttons';
import { ClipButton } from './ClipButton';

const QUOTE_CHARS = 200;
const QUOTE_SECONDS = 15;

/** What this voice said that is long enough to recognize it, and short enough to read. */
function quoteOf({ transcript }: Meeting, voice: string) {
  const own = transcript.filter((segment) => segment.voice === voice);
  const short = own.filter(({ text }) => text.length <= QUOTE_CHARS);
  const best = (short.length > 0 ? short : own).reduce<(typeof own)[number] | null>(
    (longest, segment) =>
      !longest || segment.text.length > longest.text.length ? segment : longest,
    null
  );
  if (!best) return null;
  const { text, start, end } = best;
  return {
    text: text.length > QUOTE_CHARS ? `${text.slice(0, QUOTE_CHARS).trimEnd()} …` : text,
    from: start,
    to: Math.min(Math.max(end, start + 1), start + QUOTE_SECONDS),
  };
}

/** Another name is another person: it stops being mine. */
const typed = (text: string, { name, isMe }: MeetingVoice) => {
  const next = text.trim() || null;
  return { name: next, isMe: isMe && next === name };
};

function NameForm({
  meeting,
  voice,
  inputRef,
  name,
  onName,
  onSave,
}: {
  meeting: Meeting;
  voice: MeetingVoice;
  inputRef: RefObject<HTMLInputElement | null>;
  name: string;
  onName: (name: string) => void;
  onSave: (change: { name: string | null; isMe: boolean }) => void;
}) {
  const inputId = useId();
  const quote = quoteOf(meeting, voice.id);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(typed(name, voice));
      }}
    >
      {quote && (
        <div className="flex items-start gap-3">
          {meeting.hasAudio && (
            <ClipButton
              meetingId={meeting.id}
              from={quote.from}
              to={quote.to}
              label="Zitat anhören"
              className="size-11 shrink-0 justify-center rounded-full bg-primary-600 p-0 text-white dark:text-white"
            />
          )}
          <blockquote className="m-0 min-w-0 border-none p-0 text-base leading-normal break-words">
            „{quote.text}“
          </blockquote>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId}>Name</label>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          autoComplete="off"
          maxLength={80}
          value={name}
          onChange={(event) => onName(event.target.value)}
          className="h-12 w-full rounded-control border border-solid border-grey-400 bg-background px-3 font-[inherit] text-base text-foreground dark:border-grey-600"
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        {voice.isMe ? (
          <span />
        ) : (
          <button
            type="button"
            className={cn(plainButton, '-ml-3 min-h-11 px-3')}
            onClick={() => onSave({ name: null, isMe: true })}
          >
            Das bin ich
          </button>
        )}
        <button type="submit" className={cn(primaryButton, 'min-h-11')}>
          Fertig
        </button>
      </div>
    </form>
  );
}

/** One voice of the meeting; opens a small window to name it. */
export function VoiceButton({
  meeting,
  voice,
  isOpen,
  onOpenChange,
  onChange,
}: {
  meeting: Meeting;
  voice: MeetingVoice;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onChange: (change: MeetingReviewChange) => void;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const label = speakerName(meeting.voices, voice.id);
  const isNamed = voice.name !== null || voice.isMe;

  const save = (next: { name: string | null; isMe: boolean }) => {
    if (next.name !== voice.name || next.isMe !== voice.isMe) {
      onChange({ kind: 'voice', voice: voice.id, ...next });
    }
    onOpenChange(false);
  };

  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        if (open) setName(voice.name ?? '');
        onOpenChange(open);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={isNamed ? `${label}, Namen ändern` : `${label} benennen`}
          className={cn(
            'inline-flex min-h-11 cursor-pointer items-center rounded-full border-none px-3 font-[inherit] text-base',
            isNamed
              ? 'bg-transparent text-foreground hover:bg-primary-50 dark:hover:bg-primary-950'
              : 'bg-[#d8f0e6] font-bold text-[#1f3f33] hover:bg-[#bfe5d3]'
          )}
        >
          {isNamed ? label : `${label} benennen`}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={16}
        aria-labelledby={titleId}
        className="w-[380px] max-w-[calc(100vw-2rem)] rounded-widget p-5"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
        // A name typed in counts, however the window is left; only Escape takes it back.
        onInteractOutside={() => {
          if (name.trim()) save(typed(name, voice));
        }}
      >
        <h2 id={titleId} className="m-0 mb-4 text-xl font-semibold">
          Wer ist das?
        </h2>
        <NameForm
          meeting={meeting}
          voice={voice}
          inputRef={inputRef}
          name={name}
          onName={setName}
          onSave={save}
        />
      </PopoverContent>
    </Popover>
  );
}
