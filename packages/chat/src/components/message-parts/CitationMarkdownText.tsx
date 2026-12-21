'use client';

import { useMessagePartText } from '@assistant-ui/react';
import { Component, memo, type ErrorInfo, type ReactNode } from 'react';

import { isStreamdownRendererEnabled } from '../../lib/streamdownRenderer';

import { LegacyCitationMarkdownText } from './LegacyCitationMarkdownText';
import { StreamdownMarkdownText } from './StreamdownMarkdownText';

/**
 * Tief verschachteltes Markdown (Tausende `>`, `- ` oder `1. `) sprengt den
 * Stapel des Parsers: Streamdown zerlegt mit `marked`, und dessen Lexer
 * rekursiert je Ebene. Ohne diese Grenze riss eine solche Nachricht den ganzen
 * Chat mit. Statt der Formatierung steht dann der Rohtext da.
 */
class MarkdownRenderBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn('[CitationMarkdownText] Rendering failed, showing raw text:', error.message, info);
  }

  override render(): ReactNode {
    return this.state.failed ? <RawMessageText /> : this.props.children;
  }
}

function RawMessageText() {
  const { text } = useMessagePartText();
  return <p className="whitespace-pre-wrap break-words">{text}</p>;
}

/**
 * Renderer switch for assistant text parts: Streamdown by default, legacy
 * react-markdown when the localStorage flag opts out.
 * See streamdownRenderer.ts for how to flip it.
 */
function CitationMarkdownTextImpl() {
  return (
    <MarkdownRenderBoundary>
      {isStreamdownRendererEnabled() ? <StreamdownMarkdownText /> : <LegacyCitationMarkdownText />}
    </MarkdownRenderBoundary>
  );
}

export const CitationMarkdownText = memo(CitationMarkdownTextImpl);
