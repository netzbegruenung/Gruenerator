import { warnBeforeLeaving } from '@gruenerator/shared/utils/leaveWarning';
import { useEffect } from 'react';

export function useLeaveWarning(active: boolean): void {
  useEffect(() => (active ? warnBeforeLeaving() : undefined), [active]);
}
