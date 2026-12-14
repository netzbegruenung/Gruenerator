import { parseMarketplaceParams } from '@gruenerator/shared/marketplace';

import { MarketplaceScreen } from '../../components/marketplace/MarketplaceScreen';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';

/** The Marktplatz as a tab, when it is pinned to the bar. Links open `/marktplatz`. */
export default function MarketplaceTab() {
  return (
    <ScreenScaffold title="Marktplatz">
      <MarketplaceScreen initialFilters={parseMarketplaceParams({})} />
    </ScreenScaffold>
  );
}
