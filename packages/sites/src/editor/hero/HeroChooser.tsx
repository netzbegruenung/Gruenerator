import {
  claimText,
  isPhotoHeroLayout,
  siteBlocksOf,
  type SiteHeroLayout,
} from '@gruenerator/contracts';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@gruenerator/ui';
import { useState } from 'react';

import { ImageUpload } from '../../components/editor/common/ImageUpload';
import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';

import { HeroLayoutPicker } from './HeroLayoutPicker';

/** What the chosen layout still needs: a photo first, then a claim (without one the photo layouts
 * show the greeting and look alike). */
function layoutHint(layout: SiteHeroLayout, hasPhoto: boolean, hasClaim: boolean): string {
  if (!isPhotoHeroLayout(layout)) return 'Wähle eine Variante.';
  if (!hasPhoto) return 'Lade ein Foto hoch, damit es den Kopf der Seite füllt.';
  if (!hasClaim) return 'Vollbild und Karte zeigen deinen Spruch. Schreib ihn danach im Profil.';
  return 'Wähle eine Variante.';
}

/**
 * Right after a site is created: how the top of the page looks, shown with the person's own
 * name, claim and photo. „Später“ keeps the portrait; the choice stays in the hero panel.
 */
export function HeroChooser({ open, onClose }: { open: boolean; onClose: () => void }) {
  const hero = useDraft((d) => siteBlocksOf(d.pages).find((block) => block.type === 'hero'));
  const photo = useDraft((d) => d.profile_image);
  const hasClaim = hero?.type === 'hero' && claimText(hero.claim) !== '';
  const { setField, setBlockField } = useDraftActions();
  const [layout, setLayout] = useState<SiteHeroLayout>(
    hero?.type === 'hero' ? (hero.layout ?? 'portrait') : 'portrait'
  );

  const take = () => {
    if (hero) setBlockField(hero.id, 'hero', { layout });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogTitle>Wie soll deine Seite oben aussehen?</DialogTitle>
        <DialogDescription>
          Du kannst das jederzeit im Profil ändern.
          {photo === '' && ' Vollbild und Karte wirken am besten mit einem Foto.'}
        </DialogDescription>
        <div className="flex items-center gap-4">
          <div className="w-24 shrink-0">
            <ImageUpload
              value={photo}
              onChange={(url) => setField('profile_image', url)}
              placeholder="Foto"
              size="fill"
            />
          </div>
          <p id="hero-chooser-layouts" className="m-0 text-sm text-grey-600 dark:text-grey-400">
            {layoutHint(layout, photo !== '', hasClaim)}
          </p>
        </div>
        <HeroLayoutPicker
          value={layout}
          onChange={setLayout}
          labelledBy="hero-chooser-layouts"
          large
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Später
          </Button>
          <Button onClick={take}>Übernehmen</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
