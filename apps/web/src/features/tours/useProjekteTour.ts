import { useSetUserDefault, useUserDefault } from '../user-defaults/userDefaultsQueries';

import { useTourAutostart } from './useTourAutostart';

/**
 * Shows the project tour once per person. The other tours remember that per
 * browser; this one announces a rebuild, so the account remembers it and a
 * second device stays quiet.
 */
export function useProjekteTour(ready: boolean): void {
  const { value, isLoaded } = useUserDefault('popups', 'projekteTour');
  const save = useSetUserDefault<'popups', 'projekteTour'>();
  useTourAutostart(
    'projekte',
    ready && isLoaded && value !== true,
    () => {
      void import('./projekteTour').then((m) => {
        m.startProjekteTour();
        save.mutate({ generator: 'popups', key: 'projekteTour', value: true });
      });
    },
    { smallScreens: true }
  );
}
