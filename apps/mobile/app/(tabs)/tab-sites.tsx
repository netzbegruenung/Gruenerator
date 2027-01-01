import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { SitesScreen } from '../../components/sites/SitesScreen';

/** Sites as a tab, when an admin pins it to the bar. */
export default function SitesTab() {
  return (
    <ScreenScaffold title="Websites">
      <SitesScreen />
    </ScreenScaffold>
  );
}
