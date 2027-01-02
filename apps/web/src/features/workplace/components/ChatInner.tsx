import {
  ComposerShell,
  composerShellPainted,
  finishShellHandover,
  useChatRuntimeReady,
} from '@gruenerator/chat';
import { Suspense, lazy, memo, useCallback, useLayoutEffect, useRef, useState } from 'react';

import { COMPOSER_EXTRAS_ROW, chatInnerClass, type ChatInnerProps } from './chatInnerLayout';

// Composer and assistant-ui runtime are the bulk of what `/start` loads. Keep both out of
// this module: the shell below is what makes the page usable before they arrive (#5891).
const ChatInnerReady = lazy(() => import('./ChatInnerReady'));

// The composer was on screen once, so its code is loaded: later visits skip the shell.
let composerLoaded = false;

/**
 * The start composer. Until the chat runtime and the composer are loaded, a light shell with
 * the same look takes the text; then the real one, mounted invisibly in the same place, takes
 * over text, caret and focus in one commit.
 *
 * No assistant-ui hook may run here: while the runtime chunk loads, GrueneratorChatProvider's
 * Suspense fallback renders the page WITHOUT AssistantRuntimeProvider, and `useAui()` would
 * throw. `ChatInnerReady` mounts only once `useChatRuntimeReady()` says so.
 */
const ChatInner = memo(({ onReady, ...props }: ChatInnerProps) => {
  const runtimeReady = useChatRuntimeReady();
  const surface = props.projectId ?? 'start';
  const rootRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(() => composerLoaded && runtimeReady);
  const shellShownRef = useRef(!live);
  const takeOver = useCallback(() => setLive(true), []);

  useLayoutEffect(composerShellPainted, []);
  useLayoutEffect(() => {
    if (!live) return;
    composerLoaded = true;
    if (shellShownRef.current) finishShellHandover(surface, rootRef.current);
    shellShownRef.current = false;
    onReady?.();
  }, [live, surface, onReady]);

  return (
    <div ref={rootRef} className="relative w-full">
      {!live && (
        <div className={chatInnerClass(props)}>
          <ComposerShell surface={surface} variant={props.variant ?? 'pill'} />
          {!props.projectId && <div className={COMPOSER_EXTRAS_ROW} />}
        </div>
      )}
      {runtimeReady && (
        // `invisible`, not `hidden`: the field measures its height while it waits.
        <div className={live ? undefined : 'invisible absolute inset-x-0 top-0'}>
          <Suspense fallback={null}>
            <ChatInnerReady {...props} surface={surface} onTakeOver={live ? undefined : takeOver} />
          </Suspense>
        </div>
      )}
    </div>
  );
});

ChatInner.displayName = 'ChatInner';

export default ChatInner;
