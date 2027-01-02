import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { TabStack } from '../../../components/navigation/TabStack';

export default function ProjekteLayout() {
  return <TabStack title="Projekte" pageColor={useNeutralPageColor('eucalyptus')} />;
}
