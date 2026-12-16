import { getContractsClient } from '@gruenerator/shared/api';
import { Button, useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { GenerationProgress } from '../components/common/GenerationProgress';
import { CreateSiteScreen } from '../components/CreateSiteScreen';
import { EditorSkeleton } from '../editor/EditorSkeleton';
import { SiteGenerationError, type SiteGenerationInput } from '../generation/siteGenerationStream';
import { useCreateSite, useSiteList, type GeneratedSiteData } from '../hooks/useSite';
import { useSiteGeneration } from '../hooks/useSiteGeneration';
import { useSiteProjects } from '../hooks/useSiteSharing';
import { useToast } from '../hooks/useToast';
import { useAuth, useSitesPaths } from '../SitesContext';
import { handleApiError, SitesApiError } from '../utils/errorHandler';
import { nameToSubdomain } from '../utils/sanitization';
import { validators } from '../utils/validation';

import { DesignPicker } from './DesignPicker';
import { LiveSitePreview } from './LiveSitePreview';
import { DEFAULT_SITE_DESIGN, type SiteDesign, withSiteDesign } from './siteDesign';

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
  const { generate, cancel, steps, current, isGenerating, isFlyer, draft } = useSiteGeneration();
  const toast = useToast();
  // The retry holds data, not a closure: a closure from the failed render would send that
  // render's address and project, even after the person changed them.
  const [failure, setFailure] = useState<{
    message: string;
    retry:
      | { kind: 'create'; data: GeneratedSiteData }
      | { kind: 'generate'; input: SiteGenerationInput }
      | null;
  } | null>(null);
  useAnnouncement(failure?.message ?? '', 'assertive');

  const [subdomainInput, setSubdomainInput] = useState<string | null>(null);
  const subdomain =
    subdomainInput ??
    suggestHandle(user?.display_name ? nameToSubdomain(user.display_name) : '', ownHandles);
  const contactEmail = user?.email ?? '';
  const [description, setDescription] = useState('');
  const [design, setDesign] = useState<SiteDesign>(DEFAULT_SITE_DESIGN);
  const [photo, setPhoto] = useState('');
  const [projectId, setProjectId] = useState('');
  // Only projects the person administers can own a site (the server checks it again).
  const adminProjects = (useSiteProjects().data ?? []).filter((g) => g.isAdmin);
  // With the personal quota used up only a project site is left, so the personal option goes.
  const { sites, limit } = useSiteList();
  const personalFull =
    (sites ?? []).filter((site) => site.group === null && site.is_creator).length >= limit;
  const groupId = projectId || (personalFull ? (adminProjects[0]?.id ?? '') : '');

  // The generated content goes straight into a new site, and its editor opens.
  // A failed create keeps the content in the retry, so a second click does not regenerate it.
  const createFromGenerated = async (data: GeneratedSiteData) => {
    setFailure(null);
    const handle = subdomain.toLowerCase().replace(/[^a-z0-9-]/g, '');
    try {
      const site = await createSite({
        subdomain: handle,
        site_title: data.site_title,
        tagline: data.tagline,
        contact_email: data.contact_email || contactEmail,
        sections: { ...data.sections, pages: withSiteDesign(data.sections.pages, design) },
        ...(photo ? { profile_image: photo } : {}),
        ...(groupId ? { group_id: groupId } : {}),
      });
      toast.success('Seite erstellt', 'Deine Seite wurde erfolgreich erstellt');
      void navigate(paths.site(site.subdomain), { replace: true, state: routeState });
    } catch (err) {
      console.error('Create failed:', err);
      // A first attempt can have stored the site before failing; then the address is taken
      // by this account, and the editor opens instead.
      if (err instanceof SitesApiError && err.status === 400 && (await isOwnSite(handle))) {
        void navigate(paths.site(handle), { replace: true, state: routeState });
        return;
      }
      handleApiError(err, toast);
      setFailure({
        message: 'Die Seite konnte nicht angelegt werden.',
        retry: { kind: 'create', data },
      });
    }
  };

  const runGeneration = async (input: SiteGenerationInput) => {
    setFailure(null);
    try {
      const result = await generate(input, contactEmail);
      await createFromGenerated(result);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error('Generate failed:', err);
      if (err instanceof SiteGenerationError) {
        setFailure({
          message: err.message,
          retry: err.retryable ? { kind: 'generate', input } : null,
        });
      } else if (!(err instanceof SitesApiError && err.consentRequired)) {
        handleApiError(err, toast);
      }
    }
  };

  const handleGenerate = async () => {
    const subdomainError = validators.subdomain(subdomain);
    if (subdomainError) {
      toast.error('Subdomain ungültig', subdomainError);
      return;
    }

    const descriptionError = validators.description(description);
    if (descriptionError) {
      toast.error('Beschreibung ungültig', descriptionError);
      return;
    }

    const emailError = validators.email(contactEmail);
    if (emailError) {
      toast.error('E-Mail ungültig', emailError);
      return;
    }

    await runGeneration({ description });
  };

  const handleFlyerUpload = async (file: File) => {
    const subdomainError = validators.subdomain(subdomain);
    if (subdomainError) {
      toast.error('Subdomain ungültig', subdomainError);
      return;
    }

    await runGeneration({ file });
  };

  // The page takes over once the name is written: before that its head would read
  // "Hallo, ich bin !". Until then, and while the site is stored without one, the card stays.
  const page = draft?.hero?.heading?.trim() ? draft : null;
  if (isCreating && !page) {
    return <EditorSkeleton label="Seite wird angelegt" />;
  }

  // From then on the page itself shows the progress and stays up while the site is stored, so
  // the editor opens on the page that was just written.
  const busy = isGenerating || isCreating;
  const live = page ? (
    <LiveSitePreview
      draft={page}
      design={design}
      photo={photo}
      contactEmail={contactEmail}
      handle={subdomain}
      locale={user?.locale ?? 'de-DE'}
      steps={steps}
      current={current}
      creating={isCreating}
      onCancel={cancel}
    />
  ) : null;

  // The form stays mounted while a run is going, so its step and inputs survive a cancel.
  return (
    <>
      {busy && (
        <EditorSkeleton
          label={isCreating ? 'Seite wird angelegt' : 'Seite wird generiert'}
          page={live ?? undefined}
        >
          {!live && (
            <GenerationProgress
              message={isFlyer ? 'Flyer wird analysiert …' : 'KI generiert deine Seite …'}
              steps={steps}
              current={current}
              onCancel={cancel}
            />
          )}
        </EditorSkeleton>
      )}
      <div hidden={busy}>
        <CreateSiteScreen
          subdomain={subdomain}
          publicOrigin={publicOrigin}
          onSubdomainChange={setSubdomainInput}
          description={description}
          onDescriptionChange={setDescription}
          onGenerate={handleGenerate}
          onFlyerUpload={handleFlyerUpload}
          onBack={onBack}
          isProcessing={isGenerating || isCreating}
          isGenerating={isGenerating}
          isGeneratingFromFlyer={isGenerating && isFlyer}
          projects={adminProjects}
          projectId={groupId}
          allowPersonal={!personalFull}
          onProjectChange={setProjectId}
          design={
            <DesignPicker
              name={user?.display_name ?? ''}
              locale={user?.locale ?? 'de-DE'}
              design={design}
              onDesignChange={setDesign}
              photo={photo}
              onPhotoChange={setPhoto}
            />
          }
        />
        {failure && (
          <div className="mx-auto max-w-xl p-md text-center">
            <p className="text-foreground mb-sm">{failure.message}</p>
            {failure.retry && (
              <Button
                onClick={() => {
                  const retry = failure.retry;
                  if (retry?.kind === 'create') void createFromGenerated(retry.data);
                  else if (retry?.kind === 'generate') void runGeneration(retry.input);
                }}
              >
                Noch einmal versuchen
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
