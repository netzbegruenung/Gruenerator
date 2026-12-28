import {
  checkSiteHandle,
  type SiteContentDraft,
  type SiteDesign,
  type SiteGenerationStep,
  withSiteDesign,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMediaUpload } from '@gruenerator/shared/media-library';
import { AIPromptInput, Button, useAnnouncement } from '@gruenerator/ui';
import { useVoxtralDictation } from '@gruenerator/voice';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FiArrowRight, FiPaperclip, FiSquare } from 'react-icons/fi';
import { useLocation, useNavigate } from 'react-router-dom';

import '../styles/components/create-chat.css';

import { SiteGenerationError, type SiteGenerationInput } from '../generation/siteGenerationStream';
import { useCreateSite, useSiteList, type GeneratedSiteData } from '../hooks/useSite';
import { useSiteGeneration } from '../hooks/useSiteGeneration';
import { useSiteProjects } from '../hooks/useSiteSharing';
import { useToast } from '../hooks/useToast';
import { useAuth, useSitesPaths } from '../SitesContext';
import { handleApiError, SitesApiError } from '../utils/errorHandler';
import { nameToSubdomain } from '../utils/sanitization';
import { validators } from '../utils/validation';

import { BuildPlan, buildPlan } from './BuildPlan';
import { CreatedSite, PauseButton, prefersReducedMotion } from './CreatePhone';
import { DEVICE_LABELS, DeviceFrame, type PreviewDevice } from './DeviceFrame';
import { LiveSitePreview, SCROLL_MS } from './LiveSitePreview';
import { PixelGame } from './PixelGame';
import { DRAFT_SECTIONS, insertedDraft, sampleDraft, useRevealPace } from './revealDraft';

const HANDLE_MAX = 30;
/** Tries before the address is left to the server to refuse. */
const HANDLE_TRIES = 20;

/** Every new Website starts like this; header, blog and the rest change in the editor. */
const DESIGN: SiteDesign = { heroLayout: 'vollbild', blog: 'none' };

/** What the person gave: their words or a PDF, and maybe a photo for the top of the page. */
interface CreateInput {
  description: string;
  file: File | null;
  photo: string;
}

function withSuffix(base: string, n: number): string {
  if (n < 2) return base;
  const suffix = `-${n}`;
  return `${base.slice(0, HANDLE_MAX - suffix.length)}${suffix}`;
}

async function isFree(handle: string): Promise<boolean> {
  if (!checkSiteHandle(handle).ok) return false;
  try {
    const res = await getContractsClient().sites.checkSubdomain({ query: { subdomain: handle } });
    return res.status !== 200 || res.body.available;
  } catch {
    // Unreachable check: creating the site checks again and says so.
    return true;
  }
}

/**
 * The first free address from the name (`anna`, `anna-2`, …), past the account's own ones.
 * The address can be changed in the editor; nobody is asked for it here.
 */
async function pickHandle(base: string, own: readonly string[]): Promise<string> {
  for (let n = 1; n <= HANDLE_TRIES; n++) {
    const candidate = withSuffix(base, n);
    if (!own.includes(candidate) && (await isFree(candidate))) return candidate;
  }
  return base;
}

async function isOwnSite(handle: string): Promise<boolean> {
  try {
    const res = await getContractsClient().sites.getSiteByHandle({ params: { handle } });
    return res.status === 200;
  } catch {
    return false;
  }
}

/** What the build plan says aloud, from how far the draft has come. */
function statusLine(s: {
  draft: SiteContentDraft | null;
  current: SiteGenerationStep | null;
  creating: boolean;
  flyer: boolean;
}): string {
  if (s.creating) return 'Ich lege deine Seite an.';
  if (s.current === 'images') return 'Ich suche passende Bilder aus.';
  const d = s.draft;
  if (d?.themes || d?.actions) return 'Ich stelle deine Themen vor.';
  if (d?.about) return 'Ich schreibe über dich.';
  if (d?.hero?.heading?.trim()) return 'Ich gestalte den Einstieg.';
  if (s.flyer) return 'Ich lese deinen Flyer.';
  return 'Ich richte deine Seite ein.';
}

