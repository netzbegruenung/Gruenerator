import '../features/image-studio/canvasHost';
import { ensureFontsReady } from '@gruenerator/canvas-editor';
import {
  canvasRenderJobSchema,
  type CanvasRenderJob,
  type CanvasRenderPageResult,
} from '@gruenerator/contracts';
import { useEffect, useState } from 'react';

import {
  composeCreatorSharepic,
  sharepicPhotoSrc,
} from '../features/image-studio/freitext/composeForRender';
import { renderSharepicToImage } from '../features/image-studio/renderSharepicToImage';

/**
 * The sharepic renderer of the server (`services/canvas-render`).
 *
 * The service opens this page in a headless Chromium and calls
 * `window.__renderHost.render(job)`; the pixels come from the same code as
 * every chat card and editor export, so a mailed sharepic is the one the
 * person saw. Sibling of `/mobile-render`, which does the same for the app.
 *
 * Public on purpose: the page loads nothing of its own. The images a job
 * names load with the rights of the person it renders for, through a token the
 * service attaches to those requests (`CANVAS_RENDER_ASSET_HEADER`).
 *
 * Strict where the chat is lenient: a missing font or an image that did not
 * load is an error, because nobody looks at the picture before it is sent.
 */

interface RenderHost {
  /** Resolves once the brand fonts are loaded; rejects with the faces that failed. */
  ready: Promise<void>;
  render: (job: unknown) => Promise<CanvasRenderPageResult>;
}

declare global {
  interface Window {
    __renderHost?: RenderHost;
  }
}

async function loadFonts(): Promise<void> {
  await ensureFontsReady();
  const failed = Array.from(document.fonts)
    .filter((face) => face.status === 'error')
    .map((face) => `${face.family} ${face.weight} ${face.style}`);
  if (failed.length > 0) throw new Error(`fonts failed to load: ${failed.join(', ')}`);
}

async function renderJob(job: CanvasRenderJob): Promise<string[]> {
  const strict = { quality: 'full', strict: true } as const;
  if (job.kind === 'creator') {
    const composed = await composeCreatorSharepic(
      job.props.creatorSpec,
      job.props.attributions,
      sharepicPhotoSrc(job.props.photos ?? [])
    );
    const images: string[] = [];
    for (const [index, slide] of composed.slides.entries()) {
      const image = await renderSharepicToImage(composed.templateType, slide, {
        ...strict,
        formatId: composed.format,
      });
      if (image === null) throw new Error(`slide ${index + 1} did not render`);
      images.push(image);
    }
    return images;
  }
  const images: string[] = [];
  for (const [index, page] of job.pages.entries()) {
    const image = await renderSharepicToImage(page.configId, page.state, {
      ...strict,
      ...(job.formatId ? { formatId: job.formatId } : {}),
    });
    if (image === null) throw new Error(`page ${index + 1} did not render`);
    images.push(image);
  }
  return images;
}

/** One job at a time: each render mounts a whole Konva stage. */
let queue: Promise<unknown> = Promise.resolve();

function render(raw: unknown): Promise<CanvasRenderPageResult> {
  const run = async (): Promise<CanvasRenderPageResult> => {
    const job = canvasRenderJobSchema.safeParse(raw);
    if (!job.success) return { error: `invalid job: ${job.error.message}` };
    try {
      return { images: await renderJob(job.data) };
    } catch (error: unknown) {
      return { error: error instanceof Error ? error.message : 'unknown render failure' };
    }
  };
  const result = queue.then(run, run);
  queue = result;
  return result;
}

export default function RenderHostPage() {
  // Only for the human who opens this URL and wonders what it is.
  const [status, setStatus] = useState('Sharepic-Renderer startet …');

  useEffect(() => {
    const ready = loadFonts();
    window.__renderHost = { ready, render };
    ready.then(
      () => setStatus('Sharepic-Renderer bereit.'),
      (error: unknown) => setStatus(error instanceof Error ? error.message : 'Start fehlgeschlagen')
    );
    return () => {
      delete window.__renderHost;
    };
  }, []);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        fontFamily: 'sans-serif',
        fontSize: 13,
        opacity: 0.5,
      }}
    >
      {status}
    </div>
  );
}
