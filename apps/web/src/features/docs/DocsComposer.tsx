// The store subpath, not the package root: the composer sits on landing pages
// that must not pull the chat UI into their chunk.
import { useAgentStore } from '@gruenerator/chat/stores';
import { cn, useAnnouncement } from '@gruenerator/ui';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { FiCornerDownLeft, FiMessageCircle, FiSearch } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { type FeatureHit, matchFeatures } from '../global-search/featureIndex';

import { DOC_TYPE_META, detectChatIntent, type DocKind } from './docTypeMeta';
import { useComposerOfficeSearch } from './useComposerOfficeSearch';

/** An existing document/board the live search can jump to. */
export interface ComposerItem {
  id: string;
  title: string;
  kind: DocKind;
  openPath: string;
}

/** The search field on the Arbeiten tab: finds documents, boards and tools; creating lives elsewhere. */
interface DocsComposerProps {
  items: ComposerItem[];
  /** Client-side index of tools/features/agents — powers the "reel → Reel" tool hits. */
  featureIndex: FeatureHit[];
  /** Replaces the detected-type chip right of the input (e.g. a mode picker). */
  toolbarSlot?: React.ReactNode | ((query: string) => React.ReactNode);
  placeholder: string;
  /** Colours of the submit button (background + hover). Defaults to the Grünerator green. */
  submitClassName?: string;
  /** Glyph on the submit button. */
  submitIcon?: 'arrow' | 'search';
  /** Merged into the root — lets a host drop the default centring margins. */
  rootClassName?: string;
  /** Merged into the input pill — lets a host animate it (e.g. the phone search morph). */
  pillClassName?: string;
  /** Where the result list opens. `above` for a field docked at the screen bottom. */
  resultsPlacement?: 'below' | 'above';
}

interface Option {
  key: string;
  render: () => React.ReactNode;
  onSelect: () => void;
}

const MAX_ITEMS = 5;
const MAX_TOOLS = 4;
const MAX_FIELD_HEIGHT = 168;
const SINGLE_LINE_HEIGHT = 44;

function TypeChip({ kind, size = 26 }: { kind: DocKind; size?: number }) {
  const meta = DOC_TYPE_META[kind];
  const Icon = meta.Icon;
  const icon = Math.round(size * 0.55);
  return (
    <span
      className="flex flex-none items-center justify-center rounded-lg"
      style={{ width: size, height: size, background: meta.bg, color: meta.color }}
    >
      <Icon style={{ width: icon, height: icon }} />
    </span>
  );
}

