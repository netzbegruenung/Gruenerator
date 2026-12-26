/** The caption look as a row of tiles; a pick is saved at once as a new version. */
import {
  type VideoAiCaptionTemplate,
  type VideoAiProjectDto,
  VIDEO_AI_CAPTION_LOOKS,
  videoAiCaptionTemplateSchema,
} from '@gruenerator/contracts';
import { useMutation } from '@tanstack/react-query';
import { useId } from 'react';
import { toast } from 'sonner';

import { useProjectStore } from './useProjectStore';
import { applyOps } from './videoAiApi';

const CAPTION_TEMPLATES = videoAiCaptionTemplateSchema.options;

export function CaptionLookPicker({ project }: { project: VideoAiProjectDto }) {
  const id = useId();
  const { scope, store, baseVersion } = useProjectStore(project);
  const set = useMutation({
    scope,
    mutationFn: (template: VideoAiCaptionTemplate) =>
      applyOps(project.id, {
        baseVersion: baseVersion(),
        ops: [{ kind: 'set_captions', enabled: true, template }],
      }),
    onSuccess: store,
    onError: (error: Error) => toast.error(error.message),
  });
  const captions = project.edl?.captions;
  const current = set.isPending ? set.variables : (captions?.template ?? null);
  return (
    <fieldset className="space-y-xs" aria-busy={set.isPending}>
      <legend className="text-sm font-medium text-foreground-heading">Untertitel-Vorlage</legend>
      <div className="grid grid-cols-4 gap-xs">
        {CAPTION_TEMPLATES.map((template) => {
          const look = VIDEO_AI_CAPTION_LOOKS[template];
          return (
            <label
              key={template}
              className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-grey-200 p-xs text-xs has-[:checked]:border-primary-600 has-[:checked]:ring-2 has-[:checked]:ring-primary-600 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 dark:border-grey-700"
            >
              <input
                type="radio"
                name={`${id}-captions`}
                className="sr-only"
                checked={captions?.enabled !== false && template === current}
                onChange={() => {
                  if (!set.isPending) set.mutate(template);
                }}
              />
              <span
                aria-hidden
                className="flex h-10 w-full items-center justify-center rounded bg-grey-700 text-[11px] font-bold leading-none text-white"
              >
                <span
                  className="rounded-sm px-1 py-0.5"
                  style={{
                    background: look.bar ?? 'transparent',
                    textShadow: look.shadow ? '0 1px 2px rgba(0,0,0,.7)' : 'none',
                  }}
                >
                  Das{' '}
                  <span
                    className="rounded-sm px-0.5"
                    style={{
                      color: look.highlight,
                      background: look.highlightBackground ?? 'transparent',
                    }}
                  >
                    Wort
                  </span>
                </span>
              </span>
              <span>{look.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
