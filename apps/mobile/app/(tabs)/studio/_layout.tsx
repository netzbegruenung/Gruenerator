import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { TabStack } from '../../../components/navigation/TabStack';

export default function WorkplaceLayout() {
  return <TabStack title="Workplace" pageColor={useNeutralPageColor('green')} />;
}
