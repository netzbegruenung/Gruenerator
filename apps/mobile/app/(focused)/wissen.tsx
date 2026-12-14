import { Redirect } from 'expo-router';

import { route } from '../../types/routes';

/**
 * The old Wissen screen. Its notebooks live on Projekte now (12/2026); the
 * monitor widgets wait in `components/wissen/` for a new home.
 * This path stays forever: shipped binaries and links may still open it.
 */
export default function LegacyWissenRoute() {
  return <Redirect href={route('/projekte')} />;
}
