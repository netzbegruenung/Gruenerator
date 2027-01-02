import { Button } from '@gruenerator/ui';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import NotFound from '../../components/pages/NotFound';
import { useCanSeeAdminTools } from '../../config/adminToolsGate';

import { NEXT_FEATURES } from './nextFeatures';
import NextView, { NextScene } from './NextView';
import { useEarlyAccess, useRequestEarlyAccess } from './useEarlyAccess';

function NextPage() {
  const { data: own, isError, refetch } = useEarlyAccess();
  const { mutateAsync } = useRequestEarlyAccess();

  if (!own) {
    return (
      <NextScene>
        {isError && (
          <div className="next-foot">
            <p role="alert" className="next-error">
              Dein Vorabzugang konnte nicht geladen werden.
            </p>
            <Button
              variant="brand"
              size="brand"
              className="next-submit"
              onClick={() => void refetch()}
            >
              Nochmal versuchen
            </Button>
          </div>
        )}
      </NextScene>
    );
  }

  const withStatus = (status: 'requested' | 'granted') =>
    own.entries.filter((entry) => entry.status === status).map(({ feature }) => feature);
  return (
    <NextView
      features={NEXT_FEATURES.filter(({ id }) => own.offered.includes(id))}
      requested={withStatus('requested')}
      granted={withStatus('granted')}
      onRequest={async (features) => void (await mutateAsync(features))}
    />
  );
}

/** Admins only for now. Who was unlocked before keeps the features, not this page. */
function AdminNextPage() {
  return useCanSeeAdminTools() ? <NextPage /> : <NotFound />;
}

export default withAuthRequired(AdminNextPage, { title: 'Next' });
