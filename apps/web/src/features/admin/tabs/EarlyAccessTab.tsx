import {
  EARLY_ACCESS_FEATURES,
  type EarlyAccessAdminEntry,
  type EarlyAccessFeature,
  earlyAccessFeatureSchema,
} from '@gruenerator/contracts';
import {
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
  ToggleGroup,
  ToggleGroupItem,
} from '@gruenerator/ui';
import { useState } from 'react';

import { AdminEmptyState, AdminPanel } from '../components/adminUi';
import { useAdminEarlyAccess, useSetEarlyAccessGranted } from '../hooks/useAdminEarlyAccess';

type Filter = EarlyAccessFeature | 'alle';

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('de-DE', { day: '2-digit', month: 'short', year: 'numeric' });

const isSameEntry = (a: EarlyAccessAdminEntry, b: { userId: string; feature: string }) =>
  a.userId === b.userId && a.feature === b.feature;

/** Who asked for which feature on /next, open requests first. Unlocking tells the person. */
export default function EarlyAccessTab() {
  const [filter, setFilter] = useState<Filter>('alle');
  const { data, isError } = useAdminEarlyAccess();
  const { mutate, isPending, variables } = useSetEarlyAccessGranted();

  if (isError && !data) {
    return <AdminEmptyState>Die Anfragen konnten nicht geladen werden.</AdminEmptyState>;
  }
  if (!data) return <Skeleton className="h-64 w-full rounded-xl" />;

  const openCount = (feature: Filter) =>
    data.filter(
      (entry) => entry.status === 'requested' && (feature === 'alle' || entry.feature === feature)
    ).length;
  const entries = data.filter((entry) => filter === 'alle' || entry.feature === filter);

  const setGranted = (entry: EarlyAccessAdminEntry, granted: boolean) => {
    const { title } = EARLY_ACCESS_FEATURES[entry.feature];
    const name = entry.name ?? 'Die Person';
    mutate(
      { userId: entry.userId, feature: entry.feature, granted },
      {
        onSuccess: () =>
          toast.success(
            granted ? `${name} hat jetzt Zugang zu ${title}.` : `Zugang zu ${title} entzogen.`
          ),
        onError: () => toast.error('Die Änderung ist fehlgeschlagen. Bitte versuche es erneut.'),
      }
    );
  };

  return (
    <div className="flex flex-col gap-md">
      <ToggleGroup
        type="single"
        variant="outline"
        value={filter}
        onValueChange={(value) => value && setFilter(value as Filter)}
        aria-label="Nach Funktion filtern"
        className="flex-wrap"
      >
        <ToggleGroupItem value="alle">Alle ({openCount('alle')} offen)</ToggleGroupItem>
        {earlyAccessFeatureSchema.options.map((feature) => (
          <ToggleGroupItem key={feature} value={feature}>
            {EARLY_ACCESS_FEATURES[feature].title} ({openCount(feature)} offen)
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {entries.length === 0 ? (
        <AdminEmptyState>Noch keine Anfragen.</AdminEmptyState>
      ) : (
        <AdminPanel flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>E-Mail</TableHead>
                <TableHead>Funktion</TableHead>
                <TableHead>Angefragt</TableHead>
                <TableHead>Freigeschaltet</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => {
                const { title } = EARLY_ACCESS_FEATURES[entry.feature];
                const granted = entry.status === 'granted';
                return (
                  <TableRow key={`${entry.userId}:${entry.feature}`}>
                    <TableCell className="font-medium text-foreground-heading">
                      {entry.name ?? 'Ohne Namen'}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{entry.email ?? '—'}</TableCell>
                    <TableCell>{title}</TableCell>
                    <TableCell>{formatDate(entry.requestedAt)}</TableCell>
                    <TableCell>
                      <Switch
                        checked={granted}
                        disabled={isPending && isSameEntry(entry, variables)}
                        onCheckedChange={(checked) => setGranted(entry, checked)}
                        aria-label={`${title} für ${entry.name ?? entry.email ?? 'die Person'} ${
                          granted ? 'sperren' : 'freischalten'
                        }`}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </AdminPanel>
      )}
    </div>
  );
}
