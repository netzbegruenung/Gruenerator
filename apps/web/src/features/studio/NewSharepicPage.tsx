import '../image-studio/canvasHost';
import { CanvasEditorSkeleton } from '@gruenerator/canvas-editor/skeleton';
import { slideLayoutConfigId } from '@gruenerator/contracts/slides';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { Button } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type JSX } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuthStore } from '../../stores/authStore';
import { seedCanvasQuery } from '../image-studio/canvasQuery';
import { OPEN_VORLAGEN_STATE } from '../image-studio/openTabState';

/**
 * `/studio/sharepic/neu` — the Studio's „Neues Sharepic": mints a canvas with
 * one „Leere Seite" (the country's freeform page) and opens it in the editor
 * with the Vorlagen tab open, so the person starts from a Vorlage or blank.
 */
export default function NewSharepicPage(): JSX.Element {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const locale = useAuthStore((s) => s.locale);
  const [error, setError] = useState<string | null>(null);
  // StrictMode runs effects twice; one click, one canvas.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const res = await getContractsClient().canvas.create({
          body: {
            title: 'Neues Sharepic',
            template_type: slideLayoutConfigId(locale === 'de-AT' ? 'de-AT' : 'de-DE'),
            format: 'post-portrait',
            page_count: 1,
          },
        });
        if (res.status !== 201) {
          throw new ApiError(
            res.status,
            `Sharepic konnte nicht erstellt werden (HTTP ${res.status}).`
          );
        }
        seedCanvasQuery(queryClient, res.body);
        void navigate(`/studio/canvas/${res.body.id}`, {
          replace: true,
          state: OPEN_VORLAGEN_STATE,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Das Sharepic ließ sich nicht anlegen.');
      }
    })();
  }, [locale, navigate, queryClient]);

  if (!error) return <CanvasEditorSkeleton />;

  return (
    <div className="mx-auto flex max-w-[28rem] flex-col items-center gap-4 px-md py-16 text-center">
      <p className="text-lg font-semibold text-foreground-heading">Sharepic nicht angelegt</p>
      <p className="text-sm text-foreground">{error}</p>
      <Button variant="brand-outline" size="brand" onClick={() => void navigate('/studio')}>
        Zurück zum Studio
      </Button>
    </div>
  );
}
