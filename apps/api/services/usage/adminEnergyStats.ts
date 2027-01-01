/**
 * Energy per chat turn, for the instance-admin view (schemas/adminEnergy.ts).
 *
 * The transparency page divides by model calls. A chat turn runs several calls,
 * so that figure is not the one anyone compares with a „query" elsewhere. This
 * divides the chat feature's footprint by the messages people typed.
 *
 * The footprint per row is the central estimate of platformUsageStats.ts: a
 * provider's measured value where it reported one, the token estimate for the
 * remainder. No suppression: the view is admin-only and returns sums over the
 * whole instance, never a person.
 */
import {
  type AdminEnergyDay,
  type GetAdminEnergyResponseDto,
  type UsageFeature,
  usageFeatureSchema,
} from '@gruenerator/contracts';
import { gte, sql } from 'drizzle-orm';

import { userUsageDaily } from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';

import {
  estimateFootprint,
  estimateImageFootprint,
  unmeasuredRemainder,
} from './energyFootprint.js';

const WMS_PER_WH = 3_600_000;
const UG_PER_G = 1_000_000;

interface Figures {
  calls: number;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  energyWms: number;
  emissionsUg: number;
}

const emptyFigures = (): Figures => ({
  calls: 0,
  input_tokens: 0,
  cached_input_tokens: 0,
  output_tokens: 0,
  energyWms: 0,
  emissionsUg: 0,
});

const publish = (f: Figures) => ({
  calls: f.calls,
  input_tokens: f.input_tokens,
  cached_input_tokens: f.cached_input_tokens,
  output_tokens: f.output_tokens,
  energy_wh: f.energyWms / WMS_PER_WH,
  emissions_g: f.emissionsUg / UG_PER_G,
});

interface UsageRow {
  day: string;
  feature: string;
  provider: string;
  model: string;
  unit: string;
  requests: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  ops: number;
  energyWms: number;
  emissionsUg: number;
  measuredRequests: number;
  measuredInputTokens: number;
  measuredOutputTokens: number;
}

/** The central footprint of one aggregated row, as platformUsageStats books it. */
export function rowFootprint(row: UsageRow): { energyWms: number; emissionsUg: number } {
  if (row.unit === 'images') {
    const f = estimateImageFootprint({ provider: row.provider, model: row.model, images: row.ops });
    return { energyWms: f?.energyWms ?? 0, emissionsUg: f?.emissionsUg ?? 0 };
  }
  if (row.unit !== 'tokens') return { energyWms: 0, emissionsUg: 0 };

  let energyWms = row.energyWms;
  let emissionsUg = row.emissionsUg;
  const rest = unmeasuredRemainder(row);
  if (rest.requests + rest.inputTokens + rest.outputTokens > 0) {
    const f = estimateFootprint({ provider: row.provider, model: row.model, ...rest });
    energyWms += f?.energyWms ?? 0;
    emissionsUg += f?.emissionsUg ?? 0;
  }
  return { energyWms, emissionsUg };
}

function add(
  target: Figures,
  row: UsageRow,
  footprint: { energyWms: number; emissionsUg: number }
) {
  target.energyWms += footprint.energyWms;
  target.emissionsUg += footprint.emissionsUg;
  if (row.unit !== 'tokens') return;
  target.calls += row.requests;
  target.input_tokens += row.inputTokens;
  target.cached_input_tokens += row.cachedInputTokens;
  target.output_tokens += row.outputTokens;
}

// UTC days, matching UsageTrackingService's booking day. Temporary chats count:
// their model calls are in user_usage_daily as well. Copied messages
// do not: their calls ran in the original. Counts only, trashed threads included.
const TURNS_SQL = `
  SELECT to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*)::int AS turns
    FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id
   WHERE m.role = 'user' AND m.created_at >= $1::date::timestamp AT TIME ZONE 'UTC'
     AND NOT chat_message_is_copied(t.created_via, t.created_at, m.created_at)
   GROUP BY 1
`;

function startOfWindow(days: number): string {
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - (days - 1));
  return since.toISOString().slice(0, 10);
}

