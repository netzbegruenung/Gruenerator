import { DocsProvider } from '@gruenerator/docs';
import { Button, cn } from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { PiPlus } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import {
  OFFICE_SUITE_TOOLS,
  type OfficeSuiteTool,
  filterWorkplaceTools,
} from '../../../config/workplaceToolsConfig';
import { webAppDocsAdapter } from '../../docs/docsAdapter';
import { useOfficeCreate } from '../../docs/useOfficeCreate';

import { SECTION_LINK } from './arbeitenGrid';
import { ArbeitenSection } from './ArbeitenSections';
import { PromoCard } from './PromoCard';

import { getToolTheme } from '@/config/toolTheme';

/** A white sheet on the tinted stage; in dark mode the editor mock's anthracite. */
const SHEET =
  'rounded-lg bg-white shadow-[0_14px_28px_-12px_rgba(0,0,0,0.35)] dark:bg-grey-900 ' +
  'transition-transform duration-300 ease-out motion-reduce:transition-none';
/** A grey text line on a sheet. */
const LINE = 'block h-1.5 rounded-full bg-grey-200 dark:bg-grey-700';
/** The front sheet lifts and straightens while the card is hovered. */
const LIFT = 'group-hover/office:-translate-y-2 group-hover/office:rotate-0';

/** Accent colour of a tool (its `toolTheme` icon colour), for `bg-current` marks. */
const accent = (theme: string) => getToolTheme(theme)?.icon;

function DocPicture() {
  return (
    <div aria-hidden className="relative h-[156px] w-[150px]">
      <span className={cn(SHEET, 'absolute top-3 left-0 h-36 w-28 -rotate-8 opacity-90')} />
      <span
        className={cn(
          SHEET,
          LIFT,
          'absolute top-0 right-0 flex h-[152px] w-[120px] rotate-3 flex-col gap-2 px-3 py-3.5'
        )}
      >
        <span className={cn('block h-2 w-3/4 rounded-full bg-current', accent('docs'))} />
        <span className={LINE} />
        <span className={LINE} />
        <span className={cn(LINE, 'w-4/5')} />
        <span className={cn(LINE, 'mt-1.5')} />
        <span className={cn(LINE, 'w-3/5')} />
      </span>
    </div>
  );
}

function SheetPicture() {
  return (
    <div aria-hidden className={cn(SHEET, LIFT, 'w-[168px] -rotate-3 p-2')}>
      <div className="grid grid-cols-4">
        {Array.from({ length: 20 }, (_, i) => (
          <span
            key={i}
            className={cn(
              'h-3.5 border border-grey-100 dark:border-grey-800',
              i < 4 && 'bg-current opacity-25',
              i < 4 && accent('sheets'),
              // One selected cell, as in a spreadsheet.
              i === 6 && cn('outline-2 -outline-offset-2 outline-current', accent('sheets'))
            )}
          />
        ))}
      </div>
    </div>
  );
}

function SlidesPicture() {
  return (
    <div aria-hidden className="relative h-[120px] w-[180px]">
      <span
        className={cn(SHEET, 'absolute top-0 left-0 h-[86px] w-[150px] -rotate-6 opacity-90')}
      />
      <span
        className={cn(
          SHEET,
          LIFT,
          'absolute right-0 bottom-0 flex h-[92px] w-[160px] rotate-2 flex-col gap-2 p-3'
        )}
      >
        <span className={cn('block h-2 w-2/3 rounded-full bg-current', accent('presentations'))} />
        <span className="flex h-10 items-end gap-1.5">
          {['h-2/5', 'h-3/4', 'h-full'].map((height) => (
            <span
              key={height}
              className={cn('w-3.5 rounded-sm bg-current', height, accent('presentations'))}
            />
          ))}
          <span className="flex flex-1 flex-col gap-1.5 pl-1.5">
            <span className={LINE} />
            <span className={cn(LINE, 'w-2/3')} />
          </span>
        </span>
      </span>
    </div>
  );
}

const COLUMNS = [3, 2, 1] as const;

function BoardPicture() {
  return (
    <div
      aria-hidden
      className={cn(SHEET, LIFT, 'grid w-[176px] rotate-2 grid-cols-3 gap-1.5 p-2.5')}
    >
      {COLUMNS.map((cards, column) => (
        <span key={column} className="flex flex-col gap-1.5">
          {Array.from({ length: cards }, (_, i) => (
            <span
              key={i}
              className={cn(
                'block h-[18px] rounded bg-grey-100 dark:bg-grey-800',
                // The first card of each column carries the board colour.
                i === 0 && cn('border-l-[3px] border-current', accent('boards'))
              )}
            />
          ))}
        </span>
      ))}
    </div>
  );
}

/** One card per Office kind; `id` is the OFFICE_SUITE_TOOLS id and the `toolTheme` key. */
const CARDS: { id: string; title: string; text: string; action: string; picture: ReactNode }[] = [
  {
    id: 'docs',
    title: 'Dokumente',
    text: 'Pressetexte, Anträge und Protokolle gemeinsam schreiben.',
    action: 'Neues Dokument',
    picture: <DocPicture />,
  },
  {
    id: 'sheets',
    title: 'Tabellen',
    text: 'Listen, Budgets und Termine, mit KI ausgewertet.',
    action: 'Neue Tabelle',
    picture: <SheetPicture />,
  },
  {
    id: 'presentations',
    title: 'Präsentationen',
    text: 'Folien im grünen Design für Vortrag und Sitzung.',
    action: 'Neue Präsentation',
    picture: <SlidesPicture />,
  },
  {
    id: 'boards',
    title: 'Boards',
    text: 'Aufgaben im Team planen, als Kanban-Board.',
    action: 'Neues Board',
    picture: <BoardPicture />,
  },
];

function OfficeCards() {
  const { createBlankDocument, createBlankBoard, createBlankSheet, createBlankPresentation } =
    useOfficeCreate();
  const create: Record<OfficeSuiteTool['create'], (() => unknown) | null> = {
    doc: createBlankDocument,
    sheet: createBlankSheet,
    pres: createBlankPresentation,
    board: () => createBlankBoard(),
    gallery: null,
  };
  // The per-instance filter decides which kinds an instance offers.
  const offered = filterWorkplaceTools(OFFICE_SUITE_TOOLS);
  const cards = CARDS.flatMap((card) => {
    const tool = offered.find((t) => t.id === card.id);
    const run = tool && create[tool.create];
    return run ? [{ ...card, run }] : [];
  });
  if (cards.length === 0) return null;

  return (
    <ArbeitenSection
      title="Dein Office"
      action={
        <Link to="/workplace" className={SECTION_LINK}>
          Zum Workplace
        </Link>
      }
    >
      <div className="dashboard-surface dashboard-neutral grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.id} className="group/office">
            <PromoCard
              title={card.title}
              text={card.text}
              picture={card.picture}
              theme={card.id}
              action={
                <Button
                  variant="brand-outline"
                  className="touch-target gap-1.5"
                  onClick={() => void card.run()}
                >
                  <PiPlus aria-hidden className="size-4" />
                  {card.action}
                </Button>
              }
            />
          </div>
        ))}
      </div>
    </ArbeitenSection>
  );
}

/**
 * „Dein Office" on the Arbeiten tab: one card per Office kind (Dokumente, Tabellen,
 * Präsentationen, Boards) in the look of „Gestalte grüne Inhalte", each creating an
 * empty one. Everything else lives behind „Zum Workplace".
 */
export function OfficeSection() {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <OfficeCards />
    </DocsProvider>
  );
}