/** Sentence starts the pills add to the text; the person finishes them. */
const STARTERS = [
  { label: 'Name', text: 'Ich bin ' },
  { label: 'Wahlkreis', text: 'Ich kandidiere in ' },
  { label: 'Themen', text: 'Mir geht es um ' },
  { label: 'Über mich', text: 'Beruflich bin ich ' },
] as const;

/** The editor's lazy parts, fetched while the page is written so it opens without a wait. */
function preloadEditor() {
  void import('../inline/InlineRichTextEditor');
  void import('../components/editor/common/RichTextEditor');
  void import('../components/editor/common/ClaimEditor');
}

/** Folds its content away (height and opacity) when `open` is false. */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className="site-create__collapse" data-open={open} inert={!open}>
      <div className="min-h-0">{children}</div>
    </div>
  );
}

/** One picture of the phone; the layers cross-fade, the visible one takes the pointer. */
function Layer({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <div className="site-create__layer" data-on={on} inert={!on}>
      {children}
    </div>
  );
}

const SWITCH_DEVICES: readonly PreviewDevice[] = ['phone', 'tablet', 'desktop'];

/**
 * `/sites/erstellen`, on the web and in the app's WebView. Three states, each fading into the
 * next: empty (the phone plays a game; a click into the text turns it into an empty page that
 * takes on the name as it is typed), building (the plan beside the page as it is written) and
 * done (the stored Website on a device of choice, one button to the editor). What the model
 * cannot fill from the input it fills with sample text; address, header, blog and everything
 * else change in the editor. The editor's parts load while the page is written.
 */
