import { useState, useCallback, useMemo, useEffect, useRef } from 'react';

import type React from 'react';

import { cn } from '@/utils/cn';

interface SubtitleSegment {
  id: number;
  startTime: number;
  endTime: number;
  text: string;
}

interface TimelineProps {
  duration: number;
  currentTime: number;
  segments: SubtitleSegment[];
  selectedSegmentId: number | null;
  onSeek: (time: number) => void;
  onSegmentClick: (segmentId: number) => void;
  onTextChange: (segmentId: number, text: string) => void;
}

const Timeline: React.FC<TimelineProps> = ({
  duration,
  currentTime,
  segments,
  selectedSegmentId,
  onSeek,
  onSegmentClick,
  onTextChange,
}) => {
  const segmentRefs = useRef<Record<number, HTMLDivElement>>({});
  const [editingSegmentId, setEditingSegmentId] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const wasScrubbingRef = useRef(false);

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const activeSegmentId = useMemo((): number | null => {
    const active = segments.find(
      (seg: SubtitleSegment) => currentTime >= seg.startTime && currentTime <= seg.endTime
    );
    return active ? active.id : null;
  }, [segments, currentTime]);

  // Genau ein Segment ist tabbar; die Pfeiltasten reichen den Tabstopp weiter.
  const rovingSegmentId = selectedSegmentId ?? activeSegmentId ?? segments[0]?.id ?? null;

  useEffect(() => {
    const isMobile = window.innerWidth <= 768;
    if (!isMobile && activeSegmentId !== null && segmentRefs.current[activeSegmentId]) {
      segmentRefs.current[activeSegmentId].scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [activeSegmentId]);

  // Scrubben nur mit der Maus: auf dem Handy ist ein Wisch über die Liste ein
  // Scrollen, und als Scrub sprang dabei das Video bei jedem touchmove.
  const handleScrubStart = useCallback(
    (e: React.MouseEvent) => {
      if (editingSegmentId !== null) return;
      wasScrubbingRef.current = false;
      setIsDragging(true);
    },
    [editingSegmentId]
  );

  const handleScrubMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging) return;

      const { clientX, clientY } = e;

      const element = document.elementFromPoint(clientX, clientY);
      const segmentEl = element?.closest('[data-segment-id]');

      if (segmentEl) {
        const segmentId = parseInt((segmentEl as HTMLElement).dataset.segmentId || '0', 10);
        const segment = segments.find((s: SubtitleSegment) => s.id === segmentId);

        if (segment) {
          const rect = segmentEl.getBoundingClientRect();
          const relativeX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
          const segmentDuration = segment.endTime - segment.startTime;
          const seekTime = segment.startTime + relativeX * segmentDuration;

          wasScrubbingRef.current = true;
          onSeek(seekTime);
        }
      }
    },
    [isDragging, segments, onSeek]
  );

  const handleScrubEnd = useCallback(() => {
    setIsDragging(false);
  }, []);

  useEffect(() => {
    if (!isDragging) return;

    const onMove = (e: MouseEvent) => handleScrubMove(e);
    const onEnd = () => handleScrubEnd();

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onEnd);

    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onEnd);
    };
  }, [isDragging, handleScrubMove, handleScrubEnd]);

  const handleSegmentClick = useCallback(
    (e: React.MouseEvent, segment: SubtitleSegment) => {
      e.stopPropagation();
      if (wasScrubbingRef.current) {
        wasScrubbingRef.current = false;
        return;
      }
      onSegmentClick(segment.id);
      onSeek(segment.startTime);
      setEditingSegmentId(segment.id);
    },
    [onSegmentClick, onSeek]
  );

  // Roving Tabindex: Pfeiltasten wechseln das Segment, Tab bleibt Tab. Früher
  // fing diese Funktion Tab ab — damit kam man per Tastatur nicht mehr aus der
  // Liste heraus (WCAG 2.1.2, Level A).
  const handleSegmentKeyDown = useCallback(
    (e: React.KeyboardEvent, currentSegmentId: number) => {
      const STEP: Record<string, number> = {
        ArrowRight: 1,
        ArrowDown: 1,
        ArrowLeft: -1,
        ArrowUp: -1,
      };
      const step = STEP[e.key];
      if (step !== undefined || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        const currentIndex = segments.findIndex((s: SubtitleSegment) => s.id === currentSegmentId);
        const targetIndex =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? segments.length - 1
              : (currentIndex + step + segments.length) % segments.length;
        const targetSegment = segments[targetIndex];
        onSegmentClick(targetSegment.id);
        onSeek(targetSegment.startTime);
        segmentRefs.current[targetSegment.id]?.focus();
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        setEditingSegmentId(currentSegmentId);
      }
    },
    [segments, onSegmentClick, onSeek]
  );

  // Nur das eigene Segment beenden: springt Enter weiter, kann der Blur des
  // alten Felds nach dem Wechsel kommen und würde das neue sonst gleich schließen.
  const handleInputBlur = useCallback((segmentId: number) => {
    setEditingSegmentId((current) => (current === segmentId ? null : current));
  }, []);

  // Enter springt ins nächste Segment und lässt die Tastatur offen — auf dem
  // Handy ist die nächste Zeile sonst nur über Zuklappen und erneutes Tippen
  // erreichbar. Am letzten Segment endet die Bearbeitung.
  const handleInputKeyDown = useCallback(
    (e: React.KeyboardEvent, segmentId: number) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const index = segments.findIndex((s: SubtitleSegment) => s.id === segmentId);
        const next = segments[index + 1];
        if (!next) {
          setEditingSegmentId(null);
          return;
        }
        onSegmentClick(next.id);
        onSeek(next.startTime);
        setEditingSegmentId(next.id);
      }
      if (e.key === 'Escape') {
        setEditingSegmentId(null);
      }
      // Tab wird hier bewusst NICHT abgefangen: onBlur beendet die Bearbeitung,
      // und der Fokus verlässt die Liste wie überall sonst.
    },
    [segments, onSegmentClick, onSeek]
  );

  if (duration <= 0) {
    return (
      <div className="flex w-full flex-col gap-xs rounded-lg border border-grey-200 bg-background p-sm dark:border-grey-700">
        <div className="py-lg text-center text-sm text-grey-400">Lade Timeline...</div>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-xs rounded-lg border border-grey-200 bg-background p-sm dark:border-grey-700">
      <div
        role="listbox"
        aria-label="Untertitel-Segmente"
        aria-orientation="horizontal"
        // Auf dem Handy scrollt nur die Seite: ein zweiter Scrollbereich unter
        // dem Video lag bei offener Tastatur bis auf eine Zeile unter ihr.
        className="grid max-h-[350px] grid-cols-3 gap-3 overflow-y-auto p-sm max-md:max-h-none max-md:grid-cols-1 max-md:gap-2 max-md:overflow-visible"
      >
        {segments.map((segment: SubtitleSegment) => {
          const isActive = activeSegmentId === segment.id;
          const isSelected = selectedSegmentId === segment.id;
          const isEditing = editingSegmentId === segment.id;
          const isRoving = rovingSegmentId === segment.id;
          return (
            <div
              key={segment.id}
              ref={(el: HTMLDivElement | null) => {
                if (el) segmentRefs.current[segment.id] = el;
              }}
              data-segment-id={segment.id}
              className={cn(
                'relative flex cursor-pointer select-none items-center gap-3 rounded-lg border px-5 py-4 transition-all',
                'border-grey-200 bg-background-alt dark:border-grey-700 dark:bg-grey-800',
                'hover:border-primary-300 hover:bg-grey-100 dark:hover:bg-grey-700',
                isActive &&
                  'border-primary-500 bg-primary-50 ring-2 ring-primary-500/15 dark:bg-grey-700',
                isSelected && 'outline-2 outline-primary-500 outline-offset-2',
                isEditing && 'border-primary-500 p-0'
              )}
              role="option"
              aria-selected={isSelected}
              tabIndex={isRoving ? 0 : -1}
              onClick={(e: React.MouseEvent) => handleSegmentClick(e, segment)}
              onKeyDown={(e: React.KeyboardEvent) =>
                !isEditing && handleSegmentKeyDown(e, segment.id)
              }
              onMouseDown={handleScrubStart}
            >
              {isEditing ? (
                <input
                  // autoFocus on the per-segment input that mounts when editing
                  // begins (replaces a useEffect focus that can be dropped under
                  // concurrent rendering). No select-all on focus: on a phone the
                  // first keystroke replaced the whole line.

                  // eslint-disable-next-line jsx-a11y/no-autofocus -- inline segment edit, opened by the user
                  autoFocus
                  type="text"
                  enterKeyHint={segment.id === segments[segments.length - 1]?.id ? 'done' : 'next'}
                  className="min-w-0 flex-1 rounded-lg border-none bg-background px-5 py-4 font-inherit text-[1.05rem] font-medium leading-relaxed text-foreground outline-none"
                  value={segment.text}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    onTextChange(segment.id, e.target.value)
                  }
                  onBlur={() => handleInputBlur(segment.id)}
                  onKeyDown={(e: React.KeyboardEvent) => handleInputKeyDown(e, segment.id)}
                  onClick={(e: React.MouseEvent) => e.stopPropagation()}
                />
              ) : (
                <span className="flex-1 text-[1.05rem] font-medium leading-relaxed text-foreground">
                  {segment.text}
                </span>
              )}
              <span className="absolute right-2 top-1.5 font-mono text-[0.65rem] font-medium text-foreground opacity-60">
                {formatTime(segment.startTime)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Timeline;
