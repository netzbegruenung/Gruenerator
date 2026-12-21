import { type GetAdminEnergyResponseDto } from '@gruenerator/contracts';
import { Skeleton } from '@gruenerator/ui';
import { useState } from 'react';

import {
  FEATURE_LABELS,
  formatCount,
  formatDate,
  formatTokens,
  oneDecimal,
  providerLabel,
} from '../../../utils/usageFormat';
import SegmentedControl from '../../settings/components/SegmentedControl';
import { AdminEmptyState, AdminPanel, AdminStat, AdminStatGrid } from '../components/adminUi';
import { useAdminEnergy } from '../hooks/useAdminStats';

type Figures = GetAdminEnergyResponseDto['chat'];

const WINDOWS = [
  { value: '7', label: '7 Tage' },
  { value: '30', label: '30 Tage' },
  { value: '90', label: '90 Tage' },
] as const;
type WindowValue = (typeof WINDOWS)[number]['value'];

/**
 * OpenAI's median text query („How much water and electricity does AI use?"):
 * 0.33 Wh, mean 2.9 Wh. A yardstick only: self-reported, method unpublished.
 */
const OPENAI_WH_PER_QUERY = 0.33;

const twoDecimals = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 0 });

const perTurn = (value: number, turns: number) => (turns > 0 ? value / turns : 0);
const cacheShare = (f: Figures) =>
  f.input_tokens > 0 ? f.cached_input_tokens / f.input_tokens : 0;