export function CreateFlow({
  ownHandles = [],
}: {
  /** The account's own addresses, so the new one does not repeat them. */
  ownHandles?: readonly string[];
}) {
  const { user } = useAuth();
  const { createSite, isCreating, publicOrigin } = useCreateSite();
  const navigate = useNavigate();
  const routeState: unknown = useLocation().state;
  const paths = useSitesPaths();
  const { generate, cancel, current, isFlyer, draft } = useSiteGeneration();
  const toast = useToast();
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState('');
  const [paused, setPaused] = useState(prefersReducedMotion);
  /** The input of the run in progress; null while nothing runs. */
  const [running, setRunning] = useState<CreateInput | null>(null);
  /** The stored Website's address; set, the page shows it and the way to the editor. */
  const [created, setCreated] = useState<string | null>(null);
  const [createdShown, setCreatedShown] = useState(false);
  // The done page shows the site on the screen it is looked at: a desktop is tiny on a phone.
  const [device, setDevice] = useState<PreviewDevice>(() =>
    typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches
      ? 'desktop'
      : 'phone'
  );
  // The retry holds data, not a closure: a closure from the failed render would send that
  // render's input.
  const [failure, setFailure] = useState<{
    message: string;
    retry:
      | { kind: 'create'; data: GeneratedSiteData; input: CreateInput }
      | { kind: 'generate'; input: CreateInput }
      | null;
  } | null>(null);
  useAnnouncement(failure?.message ?? '', 'assertive');
  const fileInput = useRef<HTMLInputElement>(null);
  const prompt = useRef<HTMLDivElement>(null);
  const { upload, isUploading } = useMediaUpload({
    onSuccess: (result) => setPhoto(`/api/share/${result.shareToken}/preview`),
  });

  const firstName = user?.display_name?.trim().split(/\s+/)[0] ?? null;
  const contactEmail = user?.email ?? '';
  // Only projects the person administers can own a site (the server checks it again). With the
  // personal quota used up, the site goes to the first of them.
  const projects = useSiteProjects().data;
  const adminProjects = (projects ?? []).filter((g) => g.isAdmin);
  const { sites, limit } = useSiteList();
  const personalFull =
    (sites ?? []).filter((site) => site.group === null && site.is_creator).length >= limit;
  // Said before the input is sent: the server would refuse only after the whole generation.
  const limitReached = personalFull && projects !== undefined && adminProjects.length === 0;
  const groupId = personalFull ? (adminProjects[0]?.id ?? '') : '';

  const openEditor = () => {
    if (!created) return;
    const state = typeof routeState === 'object' && routeState !== null ? routeState : {};
    void navigate(paths.site(created), {
      replace: true,
      state,
      viewTransition: !prefersReducedMotion(),
    });
  };

  // The generated content goes straight into a new site. A failed create keeps the content in
  // the retry, so a second try does not regenerate it.
  const createFromGenerated = async (data: GeneratedSiteData, input: CreateInput) => {
    setFailure(null);
    const base =
      (user?.display_name ? nameToSubdomain(user.display_name) : '') ||
      nameToSubdomain(data.site_title) ||
      'website';
    const handle = await pickHandle(base, ownHandles);
    try {
      const site = await createSite({
        subdomain: handle,
        site_title: data.site_title,
        tagline: data.tagline,
        contact_email: data.contact_email || contactEmail,
        sections: { ...data.sections, pages: withSiteDesign(data.sections.pages, DESIGN) },
        ...(input.photo ? { profile_image: input.photo } : {}),
        ...(groupId ? { group_id: groupId } : {}),
      });
      setCreated(site.subdomain);
    } catch (err) {
      console.error('Create failed:', err);
      // A first attempt can have stored the site before failing; then the address is taken
      // by this account, and the site is there.
      if (err instanceof SitesApiError && err.status === 400 && (await isOwnSite(handle))) {
        setCreated(handle);
        return;
      }
      handleApiError(err, toast);
      setFailure({
        message: 'Die Seite konnte nicht angelegt werden.',
        retry: { kind: 'create', data, input },
      });
    }
  };

  const run = async (input: CreateInput) => {
    setFailure(null);
    setRunning(input);
    preloadEditor();
    const email = validators.email(contactEmail);
    if (email) {
      setFailure({ message: email, retry: null });
      return;
    }
    const request: SiteGenerationInput = input.file
      ? { file: input.file }
      : { description: input.description };
    try {
      const result = await generate(request, contactEmail);
      await createFromGenerated(result, input);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error('Generate failed:', err);
      if (err instanceof SiteGenerationError) {
        setFailure({
          message: err.message,
          retry: err.retryable ? { kind: 'generate', input } : null,
        });
      } else {
        if (!(err instanceof SitesApiError && err.consentRequired)) handleApiError(err, toast);
        setFailure({
          message: 'Die Seite konnte nicht erstellt werden.',
          retry: { kind: 'generate', input },
        });
      }
    }
  };

  const retry = () => {
    const r = failure?.retry;
    if (r?.kind === 'create') void createFromGenerated(r.data, r.input);
    else if (r?.kind === 'generate') void run(r.input);
  };

  /** Back to the empty state; the text stays for another try. */
  const stop = () => {
    cancel();
    setRunning(null);
    setFailure(null);
  };

  const attach = async (picked: File) => {
    if (picked.type === 'application/pdf') setFile(picked);
    else if (picked.type.startsWith('image/')) await upload(picked);
  };

  const addStarter = (start: string) => {
    setText((t) => (t.trim() ? `${t.trimEnd()} ${start}` : start));
    // After the render with the new text: the caret goes to its end.
    requestAnimationFrame(() => {
      const field = prompt.current?.querySelector('textarea');
      if (!field) return;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    });
  };

  // Once the person has been in the input (text, pills, attach), the sample page stays: the game
  // does not come back when they click elsewhere.
  useEffect(() => {
    const el = prompt.current;
    if (!el) return;
    const onIn = () => setTouched(true);
    el.addEventListener('focusin', onIn);
    return () => el.removeEventListener('focusin', onIn);
  }, []);

  // The live page first eases back to the top, so the stored site fades in over the same view.
  const handover = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (handover.current) clearTimeout(handover.current);
    },
    []
  );
  const onCreatedShown = useCallback(() => {
    handover.current = setTimeout(() => setCreatedShown(true), SCROLL_MS);
  }, []);

  const busy = running !== null && failure === null && created === null;
  const description = text.trim();
  const canSubmit = !limitReached && !busy && !isUploading && (description !== '' || file !== null);
  const submit = () => {
    if (canSubmit) void run({ description, file, photo });
  };

  // The text is written once the images step runs or the site is being stored; the run is
  // complete once every picture is chosen.
  const textDone = current === 'images' || isCreating || created !== null;
  const complete = isCreating || created !== null;
  const { inserted, caughtUp } = useRevealPace(draft, {
    textDone,
    complete,
    active: running !== null,
  });
  // Done only once every block is on the page.
  const phase: 'empty' | 'build' | 'view' =
    created && caughtUp ? 'view' : running ? 'build' : 'empty';
  const sketching = phase === 'empty' && (touched || description !== '' || file !== null);
  const showGame = phase === 'empty' && !sketching;
  const page =
    phase === 'empty'
      ? sampleDraft(user?.display_name ?? null)
      : insertedDraft(draft, caughtUp ? DRAFT_SECTIONS.length : inserted);
  const pageHandle = nameToSubdomain(page.hero?.heading ?? '');
  // Plan and status follow the page, not the model: a block counts once it is on the page.
  const status =
    running !== null && failure === null && phase === 'build'
      ? statusLine({
          draft: page,
          current: caughtUp ? current : null,
          creating: isCreating && caughtUp,
          flyer: isFlyer,
        })
      : '';
  useAnnouncement(status, 'polite');
  useAnnouncement(phase === 'view' ? 'Deine Website ist da.' : '', 'polite');
  const plan = buildPlan({ draft: page, current: caughtUp ? current : null, finished: caughtUp });

  return (
    <div className="site-create h-full" data-phase={phase}>
      <div className="site-create__split flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        <div className="site-create__stage relative order-1 flex min-h-[200px] w-full flex-1 flex-col items-center gap-4 rounded-3xl bg-surface p-3 sm:p-4 lg:order-2 lg:min-h-0 lg:p-8">
          {phase !== 'empty' && (
            <div className="site-create__in flex w-full flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-2">
                <h1
                  key={phase}
                  className="site-create__title site-create__in m-0 text-2xl sm:text-4xl"
                >
                  {phase === 'view' ? 'Deine Website ist da.' : 'Deine Website entsteht.'}
                </h1>
                {phase === 'build' &&
                  (failure ? (
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <p className="m-0 text-foreground">{failure.message}</p>
                      {failure.retry && (
                        <button
                          type="button"
                          className="site-create__quiet underline"
                          onClick={retry}
                        >
                          Noch einmal versuchen
                        </button>
                      )}
                      <button type="button" className="site-create__quiet underline" onClick={stop}>
                        Text ändern
                      </button>
                    </div>
                  ) : (
                    <BuildPlan parts={plan} />
                  ))}
              </div>
              {phase === 'view' ? (
                // The controls come in only once the site is done.
                <div className="site-create__in flex flex-wrap items-center gap-3">
                  <div className="site-create__devices" role="group" aria-label="Ansicht">
                    {SWITCH_DEVICES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={device === d}
                        onClick={() => setDevice(d)}
                      >
                        {DEVICE_LABELS[d]}
                      </button>
                    ))}
                  </div>
                  <Button variant="brand" size="brand-md" onClick={openEditor}>
                    Im Editor bearbeiten
                    <FiArrowRight aria-hidden="true" />
                  </Button>
                </div>
              ) : (
                busy &&
                !isCreating && (
                  <button
                    type="button"
                    className="site-create__stop"
                    aria-label="Abbrechen"
                    onClick={stop}
                  >
                    <FiSquare className="size-3.5" aria-hidden="true" />
                  </button>
                )
              )}
            </div>
          )}
          <DeviceFrame
            device={phase === 'empty' ? 'phone' : device}
            address={`${(publicOrigin ?? 'https://grsites.de').replace(/^https?:\/\//, '')}/${created ?? pageHandle}`}
          >
            <div className="relative h-full w-full">
              <Layer on={showGame}>
                {phase === 'empty' && (
                  <PixelGame paused={paused || !showGame} firstName={firstName} />
                )}
              </Layer>
              <Layer on={sketching || (phase !== 'empty' && !(createdShown && phase === 'view'))}>
                <LiveSitePreview
                  draft={page}
                  design={DESIGN}
                  photo={running?.photo ?? photo}
                  contactEmail={contactEmail}
                  handle={pageHandle}
                  locale={user?.locale ?? 'de-DE'}
                  // Done: back to the top, where the stored site then fades in.
                  inserted={phase === 'empty' ? null : phase === 'view' ? 0 : inserted}
                />
              </Layer>
              <Layer on={createdShown && phase === 'view'}>
                {created && phase === 'view' && (
                  <CreatedSite handle={created} onLoaded={onCreatedShown} />
                )}
              </Layer>
            </div>
          </DeviceFrame>
          {showGame && <PauseButton paused={paused} onToggle={() => setPaused((p) => !p)} />}
        </div>
        <div className="site-create__side order-2 flex min-w-0 flex-shrink-0 flex-col lg:order-1 lg:my-auto">
          <Collapse open={phase === 'empty'}>
            <div className="flex flex-col gap-4 lg:gap-6">
              <h1 className="site-create__title m-0 text-3xl sm:text-5xl">
                {firstName ? `Bauen wir deine Website, ${firstName}.` : 'Bauen wir deine Website.'}
              </h1>
              <Collapse open={phase === 'empty'}>
                <p className="m-0 max-w-[440px] text-base leading-relaxed text-pretty text-foreground-muted">
                  Ein paar Sätze über dich reichen. Was fehlt, füllen wir mit Mustertext, den du im
                  Editor ersetzt.
                </p>
              </Collapse>
              <Collapse open={phase === 'empty'}>
                <div ref={prompt} className="flex flex-col gap-3">
                  {limitReached && (
                    <p role="status" className="m-0 text-sm text-foreground">
                      Du hast die Höchstzahl an Websites erreicht. Lösche eine, um eine neue
                      anzulegen.
                    </p>
                  )}
                  <AIPromptInput
                    rows={6}
                    className="max-w-none"
                    ariaLabel="Über dich"
                    value={text}
                    onChange={setText}
                    onSubmit={submit}
                    canSubmit={canSubmit}
                    isLoading={busy}
                    disabled={phase !== 'empty' || limitReached}
                    placeholder="Ich bin … und kandidiere in … Mir geht es vor allem um …"
                    useDictation={useVoxtralDictation}
                    toolbar={
                      <>
                        <button
                          type="button"
                          className="site-create__pill"
                          onClick={() => fileInput.current?.click()}
                          disabled={isUploading}
                        >
                          <FiPaperclip className="size-4" aria-hidden="true" />
                          Datei anhängen
                        </button>
                        <input
                          ref={fileInput}
                          type="file"
                          hidden
                          accept="image/*,.pdf,application/pdf"
                          onChange={(e) => {
                            const picked = e.target.files?.[0];
                            e.target.value = '';
                            if (picked) void attach(picked);
                          }}
                        />
                      </>
                    }
                    footer={
                      file || photo || isUploading ? (
                        <p className="m-0 text-sm">
                          {file
                            ? `Die Seite entsteht aus ${file.name}.`
                            : isUploading
                              ? 'Foto wird hochgeladen …'
                              : 'Foto angehängt.'}
                          {(file || photo) && (
                            <button
                              type="button"
                              className="site-create__quiet ml-2 underline"
                              onClick={() => {
                                setFile(null);
                                setPhoto('');
                              }}
                            >
                              Entfernen
                            </button>
                          )}
                        </p>
                      ) : null
                    }
                  />
                  <div className="flex flex-wrap gap-2" aria-label="Satzanfänge">
                    {STARTERS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        className="site-create__pill"
                        onClick={() => addStarter(s.text)}
                      >
                        + {s.label}
                      </button>
                    ))}
                  </div>
                  {/* On narrow screens the round arrow in the field is easy to miss. */}
                  <Button
                    variant="brand"
                    size="brand-md"
                    className="mt-1 w-full justify-center lg:hidden"
                    disabled={!canSubmit}
                    onClick={submit}
                  >
                    Website erstellen
                  </Button>
                </div>
              </Collapse>
            </div>
          </Collapse>
        </div>
      </div>
    </div>
  );
}
