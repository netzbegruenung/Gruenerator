import { AppsNewsletterSection } from '../components/AppsNewsletterSection';
import {
  BriefingSection,
  MEDIA_GRID,
  MEDIA_TOOLS,
  MarketplaceSection,
  ToolCardsSection,
} from '../components/ArbeitenSections';
import { InfoTilesSection } from '../components/InfoTilesSection';
import { StudioSection } from '../components/StudioSection';
// "Grünerators Favoriten" (externe Dienste) sind vorerst ausgeblendet — zum
// Reaktivieren `FavoritesSection` aus `../components/ToolsSection` importieren
// und als eigenen Abschnitt einblenden.

/** Everything under „Zuletzt": its own chunk, so the composer never waits for it. */
const ArbeitenBelowFold = () => (
  <>
    <ToolCardsSection
      title="Mehr Produktivität mit dem Grünerator"
      tools={MEDIA_TOOLS}
      gridClassName={MEDIA_GRID}
    />
    <AppsNewsletterSection />
    <StudioSection />
    <BriefingSection />
    <MarketplaceSection />
    <InfoTilesSection />
  </>
);

export default ArbeitenBelowFold;