function FiguresTable({
  rows,
  head,
  turns,
}: {
  rows: Array<{ key: string; label: string; figures: Figures }>;
  head: string;
  /** With turns, energy is also shown per turn. */
  turns?: number;
}) {
  return (
    <div className="overflow-x-auto p-md pt-0">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-grey-600 dark:text-grey-400">
            <th className="py-1 font-normal">{head}</th>
            <th className="py-1 text-right font-normal">Aufrufe</th>
            <th className="py-1 text-right font-normal">Eingabe</th>
            <th className="py-1 text-right font-normal">aus Cache</th>
            <th className="py-1 text-right font-normal">Ausgabe</th>
            <th className="py-1 text-right font-normal">Strom</th>
            <th className="py-1 text-right font-normal">Wh/Aufruf</th>
            {turns !== undefined && <th className="py-1 text-right font-normal">Wh/Turn</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, figures: f }) => (
            <tr key={key} className="border-t border-grey-200 dark:border-grey-800">
              <td className="py-1 pr-sm">{label}</td>
              <td className="py-1 text-right tabular-nums">{formatCount(f.calls)}</td>
              <td className="py-1 text-right tabular-nums">{formatTokens(f.input_tokens)}</td>
              <td className="py-1 text-right tabular-nums">{percent.format(cacheShare(f))}</td>
              <td className="py-1 text-right tabular-nums">{formatTokens(f.output_tokens)}</td>
              <td className="py-1 text-right tabular-nums">
                {formatCount(Math.round(f.energy_wh))} Wh
              </td>
              <td className="py-1 text-right tabular-nums">
                {twoDecimals.format(perTurn(f.energy_wh, f.calls))}
              </td>
              {turns !== undefined && (
                <td className="py-1 text-right tabular-nums">
                  {twoDecimals.format(perTurn(f.energy_wh, turns))}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * What one chat turn costs: the chat feature's footprint divided by the
 * messages people typed. The per-call figure on the transparency page hides
 * how many calls one question causes; this is the number to compare.
 */
export default function EnergyTab() {
  const [span, setSpan] = useState<WindowValue>('30');
  const { data, isLoading, isError } = useAdminEnergy({ days: Number(span) });

  const controls = (
    <SegmentedControl
      value={span}
      onChange={setSpan}
      options={[...WINDOWS]}
      aria-label="Zeitraum"
    />
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-md">
        {controls}
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="flex flex-col gap-md">
        {controls}
        <AdminEmptyState>Die Energie-Statistik konnte nicht geladen werden.</AdminEmptyState>
      </div>
    );
  }

  const { chat, turns } = data;
  const whPerTurn = perTurn(chat.energy_wh, turns);
  const days = [...data.daily].reverse();

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center gap-sm">
        {controls}
        <span className="text-sm text-grey-600 dark:text-grey-400">
          {formatDate(data.from)} bis {formatDate(data.to)} (UTC-Tage)
        </span>
      </div>

      <AdminStatGrid>
        <AdminStat label="Chat-Turns" value={formatCount(turns)} hint="Getippte Nachrichten" />
        <AdminStat
          label="Aufrufe je Turn"
          value={oneDecimal.format(perTurn(chat.calls, turns))}
          hint={`${formatCount(chat.calls)} Modellaufrufe im Chat`}
        />
        <AdminStat
          label="Strom je Turn"
          value={`${twoDecimals.format(whPerTurn)} Wh`}
          hint={`ChatGPT laut OpenAI (Median): ${twoDecimals.format(OPENAI_WH_PER_QUERY)} Wh (Faktor ${oneDecimal.format(whPerTurn / OPENAI_WH_PER_QUERY)})`}
        />
        <AdminStat
          label="CO₂ je Turn"
          value={`${twoDecimals.format(perTurn(chat.emissions_g, turns))} g`}
          hint="Standortbasiert"
        />
        <AdminStat
          label="Eingabe je Turn"
          value={formatTokens(Math.round(perTurn(chat.input_tokens, turns)))}
          hint={`Ausgabe ${formatTokens(Math.round(perTurn(chat.output_tokens, turns)))} Tokens`}
        />
        <AdminStat
          label="Aus dem Prompt-Cache"
          value={percent.format(cacheShare(chat))}
          hint="Anteil der Eingabe-Tokens im Chat"
        />
      </AdminStatGrid>

      <AdminPanel
        flush
        title="Chat je Tag"
        description="Turns sind die Nachrichten, die Personen getippt haben. Aufrufe und Strom zählen alles, was unter „Chat“ gebucht ist, auch Titel, Gedächtnis-Durchsicht und Werkzeuge. Strom und CO₂ sind die mittlere Schätzung der Transparenz-Seite: gemeldet, wo der Anbieter meldet, sonst aus Tokens geschätzt."
      >
        {days.length === 0 ? (
          <div className="p-md">
            <AdminEmptyState>In diesem Zeitraum gibt es keine Chat-Nutzung.</AdminEmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto p-md pt-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-grey-600 dark:text-grey-400">
                  <th className="py-1 font-normal">Tag</th>
                  <th className="py-1 text-right font-normal">Turns</th>
                  <th className="py-1 text-right font-normal">Aufrufe/Turn</th>
                  <th className="py-1 text-right font-normal">Eingabe/Turn</th>
                  <th className="py-1 text-right font-normal">aus Cache</th>
                  <th className="py-1 text-right font-normal">Wh/Turn</th>
                  <th className="py-1 text-right font-normal">g CO₂/Turn</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day} className="border-t border-grey-200 dark:border-grey-800">
                    <td className="py-1 pr-sm">{formatDate(d.day)}</td>
                    <td className="py-1 text-right tabular-nums">{formatCount(d.turns)}</td>
                    <td className="py-1 text-right tabular-nums">
                      {d.turns > 0 ? oneDecimal.format(d.calls / d.turns) : '–'}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {d.turns > 0 ? formatTokens(Math.round(d.input_tokens / d.turns)) : '–'}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {percent.format(cacheShare(d))}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {d.turns > 0 ? twoDecimals.format(d.energy_wh / d.turns) : '–'}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {d.turns > 0 ? twoDecimals.format(d.emissions_g / d.turns) : '–'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminPanel>

      <AdminPanel
        flush
        title="Nach Modell"
        description="Alle Text-Aufrufe der Instanz, nicht nur der Chat. Der Cache-Anteil zeigt, wo ein fester Prompt-Anfang am meisten spart."
      >
        <FiguresTable
          head="Modell"
          rows={data.byModel.map((m) => ({
            key: `${m.provider}|${m.model}`,
            label: `${m.model} · ${providerLabel(m.provider)}`,
            figures: m,
          }))}
        />
      </AdminPanel>

      <AdminPanel
        flush
        title="Nach Bereich"
        description={`Gesamt ${formatCount(Math.round(data.total.energy_wh))} Wh. „Wh/Turn“ teilt jeden Bereich durch die Chat-Turns, als Anteil an den Kosten einer Frage.`}
      >
        <FiguresTable
          head="Bereich"
          turns={turns}
          rows={data.byFeature.map((f) => ({
            key: f.feature,
            label: FEATURE_LABELS[f.feature],
            figures: f,
          }))}
        />
      </AdminPanel>
    </div>
  );
}
