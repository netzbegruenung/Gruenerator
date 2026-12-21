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
type BoundaryProps = { text: string; children: ReactNode };
type BoundaryState = { failed: boolean; failedText: string | null; text: string };

class MarkdownRenderBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, failedText: null, text: this.props.text };

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  // A failure belongs to the text it happened on. A streaming chunk can break
  // the parser halfway through a table or math block; the next chunk, and the
  // finished answer, get formatting again.
  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState
  ): Partial<BoundaryState> {
    if (state.failed && state.failedText === null) return { failedText: state.text };
    if (state.failed && props.text !== state.failedText) {
      return { failed: false, failedText: null, text: props.text };
    }
    return { text: props.text };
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
  const { text } = useMessagePartText();
  return (
    <MarkdownRenderBoundary text={text}>
      {isStreamdownRendererEnabled() ? <StreamdownMarkdownText /> : <LegacyCitationMarkdownText />}
    </MarkdownRenderBoundary>
  );
}

export const CitationMarkdownText = memo(CitationMarkdownTextImpl);
