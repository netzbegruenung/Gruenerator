import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { Routes as RouterRoutes } from 'react-router-dom';

import { monitoringReady } from './monitoring';

/**
 * `<Routes>` that also names pageload and navigation transactions by route
 * template (`/notebook/:slug`) once the monitoring SDK has loaded. The reporter
 * renders nothing and sits next to the routes, so its arrival does not remount
 * the page.
 */
export function Routes({ children }: { children: ReactNode }) {
  const [names, setNames] = useState<{ Reporter: ComponentType<{ children: ReactNode }> } | null>(
    null
  );

  useEffect(() => {
    let mounted = true;
    void monitoringReady.then((client) => {
      if (mounted) setNames({ Reporter: client.RouteNameReporter });
    });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <>
      <RouterRoutes>{children}</RouterRoutes>
      {names && <names.Reporter>{children}</names.Reporter>}
    </>
  );
}
