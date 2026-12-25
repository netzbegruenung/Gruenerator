import { useLocation } from 'react-router-dom';

import { useCanSeeAdminTools } from '../../../config/adminToolsGate';

/** There the recording shows itself. Signed out, that page only asks to sign in. */
export function useIsRecordDialogOpen(): boolean {
  const canRecord = useCanSeeAdminTools();
  const { pathname, search } = useLocation();
  return canRecord && pathname === '/meetings' && new URLSearchParams(search).has('aufnehmen');
}
