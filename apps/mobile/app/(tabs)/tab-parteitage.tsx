import ParteitageScreen from '../(focused)/parteitage/index';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';

/** Parteitage as a tab, when an admin pins it to the bar. */
export default function ParteitageTab() {
  return (
    <ScreenScaffold title="Parteitage">
      <ParteitageScreen />
    </ScreenScaffold>
  );
}
