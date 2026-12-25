import { Redirect } from 'expo-router';

import { route } from '../../types/routes';

/**
 * The old Scanner screen, removed 12/2026. Text from photos and PDFs is read in
 * the chat and the Übersetzer now.
 * This path stays forever: shipped binaries and links may still open it.
 */
export default function LegacyScannerRoute() {
  return <Redirect href={route('/tools')} />;
}
