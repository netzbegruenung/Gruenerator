'use client';

import { GrueneratorThread } from '@gruenerator/chat';
import { useQuery } from '@tanstack/react-query';

import { DocAiEditToggle } from '../docs/DocAiEditToggle';

import { PdfChatProvider, usePdfChat } from './PdfChatProvider';
import { registerSidebarPanel, type SidebarPanelProps } from './sidebarPanels';

import type { ReactNode } from 'react';

import { useAuthStore } from '@/stores/authStore';

const NO_DOCS = {};

function Status({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-6 text-sm text-foreground-muted">
      {children}
    </div>
  );
}

function PdfAssistantChat() {
  const state = usePdfChat();
  const userLocale = useAuthStore((s) => s.locale);

  if (state.status === 'guest') {
    return <Status>Bitte melde dich an, um den KI-Assistenten zu nutzen.</Status>;
  }
  if (state.status === 'loading') return <Status>Lade Chat...</Status>;
  if (state.status === 'error') {
    return <Status>Chat konnte nicht geladen werden: {state.error.message}</Status>;
  }
  return (
    <GrueneratorThread
      userLocale={userLocale}
      firstName={state.userName ?? null}
      density="compact"
      showToolToggles={false}
      composerSlots={{
        sendAdornment: (
          <DocAiEditToggle enabled={state.aiEditEnabled} onToggle={state.toggleAiEdit} />
        ),
      }}
    />
  );
}

export function PdfChatPanel({
  documentId,
  ydoc,
  edits,
  readOnly,
  docs = NO_DOCS,
  active = true,
}: SidebarPanelProps) {
  const user = useAuthStore((s) => s.user);
  // Same key as PdfEditorPage: served from its cache, no extra request.
  const meta = useQuery<{ title: string } | null>({
    queryKey: ['pdf-document', documentId],
    queryFn: async () => null,
    enabled: false,
  });
  return (
    <PdfChatProvider
      documentId={documentId}
      userId={user ? String(user.id) : null}
      userName={user?.display_name ?? null}
      documentTitle={meta.data?.title ?? null}
      ydoc={ydoc}
      edits={edits}
      docs={docs}
      readOnly={readOnly}
    >
      {active ? <PdfAssistantChat /> : null}
    </PdfChatProvider>
  );
}

/** Registers the chat panel (idempotent). */
export function registerPdfChat(): void {
  registerSidebarPanel('chat', PdfChatPanel);
}
