import { type StudioAssetItem } from '@gruenerator/contracts';
import { Button } from '@gruenerator/ui';
import { type JSX } from 'react';
import { PiArrowLeft } from 'react-icons/pi';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useHostAwareBack } from '../../../hooks/useHostAwareBack';
import { hasNativeEditorBar } from '../../../hooks/useNativeEditorBar';
import { ToolBackLink } from '../../studio-tools/components/ToolUi';
import { profilbildAssetHref } from '../../studio-tools/utils/galleryAsset';

import { StickerCreator, type StickerCreatorReturn } from './StickerCreator';

import { isEmbedded } from '@/utils/platform';

const GALLERY_PATH = '/studio/sticker';

const parseReturn = (raw: string | null): StickerCreatorReturn =>
  raw === 'profilbild' || raw === 'canvas' ? raw : null;

const StickerCreatorPage = (): JSX.Element => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = parseReturn(params.get('return'));
  const embedded = isEmbedded();
  const back = useHostAwareBack(GALLERY_PATH);

  return (
    <StickerCreator
      className="h-dvh"
      heading={
        // In the app's WebView the native bar carries the title.
        embedded ? null : (
          <h1 className="m-0 shrink-0 text-[22px] font-semibold text-foreground-heading md:text-2xl">
            Sticker erstellen
          </h1>
        )
      }
      description="Foto freistellen, PNG übernehmen oder Text-Badge gestalten"
      headerStart={
        returnTo === 'profilbild' ? (
          <ToolBackLink to="/studio/profilbild" label="Zurück zum Profilbild" />
        ) : embedded ? (
          // App binaries without the native editor bar: the page's own way out.
          hasNativeEditorBar() ? null : (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Schließen"
              title="Schließen"
              onClick={back}
            >
              <PiArrowLeft aria-hidden="true" className="size-5" />
            </Button>
          )
        ) : (
          // The web gallery would lead out of the pinned page in the app.
          <ToolBackLink to={GALLERY_PATH} label="Zurück zur Galerie" />
        )
      }
      returnTo={returnTo}
      nativeBarTitle="Sticker erstellen"
      {...(returnTo === 'profilbild'
        ? {
            onCreated: (item: StudioAssetItem) =>
              void navigate(profilbildAssetHref(item), { replace: true }),
          }
        : {})}
    />
  );
};

export default StickerCreatorPage;
