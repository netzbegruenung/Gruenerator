import {
  ConfirmDialogProvider,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@gruenerator/ui';

import { AdminEmptyState } from '../components/adminUi';
import { EarlyAccessRequests } from '../components/EarlyAccessRequests';
import { FeatureStages } from '../components/FeatureStages';
import { useAdminEarlyAccess } from '../hooks/useAdminEarlyAccess';

/** „Next“ for instance admins: who may use a feature in which country, and who asked for it. */
export default function NextTab() {
  const { data, isError } = useAdminEarlyAccess();

  if (isError && !data) {
    return <AdminEmptyState>Der Vorabzugang konnte nicht geladen werden.</AdminEmptyState>;
  }
  if (!data) return <Skeleton className="h-64 w-full rounded-xl" />;

  const open = data.entries.filter(({ status }) => status === 'requested').length;
  return (
    <ConfirmDialogProvider>
      <Tabs defaultValue="funktionen">
        <TabsList>
          <TabsTrigger value="funktionen">Funktionen</TabsTrigger>
          <TabsTrigger value="anfragen">
            {open > 0 ? `Anfragen (${open} offen)` : 'Anfragen'}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="funktionen">
          <FeatureStages {...data} />
        </TabsContent>
        <TabsContent value="anfragen">
          <EarlyAccessRequests {...data} />
        </TabsContent>
      </Tabs>
    </ConfirmDialogProvider>
  );
}