export function DocsComposer({
  items,
  featureIndex,
  toolbarSlot,
  placeholder,
  submitIcon = 'arrow',
  submitClassName = 'bg-[#4C8A6E] hover:bg-[#3E7A5F]',
  rootClassName,
  pillClassName,
  resultsPlacement = 'below',
}: DocsComposerProps) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The blur→close timer outlives the input when a route change unmounts the
  // composer mid-blur; clear it so it can't fire on an unmounted tree.
  useEffect(
    () => () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    },
    []
  );

  const inputRef = useRef<HTMLTextAreaElement>(null);
  // The field grows with its text (up to MAX_FIELD_HEIGHT, then it scrolls); the pill's
  // buttons sit at the bottom edge once it is more than one line.
  const [multiline, setMultiline] = useState(false);
  const multilineRef = useRef(false);
  useEffect(() => {
    const el = inputRef.current;
    // Inside a hidden tab panel (Arbeiten pre-mounts behind Chat) scrollHeight is 0;
    // pinning that as the height clips the text to a sliver once the tab shows.
    if (!el || el.getClientRects().length === 0) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_FIELD_HEIGHT)}px`;
    // Only on a change: a state set per keystroke renders the whole composer twice.
    const next = el.scrollHeight > SINGLE_LINE_HEIGHT;
    if (next !== multilineRef.current) {
      multilineRef.current = next;
      setMultiline(next);
    }
  }, [q]);

  const query = q.trim();

  const lcQuery = query.toLowerCase();
  const matchedItems = lcQuery
    ? items.filter((it) => it.title.toLowerCase().includes(lcQuery)).slice(0, MAX_ITEMS)
    : [];

  // Content matches from the backend — documents/boards/sheets/presentations
  // whose query term lives in the body, not the title. Drop the ones already
  // shown as an instant title match so a hit doesn't appear twice.
  const contentHits = useComposerOfficeSearch(query, open);
  const localItemIds = new Set(matchedItems.map((it) => it.id));
  const contentMatches = contentHits.filter((h) => !localItemIds.has(h.id)).slice(0, MAX_ITEMS);

  // Tools/features/agents — "reel" surfaces the Reel tool, mirroring the
  // sidebar's global search.
  const toolHits = query ? matchFeatures(featureIndex, query, MAX_TOOLS) : [];

  // A question belongs in the chat, which this field cannot answer.
  const chatIntent = detectChatIntent(query);

  // Hand the text over as a *draft*, not a sent message: the detection is a
  // heuristic, so the user gets to read it in the chat composer and press send.
  const runChatHandoff = () => {
    if (!query) return;
    setOpen(false);
    useAgentStore.getState().setPendingDraft(query);
    void navigate('/chat');
  };

  const chatOption: Option = {
    key: 'chat',
    onSelect: () => runChatHandoff(),
    render: () => (
      <div className="flex w-full min-w-0 items-center gap-3">
        <span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-lg bg-[#E6F0EA] text-[#3E7A5F] dark:bg-grey-700 dark:text-grey-200">
          <FiMessageCircle size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-[#22382E] dark:text-foreground">
            Im Chat fragen
          </div>
          <div className="text-xs text-muted-brand">Text wird in den Chat übernommen</div>
        </div>
        <FiCornerDownLeft size={14} className="flex-none text-muted-brand" />
      </div>
    ),
  };

  const itemOptions: Option[] = matchedItems.map((it) => ({
    key: `item-${it.kind}-${it.id}`,
    onSelect: () => navigate(it.openPath),
    render: () => (
      <div className="flex w-full min-w-0 items-center gap-3">
        <TypeChip kind={it.kind} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-[#22382E] dark:text-foreground">
            {it.title}
          </div>
          <div className="text-xs text-muted-brand">{DOC_TYPE_META[it.kind].label}</div>
        </div>
      </div>
    ),
  }));

  const contentOptions: Option[] = contentMatches.map((h) => ({
    key: `content-${h.kind}-${h.id}`,
    onSelect: () => navigate(h.url),
    render: () => (
      <div className="flex w-full min-w-0 items-center gap-3">
        <TypeChip kind={h.kind} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-[#22382E] dark:text-foreground">
            {h.title}
          </div>
          <div className="truncate text-xs text-muted-brand">
            {h.snippet || DOC_TYPE_META[h.kind].label}
          </div>
        </div>
      </div>
    ),
  }));

  const toolOptions: Option[] = toolHits.map((hit) => ({
    key: `tool-${hit.key}`,
    onSelect: () => navigate(hit.path),
    render: () => (
      <div className="flex w-full min-w-0 items-center gap-3">
        <span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-lg bg-[#F1F4F1] text-[#5C6B63] dark:bg-grey-700 dark:text-grey-300">
          {hit.icon ? (
            <hit.icon aria-hidden="true" className="size-[15px]" />
          ) : (
            <FiSearch size={15} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-[#22382E] dark:text-foreground">
            {hit.title}
          </div>
          {hit.subtitle && <div className="truncate text-xs text-muted-brand">{hit.subtitle}</div>}
        </div>
      </div>
    ),
  }));

  const resultOptions: Option[] = [...itemOptions, ...contentOptions, ...toolOptions];
  const options: Option[] = chatIntent ? [chatOption, ...resultOptions] : resultOptions;

  const clampedActive = Math.min(active, Math.max(0, options.length - 1));
  // An empty result list still opens, to say there was nothing.
  const showDropdown = open && query.length > 0;
  // The query itself is left out so typing on does not repeat the announcement.
  useAnnouncement(showDropdown && options.length === 0 ? 'Keine Treffer' : '', 'polite');
  const openActive = () => options[clampedActive]?.onSelect();

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'ArrowDown' && showDropdown) {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === 'ArrowUp' && showDropdown) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      openActive();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className={cn('relative mx-auto mt-10 w-full max-w-[760px]', rootClassName)}>
      <div
        className={`${pillClassName ?? ''} flex gap-3 border border-[#DFE8E2] bg-white py-[9px] pr-[9px] pl-[22px] shadow-[0_4px_22px_rgba(31,63,51,.07)] transition-colors focus-within:border-grey-400 max-sm:gap-2 max-sm:pl-4 dark:border-grey-700 dark:bg-grey-800 dark:focus-within:border-grey-500 ${multiline ? 'items-end rounded-[28px]' : 'items-center rounded-full'}`}
      >
        <div className="relative min-w-0 flex-1">
          <textarea
            ref={inputRef}
            rows={1}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              blurTimer.current = setTimeout(() => setOpen(false), 120);
            }}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            aria-label="Inhalte und Werkzeuge durchsuchen"
            className="block w-full min-w-0 resize-none border-0 bg-transparent py-[9px] text-base leading-6 text-[#22382E] outline-none placeholder:text-muted-brand dark:text-foreground"
          />
        </div>

        {typeof toolbarSlot === 'function' ? toolbarSlot(query) : toolbarSlot}

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={openActive}
          disabled={options.length === 0}
          aria-label="Suchen"
          className={`flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full text-white transition-[background,transform] active:scale-95 disabled:opacity-50 ${submitClassName}`}
        >
          {submitIcon === 'search' ? (
            <FiSearch className="h-[17px] w-[17px]" strokeWidth={2.1} />
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.1}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[17px] w-[17px]"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          )}
        </button>
      </div>

      {showDropdown && (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- onMouseDown only preserves focus for the click below; the options themselves are real buttons
        <div
          className={`absolute left-0 right-0 z-20 overflow-y-auto ${resultsPlacement === 'above' ? 'bottom-full mb-2 max-h-[min(360px,calc(100dvh-var(--mobile-keyboard-offset,0px)-9rem))]' : 'top-full mt-2 max-h-[360px]'} overflow-x-hidden rounded-2xl border border-[#E1E9E4] bg-white p-1.5 shadow-[0_20px_50px_rgba(31,63,51,.18)] dark:border-grey-700 dark:bg-grey-800`}
          onMouseDown={(e) => {
            // keep focus so the input's blur→close doesn't fire before the click
            e.preventDefault();
            if (blurTimer.current) clearTimeout(blurTimer.current);
          }}
        >
          {options.length > 0 && (
            <div className="flex items-center gap-2 px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-brand">
              <FiSearch size={11} /> Ergebnisse
            </div>
          )}
          {options.length === 0 && (
            <p className="m-0 px-3 py-2.5 text-sm text-muted-brand">Keine Treffer für „{query}“</p>
          )}
          {options.map((opt, i) => (
            <button
              key={opt.key}
              type="button"
              onMouseEnter={() => setActive(i)}
              onClick={opt.onSelect}
              className={`flex w-full min-w-0 items-center rounded-xl px-3 py-2.5 text-left transition-colors ${
                i === clampedActive
                  ? 'bg-[#F2F6F3] dark:bg-grey-700/60'
                  : 'hover:bg-[#F2F6F3] dark:hover:bg-grey-700/60'
              }`}
            >
              {opt.render()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
