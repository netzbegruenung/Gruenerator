import { useLocation } from 'react-router-dom';

import { useMayUseTool } from '../../../config/adminToolsGate';
import { RECORDING_PATH } from '../paths';

/** There the recording shows itself. Signed out, that page only asks to sign in. */
export function useIsOnRecordingPage(): boolean {
  const canRecord = useMayUseTool('meetings');
  const { pathname } = useLocation();
  return canRecord && pathname === RECORDING_PATH;
}
