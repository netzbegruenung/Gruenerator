import { defaultPostsFrom, newFormatSite } from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@gruenerator/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { pickHandle } from '../create/pickHandle';
import { useCreateSite, useSiteList } from '../hooks/useSite';
import { useToast } from '../hooks/useToast';
import { ScaledSitePreview } from '../preview/ScaledSitePreview';
import { useAuth, useSitesPaths } from '../SitesContext';
import { handleApiError } from '../utils/errorHandler';
import { nameToSubdomain } from '../utils/sanitization';

import { formatGroups, type FormatDesign, type FormatPreview } from './formatSamples';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 760 };

/** One preview with its caption. Each is a page of its own, so it is drawn when it comes near. */
function Preview({ preview }: { preview: FormatPreview }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: '300px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const aspect = preview.desktop ? 'aspect-[1280/760]' : 'aspect-[390/844]';
  const page = (
    <div
      ref={box}
      className={cn(
        'w-full overflow-hidden bg-grey-100 shadow-md ring-1 ring-black/10 dark:bg-grey-800 dark:ring-white/15',
        aspect,
        preview.desktop ? 'max-w-[40rem] rounded-xl' : 'rounded-3xl'
      )}
    >
      {near && (
        <ScaledSitePreview
          snapshot={preview.snapshot}
          aspectClassName={cn(aspect, 'rounded-none')}
          viewport={preview.desktop ? DESKTOP : PHONE}
          {...(preview.posts ? { latestPosts: preview.posts } : {})}
          {...(preview.turned ? { turned: true } : {})}
        />
      )}
    </div>
  );

  return (
    <li
      className={cn(
        'm-0 flex min-w-0 list-none flex-col gap-2.5',
        // Takes what the phones leave of the row.
        preview.desktop && 'col-span-full @5xl:col-start-(--desktop-start) @5xl:-col-end-1'
      )}
    >
      {preview.desktop ? (
        <div className="flex flex-1 items-center justify-center rounded-3xl bg-background-alt p-4 @2xl:p-6">
          {page}
        </div>
      ) : (
        page
      )}
      <span className="text-base text-foreground">{preview.label}</span>
    </li>
  );
}

/**
 * `/sites/erstellen/formate`: the designs of the link pages and business cards, each with real
 * pages as previews. „Verwenden“ creates one from the person's profile and opens it in the
 * editor; `?art=links|karten` shows one kind.
 */
export function FormatOverviewPage() {
  const { user } = useAuth();
  const { sites } = useSiteList();
  const { createSite } = useCreateSite();
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const locale = user?.locale ?? 'de-DE';
  const groups = useMemo(() => formatGroups(locale), [locale]);
  const shown = groups.find((group) => group.id === params.get('art'))?.id ?? 'alle';
  const [creating, setCreating] = useState(false);
  // State follows a render later; the second click of a double click comes before.
  const busy = useRef(false);

  const use = async ({ format: chosen }: FormatDesign) => {
    if (busy.current || !sites) return;
    busy.current = true;
    setCreating(true);
    const isLinks = chosen.kind === 'links';
    const postsFrom = isLinks && chosen.design !== 'kacheln' ? defaultPostsFrom(sites) : undefined;
    const format = isLinks && postsFrom ? { ...chosen, postsFrom } : chosen;
    const name = user?.display_name?.trim() || 'Dein Name';
    try {
      const subdomain = await pickHandle(
        nameToSubdomain(name) || 'seite',
        sites.map((site) => site.subdomain),
        isLinks ? 'links' : 'karte'
      );
      const site = await createSite({
        subdomain,
        site_title: name,
        contact_email: user?.email ?? '',
        ...newFormatSite(format, {}, () => crypto.randomUUID()),
      });
      void navigate(paths.site(site.subdomain));
    } catch (err) {
      console.error('Create failed:', err);
      handleApiError(err, toast);
      busy.current = false;
      setCreating(false);
    }
  };

  return (
    <div className="flex w-full justify-center px-[clamp(1rem,4vw,3.5rem)] pt-[clamp(1.5rem,4vw,3rem)] pb-20 max-md:pt-14">
      <Tabs
        value={shown}
        onValueChange={(art) => setParams(art === 'alle' ? {} : { art }, { replace: true })}
        className="flex w-full max-w-[83rem] min-w-0 flex-col gap-12"
      >
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <h1 className="m-0 text-[clamp(1.75rem,4vw,3rem)] leading-tight font-bold text-balance text-foreground-heading">
            Linktrees und Visitenkarten
          </h1>
          <TabsList aria-label="Art">
            <TabsTrigger value="alle">Alle</TabsTrigger>
            {groups.map((group) => (
              <TabsTrigger key={group.id} value={group.id}>
                {group.tab}
              </TabsTrigger>
            ))}
          </TabsList>
        </header>
        <p role="status" className="sr-only">
          {creating ? 'Seite wird angelegt' : ''}
        </p>
        <TabsContent value={shown} className="flex flex-col gap-14">
          {groups
            .filter((group) => shown === 'alle' || group.id === shown)
            .map((group) => (
              <section
                key={group.id}
                aria-labelledby={`formate-${group.id}`}
                className="flex flex-col gap-10"
              >
                <h2
                  id={`formate-${group.id}`}
                  className="m-0 text-3xl leading-tight font-bold text-foreground-heading"
                >
                  {group.title}
                </h2>
                {group.designs.map((design) => (
                  <div
                    key={design.useLabel}
                    className="@container flex flex-col gap-5"
                    style={{ '--desktop-start': design.previews.length } as React.CSSProperties}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                      <div>
                        <h3 className="m-0 text-2xl leading-tight font-bold text-foreground">
                          {design.name}
                        </h3>
                        <p className="mt-1 mb-0 text-base text-grey-600 dark:text-grey-400">
                          {design.description}
                        </p>
                      </div>
                      <Button
                        variant="brand"
                        size="brand"
                        aria-label={design.useLabel}
                        disabled={creating || !sites}
                        onClick={() => void use(design)}
                      >
                        Verwenden
                      </Button>
                    </div>
                    <ul className="m-0 grid grid-cols-2 gap-5 p-0 @2xl:grid-cols-4 @5xl:grid-cols-6">
                      {design.previews.map((preview) => (
                        <Preview key={preview.label} preview={preview} />
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
