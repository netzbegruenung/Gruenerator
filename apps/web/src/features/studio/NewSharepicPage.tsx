import '../image-studio/canvasHost';
import { CanvasEditorSkeleton } from '@gruenerator/canvas-editor/skeleton';
import { sharepicFormatSchema, wideFormatIdSchema } from '@gruenerator/contracts';
import { slideLayoutConfigId } from '@gruenerator/contracts/slides';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  isStudioCanvasFormat,
  newDesignTitle,
  type StudioCanvasFormat,
} from '@gruenerator/shared/studio';
import { Button } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type JSX } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { hasNativeEditorBar } from '../../hooks/useNativeEditorBar';
import { useAuthStore } from '../../stores/authStore';
import { createSlideDeck } from '../docs/createSlideDeck';
import { seedCanvasQuery } from '../image-studio/canvasQuery';
import { OPEN_VORLAGEN_STATE } from '../image-studio/openTabState';

/**
 * `/studio/sharepic/neu[?format=…]` — a new design from the Studio's format
 * strip: mints a canvas with one „Leere Seite" (the country's freeform page) in
 * the asked size, 4:5 without one. A sharepic size opens with the Vorlagen tab,
 * so the person starts from a Vorlage or blank; a wide web format starts from
 * its starter design (`composeBanner`); a presentation is the slide deck
 * `/office` creates. Print is not started here.
 */
export default function NewSharepicPage(): JSX.Element {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const locale = useAuthStore((s) => s.locale);
  const requested = useSearchParams()[0].get('format');
  const format: StudioCanvasFormat | null =
    requested === null ? 'post-portrait' : isStudioCanvasFormat(requested) ? requested : null;
  // In the app's web viewer there is no Studio page to go back to: close instead.
  const back = useHostAwareBack('/workplace');
  const [failure, setFailure] = useState<string | null>(null);
  const error = format === null ? 'Dieses Format gibt es im Workplace nicht.' : failure;
  // StrictMode runs effects twice; one click, one canvas.
  const started = useRef(false);

  useEffect(() => {
    if (format === null || started.current) return;
    started.current = true;
    void (async () => {
      try {
        if (format === 'slide-16-9') {
          const deck = await createSlideDeck(locale);
          seedCanvasQuery(queryClient, deck);
          void navigate(`/studio/canvas/${deck.id}`, { replace: true });
          return;
        }
        const brandLocale = locale === 'de-AT' ? 'de-AT' : 'de-DE';
        const templateType = slideLayoutConfigId(brandLocale);
        const wide = wideFormatIdSchema.safeParse(format);
        let starter: Record<string, unknown> | null = null;
        if (wide.success) {
          // Composing measures text in the brand fonts, so it runs here in the browser.
          const { composeBanner, ensureFontsReady } =
            await import('@gruenerator/canvas-editor/composer');
          await ensureFontsReady();
          const [state] = composeBanner(wide.data, brandLocale).slides;
          starter = { ...state, pages: [{ id: 'seed-0', configId: templateType, state }] };
        }
        const res = await getContractsClient().canvas.create({
          body: {
            title: newDesignTitle(format),
            template_type: templateType,
            format,
            page_count: 1,
            ...(starter && { initial_state: starter }),
          },
        });
        if (res.status !== 201) {
          throw new ApiError(
            res.status,
            `Design konnte nicht erstellt werden (HTTP ${res.status}).`
          );
        }
        seedCanvasQuery(queryClient, res.body);
        void navigate(`/studio/canvas/${res.body.id}`, {
          replace: true,
          // Only the sharepic sizes have Vorlagen to start from.
          ...(sharepicFormatSchema.safeParse(format).success && { state: OPEN_VORLAGEN_STATE }),
        });
      } catch (err) {
        setFailure(err instanceof Error ? err.message : 'Das Design ließ sich nicht anlegen.');
      }
    })();
  }, [format, locale, navigate, queryClient]);

  if (!error) return <CanvasEditorSkeleton topBar={!hasNativeEditorBar()} />;

  return (
    <div className="mx-auto flex max-w-[28rem] flex-col items-center gap-4 px-md py-16 text-center">
      <p className="text-lg font-semibold text-foreground-heading">Design nicht angelegt</p>
      <p className="text-sm text-foreground">{error}</p>
      <Button variant="brand-outline" size="brand" onClick={back}>
        Zurück zum Workplace
      </Button>
    </div>
  );
}
