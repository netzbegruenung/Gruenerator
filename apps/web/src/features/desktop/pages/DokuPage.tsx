import { DOKU_URL } from '@gruenerator/shared/links';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { z } from 'zod';

import { useDocumentTitle } from '../../../components/hooks/useDocumentTitle';

/** What the docs tell the app about themselves, see `documentation/src/embedded.ts`. */
const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('doku:title'), title: z.string().min(1).max(200) }),
  z.object({ type: z.literal('doku:open'), url: z.url({ protocol: /^https?$/ }) }),
]);

function DokuFrame({ path }: { path: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [title, setTitle] = useState<string | null>(null);
  useDocumentTitle(title);

  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== DOKU_URL || event.source !== frameRef.current?.contentWindow) return;
      const message = messageSchema.safeParse(event.data);
      if (!message.success) return;
      if (message.data.type === 'doku:title') {
        setTitle(message.data.title);
        return;
      }
      // Like a click on such a link in the app: contents become tabs, the rest opens in the browser.
      const link = document.createElement('a');
      link.href = message.data.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.append(link);
      link.click();
      link.remove();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return (
    <iframe
      ref={frameRef}
      title={title ?? 'Doku'}
      src={`${DOKU_URL}${path}`}
      allow="fullscreen"
      className="block h-[var(--editor-height)] w-full border-0"
    />
  );
}

/** An article of the docs in a tab of the desktop app: `/doku/<path of the article>`. */
export default function DokuPage() {
  const { pathname, search, hash } = useLocation();
  const article = pathname.replace(/^\/doku/, '').replace(/\/*$/, '/');
  return <DokuFrame key={article} path={article + search + hash} />;
}
