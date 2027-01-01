import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { UebersetzerScreen } from '../../components/uebersetzer/UebersetzerScreen';

/** The Übersetzer as a tab, when it is pinned to the bar. */
export default function UebersetzerTab() {
  return (
    <ScreenScaffold title="Übersetzer">
      <UebersetzerScreen />
    </ScreenScaffold>
  );
}
