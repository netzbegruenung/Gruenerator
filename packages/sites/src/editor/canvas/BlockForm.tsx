import { siteBlocksOf, type SiteBlockType } from '@gruenerator/contracts';
import { type ReactNode } from 'react';

import { AboutSectionEditor } from '../../components/editor/sections/AboutSectionEditor';
import { ActionsSectionEditor } from '../../components/editor/sections/ActionsSectionEditor';
import { CalloutSectionEditor } from '../../components/editor/sections/CalloutSectionEditor';
import { ChatSectionEditor } from '../../components/editor/sections/ChatSectionEditor';
import { ContactSectionEditor } from '../../components/editor/sections/ContactSectionEditor';
import { FaqSectionEditor } from '../../components/editor/sections/FaqSectionEditor';
import { HeroImageSectionEditor } from '../../components/editor/sections/HeroImageSectionEditor';
import { HeroSectionEditor } from '../../components/editor/sections/HeroSectionEditor';
import { HighlightsSectionEditor } from '../../components/editor/sections/HighlightsSectionEditor';
import { MilestonesSectionEditor } from '../../components/editor/sections/MilestonesSectionEditor';
import { PostsSectionEditor } from '../../components/editor/sections/PostsSectionEditor';
import { SocialFeedSectionEditor } from '../../components/editor/sections/SocialFeedSectionEditor';
import { ThemesSectionEditor } from '../../components/editor/sections/ThemesSectionEditor';
import { useDraft } from '../../draft/SiteDraftContext';
import { useDraftFormat } from '../../draft/useDraftFormat';

import { BlockBackgroundField } from './BlockBackgroundField';
import { BlockHeadingBarField } from './BlockHeadingBarField';
import { BlockLayoutField } from './BlockLayoutField';
import { PhotoOrColorBackgroundField } from './PhotoOrColorBackgroundField';
import { bannerImage, contactImage } from './targets';

/** Blocks whose every field is text on the page: nothing to set in the form but bar and background. */
const NoFields = () => null;

const FORMS: Record<SiteBlockType, (props: { blockId: string }) => ReactNode> = {
  hero: HeroSectionEditor,
  about: AboutSectionEditor,
  text: NoFields,
  quote: NoFields,
  callout: CalloutSectionEditor,
  highlights: HighlightsSectionEditor,
  faq: FaqSectionEditor,
  milestones: MilestonesSectionEditor,
  heroImage: HeroImageSectionEditor,
  themes: ThemesSectionEditor,
  actions: ActionsSectionEditor,
  posts: PostsSectionEditor,
  chat: ChatSectionEditor,
  socialFeed: SocialFeedSectionEditor,
  contact: ContactSectionEditor,
};

/**
 * The form of one block, without a frame: everything about it that is not text on the page
 * (links, networks, Instagram, card details, layout, the bar under its heading, its background). The element panel and the sidebar
 * both host it.
 */
export function BlockForm({ blockId }: { blockId: string }) {
  const type = useDraft(
    (d) => siteBlocksOf(d.pages).find((block) => block.id === blockId)?.type ?? null
  );
  const isForm = useDraftFormat() !== null;
  if (!type) return null;
  const Form = FORMS[type];
  // A link page or business card has its own look: no layout, bar or background to choose.
  if (isForm) return <Form blockId={blockId} />;
  return (
    <>
      <Form blockId={blockId} />
      <BlockLayoutField blockId={blockId} />
      <BlockHeadingBarField blockId={blockId} />
      {/* Photo blocks (contact, Hero-Bild) group photo and colour in one background control. */}
      {type === 'contact' || type === 'heroImage' ? (
        <PhotoOrColorBackgroundField
          blockId={blockId}
          target={type === 'contact' ? contactImage(blockId) : bannerImage(blockId)}
          placeholder={type === 'contact' ? 'Kontakt-Hintergrund' : 'Bild'}
        />
      ) : (
        <BlockBackgroundField blockId={blockId} />
      )}
    </>
  );
}
