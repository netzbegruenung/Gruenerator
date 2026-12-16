import { SITE_CREATED_EVENT, SITE_SKETCH_EVENT } from '@gruenerator/contracts';
import { parseHostMessage, postToNativeHost } from '@gruenerator/shared/platform';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import '../styles/components/create-chat.css';

import { useCreateSite } from '../hooks/useSite';

import { CreatePhone, PauseButton, prefersReducedMotion, useCreatorSketch } from './CreatePhone';
import { DeviceFrame } from './DeviceFrame';

const noop = () => undefined;

/**
 * `/sites/erstellen/vorschau`: only the creator's phone, for the app. The app runs the
 * conversation natively and sends what its chat sketched (`SITE_PREVIEW_SKETCH`,
 * `SITE_PREVIEW_CREATED`); the page turns each message into the window event the web creator's
 * tool cards fire, so the phone draws exactly as on the web. Ja/Nein and "Im Editor öffnen" are
 * the app's own buttons. `?vorname=` greets the person in the game before the first sketch.
 */
export function CreatePreviewPage() {
  const [params] = useSearchParams();
  const firstName = params.get('vorname')?.trim() || null;
  const { publicOrigin } = useCreateSite();
  const sketch = useCreatorSketch();
  const [paused, setPaused] = useState(prefersReducedMotion);

  useEffect(() => {
    const onMessage = (event: Event) => {
      const message = parseHostMessage((event as MessageEvent).data);
      if (message?.type === 'SITE_PREVIEW_SKETCH') {
        window.dispatchEvent(new CustomEvent(SITE_SKETCH_EVENT, { detail: message.detail }));
      } else if (message?.type === 'SITE_PREVIEW_CREATED') {
        window.dispatchEvent(new CustomEvent(SITE_CREATED_EVENT, { detail: message.detail }));
      }
    };
    // react-native-webview delivers to `document` on Android and to `window` on iOS.
    window.addEventListener('message', onMessage);
    document.addEventListener('message', onMessage);
    // Listening first: the host answers READY with the latest sketch at once.
    postToNativeHost({ type: 'SITE_PREVIEW_READY' });
    return () => {
      window.removeEventListener('message', onMessage);
      document.removeEventListener('message', onMessage);
    };
  }, []);

  return (
    <div className="site-create site-create--embedded">
      <div className="site-create__stage relative flex h-full min-w-0 flex-col items-center bg-surface p-3">
        <DeviceFrame device="phone">
          <CreatePhone
            sketch={sketch}
            firstName={firstName}
            publicOrigin={publicOrigin}
            paused={paused}
            onLoaded={noop}
          />
        </DeviceFrame>
        {!sketch.sketched && !sketch.created && (
          <PauseButton paused={paused} onToggle={() => setPaused((p) => !p)} />
        )}
      </div>
    </div>
  );
}
