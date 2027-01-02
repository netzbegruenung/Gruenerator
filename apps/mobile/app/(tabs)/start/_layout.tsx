import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { TabStack } from '../../../components/navigation/TabStack';

export default function StartLayout() {
  return <TabStack title="" pageColor={useNeutralPageColor('white')} hasBackdrop />;
}
