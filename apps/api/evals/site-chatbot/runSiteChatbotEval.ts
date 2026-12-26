/**
 * Live-Eval der Website-Chatbots: Folgefragen, einzelne Treffer, Datum und Wartezeit.
 *
 *   pnpm --filter @gruenerator/api eval:site-chatbot [--case <id>] [--model gemma_balanced] [--runs 1]
 *
 * Fährt `streamBotAnswer`, also denselben Weg wie eine Frage von der Website, ohne Limits und
 * Tageszähler. Gesucht wird im Grundsatzprogramm; Fälle mit `sources` bekommen genau diese
 * Quellen statt einer Suche. Braucht Provider-Keys und Qdrant aus `apps/api/.env` und läuft
 * deshalb nicht in `pnpm test`.
 *
 * „erster Satz" ist die Zeit, bis Besucher*innen Text sehen.
 */
import { EventEmitter } from 'node:events';

import { siteChatbotModelSchema } from '@gruenerator/contracts';

import { notebookQAService } from '../../services/notebook/index.js';
import { buildContextSummary } from '../../services/search/contextSummary.js';
import { buildReferencesMap } from '../../services/search/SearchResultProcessor.js';
import { type AvailableChatbot } from '../../services/sites/chatbot/botAccess.js';
import { streamBotAnswer } from '../../services/sites/chatbot/botAnswer.js';

import { CHATBOT_CASES, type ChatbotCase, failureOf, median } from './chatbotScore.js';

import type { SearchContext } from '../../services/notebook/types.js';
import type { Request, Response } from 'express';

const CONCURRENCY = 3;

function parseArgs(argv: string[]) {
  const o = { caseId: null as string | null, model: 'gemma_balanced', runs: 1 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--case') o.caseId = argv[++i] ?? null;
    else if (a === '--model') o.model = argv[++i] ?? o.model;
    else if (a === '--runs') o.runs = Math.max(1, Number(argv[++i] ?? 1));
  }
  return { ...o, model: siteChatbotModelSchema.parse(o.model) };
}

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });

function fixedContext(c: ChatbotCase): SearchContext | null {
  if (!c.sources) return null;
  const sortedResults = c.sources.map((s, i) => ({
    document_id: `eval-${i}`,
    source_url: null,
    title: s.title,
    snippet: s.text(day),
    chunk_text: s.text(day),
    filename: null,
    similarity: 0.9,
    chunk_index: 0,
    page_number: null,
  }));
  const referencesMap = buildReferencesMap(sortedResults);
  return {
    referencesMap,
    sortedResults,
    evidenceTop: 0.9,
    systemPrompt: '',
    contextSummary: buildContextSummary(referencesMap),
    isMulti: false,
  };
}

/** The core takes its search from the shared service; cases with fixed sources answer here. */
const fixedByCollection = new Map<string, SearchContext>();
const realSearch = notebookQAService.getSearchContext.bind(notebookQAService);
notebookQAService.getSearchContext = async (params) =>
  fixedByCollection.get(params.collectionIds?.[0] ?? '') ?? realSearch(params);

/** Records the visitor's stream frame by frame. */
function recorder() {
  const frames: { event: string; data: Record<string, unknown>; at: number }[] = [];
  const res = Object.assign(new EventEmitter(), {
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    setHeader() {},
    getHeader: () => null,
    flushHeaders() {
      res.headersSent = true;
    },
    write(chunk: string) {
      const m = /^event: (\S+)\ndata: (.*)\n\n$/s.exec(chunk);
      if (m)
        frames.push({
          event: m[1]!,
          data: JSON.parse(m[2]!) as Record<string, unknown>,
          at: Date.now(),
        });
      return true;
    },
    end() {
      res.writableEnded = true;
      return res;
    },
  });
  return { frames, res: res as unknown as Response };
}

async function runCase(c: ChatbotCase, model: AvailableChatbot['row']['model'], key: string) {
  const fixed = fixedContext(c);
  if (fixed) fixedByCollection.set(key, fixed);
  const bot = {
    row: { id: key, name: 'Frag Anna', voice: 'assistant', model, instructions: '' },
    ownerId: 'eval',
    notebookIds: [],
    systemNotebookIds: [fixed ? key : 'grundsatz-system'],
  } as unknown as AvailableChatbot;
  const { frames, res } = recorder();
  const started = Date.now();
  await streamBotAnswer(
    { on: () => {} } as unknown as Request,
    res,
    bot,
    'Anna Beispiel',
    c.question,
    c.history ?? [],
    { usageUserId: '', simple: false }
  );
  const done = frames.find((f) => f.event === 'completion');
  const first = frames.find((f) => f.event === 'text_delta');
  const citations = (done?.data.citations ?? []) as { cited_text: string }[];
  return {
    got: done
      ? { answer: String(done.data.answer), quotes: citations.map((x) => x.cited_text) }
      : null,
    firstMs: first ? first.at - started : null,
    totalMs: (done?.at ?? Date.now()) - started,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cases = CHATBOT_CASES.filter((c) => !opts.caseId || c.id === opts.caseId);
  if (cases.length === 0) throw new Error(`Kein Fall ${opts.caseId}`);
  const work = cases.flatMap((c) => Array.from({ length: opts.runs }, (_, i) => ({ c, run: i })));

  // The first search opens the connections (~20 s on a cold process); keep that out of the times.
  await realSearch({
    question: 'Klimaschutz',
    collectionIds: ['grundsatz-system'],
    depth: 'fast',
  });

  const rows: {
    c: ChatbotCase;
    failure: string | null;
    firstMs: number | null;
    totalMs: number;
  }[] = [];
  let cursor = 0;
  const worker = async () => {
    for (let item = work[cursor++]; item; item = work[cursor++]) {
      const { c, run } = item;
      const r = await runCase(c, opts.model, `eval:${c.id}:${run}`);
      const failure = failureOf(c, r.got);
      rows.push({ c, failure, firstMs: r.firstMs, totalMs: r.totalMs });
      console.log(
        `${failure ? '✗' : '✓'} ${c.group}/${c.id}: erster Satz ${r.firstMs ?? '-'} ms, fertig ${r.totalMs} ms${failure ? ` — ${failure}` : ''}`
      );
      console.log(`    ${(r.got?.answer ?? '').replace(/\s+/g, ' ').slice(0, 260)}`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  console.log(`\nModell ${opts.model}`);
  for (const group of new Set(rows.map((r) => r.c.group))) {
    const own = rows.filter((r) => r.c.group === group);
    const first = median(own.flatMap((r) => (r.firstMs === null ? [] : [r.firstMs])));
    console.log(
      `${group.padEnd(14)} ${own.filter((r) => !r.failure).length}/${own.length} richtig, ` +
        `Median erster Satz ${first ?? '-'} ms, fertig ${median(own.map((r) => r.totalMs))} ms`
    );
  }
  // Offene Verbindungen (Redis, Pools) halten den Prozess sonst am Leben.
  process.exit(0);
}

await main();