const featureOf = (feature: string): UsageFeature => {
  const parsed = usageFeatureSchema.safeParse(feature);
  return parsed.success ? parsed.data : 'other';
};

export async function getAdminEnergyStats(days: number): Promise<GetAdminEnergyResponseDto> {
  const from = startOfWindow(days);
  const to = new Date().toISOString().slice(0, 10);

  const rows: UsageRow[] = await getDrizzleInstance()
    .select({
      day: userUsageDaily.day,
      feature: userUsageDaily.feature,
      provider: userUsageDaily.provider,
      model: userUsageDaily.model,
      unit: userUsageDaily.unit,
      requests: sql<number>`sum(${userUsageDaily.requests})::float8`,
      inputTokens: sql<number>`sum(${userUsageDaily.inputTokens})::float8`,
      cachedInputTokens: sql<number>`sum(${userUsageDaily.cachedInputTokens})::float8`,
      outputTokens: sql<number>`sum(${userUsageDaily.outputTokens})::float8`,
      ops: sql<number>`sum(${userUsageDaily.ops})::float8`,
      energyWms: sql<number>`sum(${userUsageDaily.energyWms})::float8`,
      emissionsUg: sql<number>`sum(${userUsageDaily.emissionsUg})::float8`,
      measuredRequests: sql<number>`sum(${userUsageDaily.measuredRequests})::float8`,
      measuredInputTokens: sql<number>`sum(${userUsageDaily.measuredInputTokens})::float8`,
      measuredOutputTokens: sql<number>`sum(${userUsageDaily.measuredOutputTokens})::float8`,
    })
    .from(userUsageDaily)
    .where(gte(userUsageDaily.day, from))
    .groupBy(
      userUsageDaily.day,
      userUsageDaily.feature,
      userUsageDaily.provider,
      userUsageDaily.model,
      userUsageDaily.unit
    );

  const turnRows = (await getPostgresInstance().query(TURNS_SQL, [from])) as Array<{
    day: string;
    turns: number;
  }>;

  const total = emptyFigures();
  const chat = emptyFigures();
  const daily = new Map<string, Figures & { turns: number }>();
  const byFeature = new Map<UsageFeature, Figures>();
  const byModel = new Map<string, Figures & { provider: string; model: string }>();

  for (const { day, turns } of turnRows) daily.set(day, { ...emptyFigures(), turns });

  for (const row of rows) {
    const footprint = rowFootprint(row);
    const feature = featureOf(row.feature);
    add(total, row, footprint);

    const featureEntry = byFeature.get(feature) ?? emptyFigures();
    add(featureEntry, row, footprint);
    byFeature.set(feature, featureEntry);

    if (row.unit === 'tokens') {
      const key = `${row.provider}|${row.model}`;
      const modelEntry = byModel.get(key) ?? {
        ...emptyFigures(),
        provider: row.provider,
        model: row.model,
      };
      add(modelEntry, row, footprint);
      byModel.set(key, modelEntry);
    }

    if (feature === 'chat') {
      add(chat, row, footprint);
      const dayEntry = daily.get(row.day) ?? { ...emptyFigures(), turns: 0 };
      add(dayEntry, row, footprint);
      daily.set(row.day, dayEntry);
    }
  }

  const byEnergy = (a: Figures, b: Figures) => b.energyWms - a.energyWms;

  return {
    success: true,
    from,
    to,
    generated_at: new Date().toISOString(),
    turns: turnRows.reduce((sum, r) => sum + r.turns, 0),
    chat: publish(chat),
    total: publish(total),
    daily: [...daily.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, f]): AdminEnergyDay => ({ day, turns: f.turns, ...publish(f) })),
    byFeature: [...byFeature.entries()]
      .sort(([, a], [, b]) => byEnergy(a, b))
      .map(([feature, f]) => ({ feature, ...publish(f) })),
    byModel: [...byModel.values()]
      .sort(byEnergy)
      .map((f) => ({ provider: f.provider, model: f.model, ...publish(f) })),
  };
}
