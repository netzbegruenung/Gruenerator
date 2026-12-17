import {
  checkSiteHandle,
  type SiteContentDraft,
  type SiteDesign,
  type SiteGenerationStep,
  withSiteDesign,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMediaUpload } from '@gruenerator/shared/media-library';
import { AIPromptInput, useAnnouncement } from '@gruenerator/ui';
import { useVoxtralDictation } from '@gruenerator/voice';
import { useRef, useState } from 'react';
import { FiPaperclip } from 'react-icons/fi';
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

import { PauseButton, prefersReducedMotion } from './CreatePhone';
import { DeviceFrame } from './DeviceFrame';
import { LiveSitePreview } from './LiveSitePreview';
import { PixelGame } from './PixelGame';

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

/** What stands under the phone while the page is written, from how far the draft has come. */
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

/**
 * `/sites/erstellen`: the phone plays a game until the person says who they are; then the page
 * is written straight away and grows in the phone. What the model cannot fill from the input
 * it fills with sample text; address, header, blog and everything else change in the editor,
 * which opens as soon as the site is stored.
 */
export function CreateFlow({
  ownHandles = [],
}: {
  /** The account's own addresses, so the new one does not repeat them. */
  ownHandles?: readonly string[];
}) {
  const { user } = useAuth();
  const { createSite, isCreating } = useCreateSite();
  const navigate = useNavigate();
  const routeState: unknown = useLocation().state;
  const paths = useSitesPaths();
  const { generate, cancel, current, isFlyer, draft } = useSiteGeneration();
  const toast = useToast();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState('');
  const [paused, setPaused] = useState(prefersReducedMotion);
  /** The input of the run in progress; null while nothing runs. */
  const [running, setRunning] = useState<CreateInput | null>(null);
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
  const { upload, isUploading } = useMediaUpload({
    onSuccess: (result) => setPhoto(`/api/share/${result.shareToken}/preview`),
  });

  const firstName = user?.display_name?.trim().split(/\s+/)[0] ?? null;
  const contactEmail = user?.email ?? '';
  // Only projects the person administers can own a site (the server checks it again). With the
  // personal quota used up, the site goes to the first of them.
  const adminProjects = (useSiteProjects().data ?? []).filter((g) => g.isAdmin);
  const { sites, limit } = useSiteList();
  const personalFull =
    (sites ?? []).filter((site) => site.group === null && site.is_creator).length >= limit;
  const groupId = personalFull ? (adminProjects[0]?.id ?? '') : '';

  const openEditor = (handle: string) => {
    const state = typeof routeState === 'object' && routeState !== null ? routeState : {};
    void navigate(paths.site(handle), { replace: true, state });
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
      openEditor(site.subdomain);
    } catch (err) {
      console.error('Create failed:', err);
      // A first attempt can have stored the site before failing; then the address is taken
      // by this account, and the site is there.
      if (err instanceof SitesApiError && err.status === 400 && (await isOwnSite(handle))) {
        openEditor(handle);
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

  const stop = () => {
    cancel();
    setRunning(null);
    setFailure(null);
  };

  const attach = async (picked: File) => {
    if (picked.type === 'application/pdf') setFile(picked);
    else if (picked.type.startsWith('image/')) await upload(picked);
  };

  const busy = running !== null && failure === null;
  const description = text.trim();
  const canSubmit = !busy && !isUploading && (description !== '' || file !== null);
  const submit = () => {
    if (canSubmit) void run({ description, file, photo });
  };

  // The page appears once its name is written: before that its head would read "Hallo, ich bin !".
  const page = draft?.hero?.heading?.trim() ? draft : null;
  const status = failure
    ? failure.message
    : busy
      ? statusLine({ draft, current, creating: isCreating, flyer: isFlyer })
      : null;

  return (
    <div className="site-create h-full">
      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row lg:gap-8">
        <div className="site-create__stage relative order-1 flex min-h-[200px] w-full flex-1 flex-col items-center rounded-3xl bg-surface p-3 sm:p-4 lg:order-2 lg:min-h-0 lg:p-8">
          <DeviceFrame device="phone">
            {page && running ? (
              <LiveSitePreview
                draft={page}
                design={DESIGN}
                photo={running.photo}
                contactEmail={contactEmail}
                handle={nameToSubdomain(page.hero?.heading ?? '')}
                locale={user?.locale ?? 'de-DE'}
              />
            ) : (
              <PixelGame paused={paused} firstName={firstName} />
            )}
          </DeviceFrame>
          {!page && <PauseButton paused={paused} onToggle={() => setPaused((p) => !p)} />}
        </div>
        <div className="order-2 flex min-w-0 flex-shrink-0 flex-col gap-4 lg:order-1 lg:my-auto lg:w-[min(560px,45%)] lg:gap-6">
          <div className="flex flex-col gap-2 sm:gap-4">
            <h1 className="m-0 font-['Raleway','PT_Sans',sans-serif] text-3xl leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-5xl">
              {firstName ? `Bauen wir deine Website, ${firstName}.` : 'Bauen wir deine Website.'}
            </h1>
            <p className="m-0 max-w-[440px] text-base leading-relaxed text-pretty text-foreground-muted">
              Ein paar Sätze über dich reichen. Was fehlt, füllen wir mit Mustertext, den du im
              Editor ersetzt.
            </p>
          </div>
          {status && (
            <div
              className="site-create__in flex flex-wrap items-center gap-3 text-sm"
              aria-live="polite"
            >
              <p className="m-0 text-foreground">{status}</p>
              {busy && !isCreating && (
                <button type="button" className="site-create__quiet underline" onClick={stop}>
                  Abbrechen
                </button>
              )}
              {failure?.retry && (
                <button type="button" className="site-create__quiet underline" onClick={retry}>
                  Noch einmal versuchen
                </button>
              )}
            </div>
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
            disabled={busy}
            placeholder="Wer bist du, wofür kandidierst du und was ist dir wichtig? Stichpunkte reichen."
            useDictation={useVoxtralDictation}
            toolbar={
              <>
                <button
                  type="button"
                  className="site-create__clip"
                  aria-label="Foto oder PDF anhängen"
                  onClick={() => fileInput.current?.click()}
                  disabled={busy || isUploading}
                >
                  <FiPaperclip className="size-[18px]" aria-hidden="true" />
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
                  {(file || photo) && !busy && (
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
        </div>
      </div>
    </div>
  );
}
