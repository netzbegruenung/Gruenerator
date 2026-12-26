import { type CalendarSubscriptionCreate } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation } from '@tanstack/react-query';

import { failure } from '../useMeetings';

/** Whoever calls these says what went wrong. */
const SILENT = { silent: true };

export function useAddSubscription() {
  return useMutation({
    meta: SILENT,
    // The link is a secret: it does not stay in the cache.
    gcTime: 0,
    mutationFn: async (body: CalendarSubscriptionCreate) => {
      const res = await getContractsClient().calendar.subscriptions.create({ body });
      if (res.status !== 201) throw failure(res);
      return res.body;
    },
  });
}

export function useRenameSubscription(id: string) {
  return useMutation({
    meta: SILENT,
    mutationFn: async (name: string) => {
      const res = await getContractsClient().calendar.subscriptions.rename({
        params: { id },
        body: { name },
      });
      if (res.status !== 200) throw failure(res);
    },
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
