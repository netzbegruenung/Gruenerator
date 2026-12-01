'use client';

/* eslint-disable react-hooks/refs --
   Latest-ref pattern: edits, pdf.js documents and the title are mirrored into
   refs so the memoized adapter reads fresh values without rebuilding. */
import {
  EditorAssistantProvider,
  useChatConfigStore,
  useEditorAssistant,
  type ChatRequestContext,
  type EditorSurfaceAdapter,
} from '@gruenerator/chat';
import {
  chatThreadResponseSchema,
  PDF_CHAT_ORIGIN,
  pdfFieldOpSchema,
  type PdfEdits,
  type PdfFieldOp,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useMemo, useRef, type ReactNode } from 'react';

import { useDocAiEditEnabled } from '../docs/DocAiEditToggle';

import { setFieldValue } from './pdfMutations';

import type { PDFDocumentProxy } from 'pdfjs-dist';
import type * as Y from 'yjs';

const AGENT_ID = 'gruenerator-pdf-editor';
const PAGE_TEXT_CAP = 60_000;

/** PDF editor chat state — the shared editor-assistant state. */
export const usePdfChat = useEditorAssistant;

async function pageText(doc: PDFDocumentProxy | undefined, index: number): Promise<string> {
  if (!doc) return '';
  try {
    const page = await doc.getPage(index + 1);
    const content = await page.getTextContent();
    let out = '';
    for (const item of content.items) {
      if (!('str' in item)) continue;
      out += item.str + (item.hasEOL ? '\n' : ' ');
    }
    return out.replace(/[ \t]+\n/g, '\n').trim();
  } catch {
    return '';
  }
}

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ');

/**
 * Markdown the server reads: page text under `## Seite {n}` (capped), then a
 * LAST `## Formularfelder` section, one line per field (`- id | label | kind | value`).
 */
export async function buildPdfChatMarkdown(
  edits: PdfEdits,
  docs: Record<string, PDFDocumentProxy>
): Promise<string> {
  const texts = await Promise.all(
    edits.pages.map((p) =>
      p.source === 'blank' ? Promise.resolve('') : pageText(docs[p.source], p.index)
    )
  );
  const total = texts.reduce((n, t) => n + t.length, 0);
  const keep = total > PAGE_TEXT_CAP ? PAGE_TEXT_CAP / total : 1;
  const sections = edits.pages.map((_, i) => {
    const text = texts[i]!;
    const body = text ? text.slice(0, Math.floor(text.length * keep)) : '(leere Seite)';
    return `## Seite ${i + 1}\n${body}`;
  });
  const lines = edits.fields.map(
    (f) =>
      `- ${f.id} | ${oneLine(f.label)} | ${f.kind} | ${oneLine(edits.fieldStates[f.id]?.value ?? '')}`
  );
  return `${sections.join('\n\n')}\n\n## Formularfelder\n${lines.join('\n')}`;
}

/** Validates wire ops and writes the valid, known ones; returns how many were applied. */
export function applyPdfFieldOps(ydoc: Y.Doc, edits: PdfEdits, raw: unknown[]): number {
  const known = new Set(edits.fields.map((f) => f.id));
  let applied = 0;
  for (const entry of raw) {
    const parsed = pdfFieldOpSchema.safeParse(entry);
    if (!parsed.success) continue;
    const op: PdfFieldOp = parsed.data;
    if (!known.has(op.fieldId)) continue;
    setFieldValue(ydoc, op.fieldId, op.value, PDF_CHAT_ORIGIN);
    applied += 1;
  }
  return applied;
}

interface PdfChatProviderProps {
  documentId: string;
  userId: string | null;
  userName: string | null;
  documentTitle: string | null;
  ydoc: Y.Doc;
  edits: PdfEdits;
  docs: Record<string, PDFDocumentProxy>;
  readOnly: boolean;
  children: ReactNode;
}

export function PdfChatProvider({
  documentId,
  userId,
  userName,
  documentTitle,
  ydoc,
  edits,
  docs,
  readOnly,
  children,
}: PdfChatProviderProps) {
  const { enabled: aiEditEnabled, toggle: toggleAiEdit } = useDocAiEditEnabled(documentId);

  const titleRef = useRef(documentTitle);
  titleRef.current = documentTitle;
  const editsRef = useRef(edits);
  editsRef.current = edits;
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const ydocRef = useRef(ydoc);
  ydocRef.current = ydoc;

  const adapter = useMemo<EditorSurfaceAdapter>(
    () => ({
      surface: 'pdf',
      agentId: AGENT_ID,
      targetId: documentId,
      threadQueryKey: ['docs', documentId, 'chat-thread'],
      resolveThreadId: async () => {
        const result = await getContractsClient().docs.getChatThread({
          params: { id: documentId },
        });
        if (result.status !== 200) {
          throw new ApiError(result.status, `Chat thread lookup failed: ${result.status}`);
        }
        return chatThreadResponseSchema.parse(result.body).threadId;
      },
      getRequestContext: async (): Promise<ChatRequestContext> => ({
        currentDocument: {
          id: documentId,
          title: titleRef.current?.trim() || null,
          markdown: await buildPdfChatMarkdown(editsRef.current, docsRef.current),
          selectionText: null,
        },
      }),
      getTools: (edit) => ({
        enabledTools: {
          search: true,
          web: true,
          examples: false,
          pressemitteilung_examples: false,
          research: true,
        },
        customEnabledTools: {
          summary: true,
          edit_current_pdf: edit,
          save_as_doc: true,
        },
      }),
      registerEditHandler: (ctx) => {
        if (readOnly) return () => {};
        return useChatConfigStore
          .getState()
          .registerEditorOpsHandler(documentId, async (payload) => {
            if (payload.targetId !== documentId || payload.surface !== 'pdf') return;
            const { toast } = await import('sonner');
            if (!ctx.getAiEditEnabled()) {
              toast.info('KI-Bearbeitung ist deaktiviert — es wurde nichts im PDF geändert.');
              return;
            }
            const applied = applyPdfFieldOps(ydocRef.current, editsRef.current, payload.operations);
            if (applied === 0) {
              toast.info('Es wurde kein Feld erkannt — nichts wurde geändert.');
              return;
            }
            toast.success(`${applied} Feld${applied === 1 ? '' : 'er'} ausgefüllt.`, {
              id: 'pdf-edit-applied',
              duration: 2000,
            });
          });
      },
    }),
    [documentId, readOnly]
  );

  return (
    <EditorAssistantProvider
      adapter={adapter}
      userId={userId}
      userName={userName}
      aiEditEnabled={aiEditEnabled}
      toggleAiEdit={toggleAiEdit}
    >
      {children}
    </EditorAssistantProvider>
  );
}
