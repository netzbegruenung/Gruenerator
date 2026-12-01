import { TooltipProvider } from '@gruenerator/ui';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../../stores/chatConfigStore';
import { axe } from '../../test-utils';

const auiState = vi.hoisted(() => ({
  source: 'thread' as 'thread' | 'composer',
  attachment: {} as Record<string, unknown>,
  remoteId: undefined as string | undefined,
}));

vi.mock('@assistant-ui/react', async () => {
  const React = await import('react');
  const passthrough = ({ children, ...rest }: { children?: React.ReactNode }) =>
    React.createElement('div', rest, children);
  return {
    useAui: () => ({ attachment: { source: auiState.source } }),
    useAuiState: (selector: (s: unknown) => unknown) =>
      selector({
        attachment: auiState.attachment,
        threadListItem: { remoteId: auiState.remoteId },
      }),
    AttachmentPrimitive: { Root: passthrough, Remove: passthrough },
    ComposerPrimitive: { Attachments: () => null },
    MessagePrimitive: {
      Attachments: ({ components }: { components: { Attachment: React.FC } }) =>
        React.createElement(components.Attachment),
    },
  };
});

import { UserMessageAttachments } from './attachment';

const ui = () => (
  <TooltipProvider>
    <UserMessageAttachments />
  </TooltipProvider>
);

const PDF = {
  name: 'Antrag.pdf',
  type: 'document',
  contentType: 'application/pdf',
  content: [{ type: 'text', text: '' }],
};

describe('PDF attachment chip: Im PDF-Editor öffnen', () => {
  beforeEach(() => {
    auiState.source = 'thread';
    auiState.attachment = PDF;
    auiState.remoteId = '44444444-4444-4444-8444-444444444444';
  });
  afterEach(() => useChatConfigStore.setState({ onOpenPdfInEditor: undefined }));

  it('is hidden without a host handler', () => {
    render(ui());
    expect(screen.queryByRole('button', { name: 'Im PDF-Editor öffnen' })).toBeNull();
  });

  it('after a reload hands over the thread id and no bytes', async () => {
    const onOpenPdfInEditor = vi.fn().mockResolvedValue(undefined);
    useChatConfigStore.setState({ onOpenPdfInEditor });
    const { container } = render(ui());

    await userEvent.click(screen.getByRole('button', { name: 'Im PDF-Editor öffnen' }));

    expect(onOpenPdfInEditor).toHaveBeenCalledWith({
      name: 'Antrag.pdf',
      bytes: null,
      threadId: '44444444-4444-4444-8444-444444444444',
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('hands over the live bytes of the file part', async () => {
    auiState.attachment = {
      ...PDF,
      content: [{ type: 'file', data: btoa('%PDF-1.7'), mimeType: 'application/pdf' }],
    };
    const onOpenPdfInEditor = vi.fn<(a: { bytes: Blob | null }) => Promise<void>>();
    onOpenPdfInEditor.mockResolvedValue();
    useChatConfigStore.setState({ onOpenPdfInEditor: (a) => onOpenPdfInEditor(a) });
    render(ui());

    await userEvent.click(screen.getByRole('button', { name: 'Im PDF-Editor öffnen' }));

    const args = onOpenPdfInEditor.mock.calls[0][0];
    expect(args.bytes).toBeInstanceOf(Blob);
    expect(args.bytes?.type).toBe('application/pdf');
  });

  it('is not offered for the composer or a non-pdf attachment', () => {
    useChatConfigStore.setState({ onOpenPdfInEditor: vi.fn() });
    auiState.source = 'composer';
    const { rerender } = render(ui());
    expect(screen.queryByRole('button', { name: 'Im PDF-Editor öffnen' })).toBeNull();

    auiState.source = 'thread';
    auiState.attachment = { ...PDF, name: 'a.docx', contentType: 'application/msword' };
    rerender(ui());
    expect(screen.queryByRole('button', { name: 'Im PDF-Editor öffnen' })).toBeNull();
  });
});
