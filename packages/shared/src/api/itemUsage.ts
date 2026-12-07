import { type itemUsageTypeSchema } from '@gruenerator/contracts';
import { type z } from 'zod';

import { type UsageMap } from '../utils/usageRanking.js';

import { getContractsClient } from './contractsClient.js';

export type ItemUsageType = z.infer<typeof itemUsageTypeSchema>;

/** Ein Cache-Eintrag je Art, geteilt von Web, App und Chat-Paket. */
export const itemUsageKey = (type: ItemUsageType) => ['item-usage', type] as const;

/** Nutzung je Eintrag als `{ itemId → { useCount, lastUsedAt } }`, bereit für `rankByUsage`. */
export async function fetchItemUsage(type: ItemUsageType): Promise<UsageMap> {
  const res = await getContractsClient().itemUsage.getUsage({ query: { type } });
  if (res.status !== 200) return {};
  const map: Record<string, { useCount: number; lastUsedAt: string | Date }> = {};
  for (const item of res.body.items) {
    map[item.item_id] = { useCount: item.use_count, lastUsedAt: item.last_used_at };
  }
  return map;
}
