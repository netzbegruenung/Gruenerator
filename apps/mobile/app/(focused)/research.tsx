import { Redirect } from 'expo-router';

import { route } from '../../types/routes';

/**
 * The old Websuche screen. Research went to Wissen (#4025), and Wissen's notebooks
 * to Projekte (12/2026).
 * This path stays forever: shipped binaries and links may still open it.
 */
export default function LegacyResearchRoute() {
  return <Redirect href={route('/projekte')} />;
}
