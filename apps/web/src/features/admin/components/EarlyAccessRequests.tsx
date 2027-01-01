import {
  EARLY_ACCESS_FEATURES,
  type EarlyAccessAdminEntry,
  type EarlyAccessAdminList,
  type EarlyAccessFeature,
} from '@gruenerator/contracts';
import {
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

import { useSetEarlyAccessGranted } from '../hooks/useAdminEarlyAccess';

import { AdminEmptyState, AdminPanel, AdminStat, AdminStatGrid } from './adminUi';

type Filter = EarlyAccessFeature | 'alle';

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('de-DE', { day: '2-digit', month: 'short', year: 'numeric' });

/** One row per person. The list has open requests first, so people who wait stay on top. */
function groupByPerson(entries: EarlyAccessAdminEntry[]) {
  const people = new Map<
    string,
    {
      id: string;
      name: string | null;
      email: string | null;
      byFeature: Partial<Record<EarlyAccessFeature, EarlyAccessAdminEntry>>;
    }
  >();
  for (const entry of entries) {
    const { userId: id, name, email } = entry;
    const person = people.get(id) ?? { id, name, email, byFeature: {} };
    person.byFeature[entry.feature] = entry;
    people.set(id, person);
  }
  return [...people.values()];
}

const isSameEntry = (a: EarlyAccessAdminEntry, b: { userId: string; feature: string }) =>
  a.userId === b.userId && a.feature === b.feature;

/** Who wants to test what on /next, in numbers and person by person. Unlocking tells the person. */
export function EarlyAccessRequests({ entries, features }: EarlyAccessAdminList) {
  const [filter, setFilter] = useState<Filter>('alle');
  const { mutate, isPending, variables } = useSetEarlyAccessGranted();

  // What is not in „Next“ anywhere and was never asked for only takes up room.
  const listed = features
    .filter(
      ({ feature, stages }) =>
        Object.values(stages).includes('next') || entries.some((entry) => entry.feature === feature)
    )
    .map(({ feature }) => feature);
  const people = groupByPerson(entries);
  const open = entries.filter((entry) => entry.status === 'requested');
  const openOf = (feature: EarlyAccessFeature) =>
    open.filter((entry) => entry.feature === feature).length;
  const totalOf = (feature: EarlyAccessFeature) =>
    entries.filter((entry) => entry.feature === feature).length;
  const shownFeatures = filter === 'alle' ? listed : [filter];
  const shownPeople = people.filter((person) => shownFeatures.some((f) => person.byFeature[f]));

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
      <AdminStatGrid className="grid-cols-1 sm:grid-cols-3">
        <AdminStat label="Personen" value={people.length} />
        <AdminStat
          label="Offene Anfragen"
          value={open.length}
          hint={open[0] && `älteste vom ${formatDate(open[0].requestedAt)}`}
        />
        <AdminStat label="Freischaltungen" value={entries.length - open.length} />
      </AdminStatGrid>
      <AdminStatGrid className="grid-cols-2 xl:grid-cols-4">
        {listed.map((feature) => (
          <AdminStat
            key={feature}
            label={EARLY_ACCESS_FEATURES[feature].title}
            value={totalOf(feature)}
            hint={`${openOf(feature)} offen, ${totalOf(feature) - openOf(feature)} freigeschaltet`}
          />
        ))}
      </AdminStatGrid>

      <ToggleGroup
        type="single"
        variant="outline"
        value={filter}
        onValueChange={(value) => value && setFilter(value as Filter)}
        aria-label="Nach Funktion filtern"
        className="flex-wrap"
      >
        <ToggleGroupItem value="alle">Alle</ToggleGroupItem>
        {listed.map((feature) => (
          <ToggleGroupItem key={feature} value={feature}>
            {EARLY_ACCESS_FEATURES[feature].title}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {shownPeople.length === 0 ? (
        <AdminEmptyState>Noch keine Anfragen.</AdminEmptyState>
      ) : (
        <AdminPanel flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                {shownFeatures.map((feature) => (
                  <TableHead key={feature}>{EARLY_ACCESS_FEATURES[feature].title}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shownPeople.map((person) => (
                <TableRow key={person.id}>
                  <TableCell>
                    <span className="block font-medium text-foreground-heading">
                      {person.name ?? 'Ohne Namen'}
                    </span>
                    <span className="block text-muted-foreground">{person.email ?? '—'}</span>
                  </TableCell>
                  {shownFeatures.map((feature) => {
                    const entry = person.byFeature[feature];
                    if (!entry) {
                      return (
                        <TableCell key={feature} className="text-muted-foreground">
                          —
                        </TableCell>
                      );
                    }
                    const { title } = EARLY_ACCESS_FEATURES[feature];
                    return (
                      <TableCell key={feature}>
                        <Switch
                          checked={entry.status === 'granted'}
                          disabled={isPending && isSameEntry(entry, variables)}
                          onCheckedChange={(checked) => setGranted(entry, checked)}
                          aria-label={`${title} für ${person.name ?? person.email ?? 'die Person'} ${
                            entry.status === 'granted' ? 'sperren' : 'freischalten'
                          }`}
                        />
                        <span className="mt-1 block whitespace-nowrap text-xs text-muted-foreground">
                          {entry.grantedAt
                            ? `frei seit ${formatDate(entry.grantedAt)}`
                            : `angefragt ${formatDate(entry.requestedAt)}`}
                        </span>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </AdminPanel>
      )}
    </div>
  );
}
