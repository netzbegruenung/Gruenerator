import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { TabStack } from '../../../components/navigation/TabStack';

export default function TermineLayout() {
  return <TabStack title="Termine" pageColor={useNeutralPageColor('eucalyptus')} />;
}
