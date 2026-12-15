import { type SiteContentDraft, type SiteGenerationStep } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { SiteGenerationError, type SiteGenerationInput } from '../generation/siteGenerationStream';
import { useCreateSite, useSiteList, type GeneratedSiteData } from '../hooks/useSite';
import { useSiteGeneration } from '../hooks/useSiteGeneration';
import { useSiteProjects } from '../hooks/useSiteSharing';
import { useToast } from '../hooks/useToast';
import { useAuth, useSitesPaths } from '../SitesContext';
import { handleApiError, SitesApiError } from '../utils/errorHandler';
import { nameToSubdomain } from '../utils/sanitization';
import { validators } from '../utils/validation';

import { CreateChat, type CreateChoices, type CreateRun } from './CreateChat';
import { LiveSitePreview } from './LiveSitePreview';
import { withSiteDesign } from './siteDesign';

const HANDLE_MAX = 30;

/** The name-based suggestion, counted past the account's own addresses (`anna`, `anna-2`, …). */
function suggestHandle(base: string, own: readonly string[]): string {
  if (!base || !own.includes(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, HANDLE_MAX - suffix.length)}${suffix}`;
    if (!own.includes(candidate)) return candidate;
  }
}

async function isOwnSite(handle: string): Promise<boolean> {
  try {
    const res = await getContractsClient().sites.getSiteByHandle({ params: { handle } });
    return res.status === 200;
  } catch {
    return false;
  }
}

/** What the conversation says while the page is written, from how far the draft has come. */
function statusLine(s: {
  draft: SiteContentDraft | null;
  current: SiteGenerationStep | null;
  creating: boolean;
  flyer: boolean;
  blog: boolean;
}): string {
  if (s.creating) return s.blog ? 'Ich bereite deinen Blog vor.' : 'Ich lege deine Seite an.';
  if (s.current === 'images') return 'Ich suche passende Bilder aus.';
  const d = s.draft;
  if (d?.themes || d?.actions) return 'Ich stelle deine Themen vor.';
  if (d?.about) return 'Ich schreibe über dich.';
  if (d?.hero?.heading?.trim()) return 'Ich gestalte den Einstieg.';
  if (s.flyer) return 'Ich lese deinen Flyer.';
  return 'Ich richte deine Seite ein.';
}

/** The frame before the page has a name: grey bars where header and top will be. */
function PageSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-full flex-col gap-[3%] bg-[#E6EBE8] p-[5%]">
      <div className="h-[6%] w-1/3 bg-[#D0DAD4] motion-safe:animate-pulse" />
      <div className="mt-[8%] h-[7%] w-3/5 bg-[#D9E1DC] motion-safe:animate-pulse" />
      <div className="h-[7%] w-2/5 bg-[#D9E1DC] motion-safe:animate-pulse" />
    </div>
  );
}

export function CreateFlow({
  onBack,
  ownHandles = [],
}: {
  onBack?: () => void;
  /** The account's own addresses, so the suggested one is not already taken by itself. */
  ownHandles?: readonly string[];
}) {
  const { user } = useAuth();
  const { publicOrigin, createSite, isCreating } = useCreateSite();
  const navigate = useNavigate();
  const routeState: unknown = useLocation().state;
  const paths = useSitesPaths();
  const { generate, cancel, current, isGenerating, isFlyer, draft } = useSiteGeneration();
  const toast = useToast();
  // The retry holds data, not a closure: a closure from the failed render would send that
  // render's choices.
  const [failure, setFailure] = useState<{
    message: string;
    retry:
      | { kind: 'create'; data: GeneratedSiteData; choices: CreateChoices }
      | { kind: 'generate'; choices: CreateChoices }
      | null;
  } | null>(null);
  useAnnouncement(failure?.message ?? '', 'assertive');
  const [running, setRunning] = useState<CreateChoices | null>(null);
  /** The address of the stored site; the conversation then offers the editor. */
  const [created, setCreated] = useState<string | null>(null);

  const suggestedHandle = suggestHandle(
    user?.display_name ? nameToSubdomain(user.display_name) : '',
    ownHandles
  );
  const contactEmail = user?.email ?? '';
  // Only projects the person administers can own a site (the server checks it again).
  const adminProjects = (useSiteProjects().data ?? []).filter((g) => g.isAdmin);
  // With the personal quota used up only a project site is left, so the personal option goes.
  const { sites, limit } = useSiteList();
  const personalFull =
    (sites ?? []).filter((site) => site.group === null && site.is_creator).length >= limit;

  const editorState = (extra: Record<string, unknown> = {}) => ({
    ...(typeof routeState === 'object' && routeState !== null ? routeState : {}),
    ...extra,
  });

  // The generated content goes straight into a new site. A failed create keeps the content in
  // the retry, so a second click does not regenerate it.
  const createFromGenerated = async (data: GeneratedSiteData, choices: CreateChoices) => {
    setFailure(null);
    const handle = choices.handle.toLowerCase().replace(/[^a-z0-9-]/g, '');
    try {
      const site = await createSite({
        subdomain: handle,
        site_title: data.site_title,
        tagline: data.tagline,
        contact_email: data.contact_email || contactEmail,
        sections: { ...data.sections, pages: withSiteDesign(data.sections.pages, choices.design) },
        ...(choices.photo ? { profile_image: choices.photo } : {}),
        ...(choices.groupId ? { group_id: choices.groupId } : {}),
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
        retry: { kind: 'create', data, choices },
      });
    }
  };

  const runGeneration = async (choices: CreateChoices) => {
    setFailure(null);
    setRunning(choices);
    const email = validators.email(contactEmail);
    if (email) {
      setFailure({ message: email, retry: null });
      return;
    }
    const input: SiteGenerationInput = choices.file
      ? { file: choices.file }
      : { description: choices.description };
    try {
      const result = await generate(input, contactEmail);
      await createFromGenerated(result, choices);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error('Generate failed:', err);
      if (err instanceof SiteGenerationError) {
        setFailure({
          message: err.message,
          retry: err.retryable ? { kind: 'generate', choices } : null,
        });
      } else {
        if (!(err instanceof SitesApiError && err.consentRequired)) handleApiError(err, toast);
        setFailure({
          message: 'Die Seite konnte nicht erstellt werden.',
          retry: { kind: 'generate', choices },
        });
      }
    }
  };

  const retry = () => {
    const r = failure?.retry;
    if (r?.kind === 'create') void createFromGenerated(r.data, r.choices);
    else if (r?.kind === 'generate') void runGeneration(r.choices);
  };

  const run: CreateRun = created
    ? { state: 'done' }
    : failure
      ? { state: 'failed', message: failure.message, canRetry: failure.retry !== null }
      : isGenerating || isCreating
        ? {
            state: 'running',
            label: statusLine({
              draft,
              current,
              creating: isCreating,
              flyer: isFlyer,
              blog: (running?.design.blog ?? 'none') !== 'none',
            }),
            canCancel: !isCreating,
          }
        : { state: 'idle' };

  // The page appears once its name is written: before that its head would read "Hallo, ich bin !".
  const page = draft?.hero?.heading?.trim() ? draft : null;
  const preview =
    page && running ? (
      <LiveSitePreview
        draft={page}
        design={running.design}
        photo={running.photo}
        contactEmail={contactEmail}
        handle={created ?? running.handle}
        locale={user?.locale ?? 'de-DE'}
      />
    ) : (
      <PageSkeleton />
    );

  return (
    <CreateChat
      suggestedHandle={suggestedHandle}
      publicOrigin={publicOrigin}
      projects={adminProjects}
      allowPersonal={!personalFull}
      run={run}
      preview={preview}
      onCreate={(choices) => void runGeneration(choices)}
      onCancel={() => {
        cancel();
        setRunning(null);
      }}
      onRetry={retry}
      onOpenEditor={() => {
        if (created) void navigate(paths.site(created), { replace: true, state: editorState() });
      }}
      onChangeRequest={(message) => {
        if (created) {
          void navigate(paths.site(created), {
            replace: true,
            state: editorState({ chatMessage: message }),
          });
        }
      }}
      onBack={onBack}
    />
  );
}
