import { type CalendarSubscriptionCreate } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { failure, messageOf, SILENT } from '../useMeetings';

/**
 * A dialog says itself why it was refused. Closed while saving, that is a toast; what belongs
 * to a success goes into the mutation’s own options, which outlive the dialog too.
 */
export function useToastAfterClose() {
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  return (error: Error) => {
    if (!isOpen.current) toast.error(messageOf(error));
  };
}

export function useAddSubscription(onAdded: () => void) {
  return useMutation({
    meta: SILENT,
    // The link is a secret: it does not stay in the cache.
    gcTime: 0,
    mutationFn: async (body: CalendarSubscriptionCreate) => {
      const res = await getContractsClient().calendar.subscriptions.create({ body });
      if (res.status !== 201) throw failure(res);
      return res.body;
    },
    onSuccess: () => onAdded(),
    onError: useToastAfterClose(),
  });
}

export function useRenameSubscription(id: string, onRenamed: (name: string) => void) {
  return useMutation({
    meta: SILENT,
    mutationFn: async (name: string) => {
      const res = await getContractsClient().calendar.subscriptions.rename({
        params: { id },
        body: { name },
      });
      if (res.status !== 200) throw failure(res);
    },
    onSuccess: (_, name) => onRenamed(name),
    onError: useToastAfterClose(),
  });
}

export function useRemoveSubscription() {
  return useMutation({
    meta: SILENT,
    mutationFn: async (id: string) => {
      const res = await getContractsClient().calendar.subscriptions.remove({ params: { id } });
      // Already gone is what the person wanted.
      if (res.status !== 200 && res.status !== 404) throw failure(res);
    },
  });
}
