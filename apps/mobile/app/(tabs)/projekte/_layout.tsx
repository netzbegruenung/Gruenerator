import { TabStack } from '../../../components/navigation/TabStack';
import { useProjectSurface } from '../../../components/projekte/projectSurface';

export default function ProjekteLayout() {
  return <TabStack title="Projekte" pageColor={useProjectSurface().page} />;
}
