/**
 * The page previews on the chat's sites cards. The chat package does not import the page renderer,
 * so the web hands it in; both load only when a card draws them.
 */
import { CreatedSitePreviewContext, SiteFormPreviewContext } from '@gruenerator/chat';
import { lazy, Suspense, type ComponentProps, type ReactNode } from 'react';

import ErrorBoundary from '../../components/ErrorBoundary';
import { useAuthStore } from '../../stores/authStore';

import type { SupportedLocale } from '@gruenerator/contracts';

const FormProposalPreview = lazy(() =>
  import('@gruenerator/sites').then((m) => ({ default: m.FormProposalPreview }))
);
const CreatedSitePreview = lazy(() =>
  import('@gruenerator/sites').then((m) => ({ default: m.CreatedSitePreview }))
);

const useLocale = (): SupportedLocale =>
  useAuthStore((s) => (s.user?.locale === 'de-AT' ? 'de-AT' : 'de-DE'));

function ProposalSlot(props: Omit<ComponentProps<typeof FormProposalPreview>, 'locale'>) {
  const locale = useLocale();
  // A preview that fails to load leaves the card with its names and buttons.
  return (
    <ErrorBoundary fallback={<></>}>
      <Suspense
        fallback={
          <div className="aspect-[390/844] w-full rounded-2xl bg-grey-100 dark:bg-grey-800" />
        }
      >
        <FormProposalPreview {...props} locale={locale} />
      </Suspense>
    </ErrorBoundary>
  );
}

function CreatedSlot({ handle }: { handle: string }) {
  const locale = useLocale();
  return (
    <ErrorBoundary fallback={<></>}>
      <Suspense fallback={null}>
        <CreatedSitePreview handle={handle} locale={locale} />
      </Suspense>
    </ErrorBoundary>
  );
}

export function SitePreviewSlots({ children }: { children: ReactNode }) {
  return (
    <SiteFormPreviewContext.Provider value={ProposalSlot}>
      <CreatedSitePreviewContext.Provider value={CreatedSlot}>
        {children}
      </CreatedSitePreviewContext.Provider>
    </SiteFormPreviewContext.Provider>
  );
}
