import {
  EARLY_ACCESS_FEATURES,
  type EarlyAccessAdminList,
  type EarlyAccessCountry,
  earlyAccessCountrySchema,
  type EarlyAccessFeature,
  type EarlyAccessStage,
  earlyAccessStageSchema,
} from '@gruenerator/contracts';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
  ToggleGroup,
  ToggleGroupItem,
  useConfirm,
} from '@gruenerator/ui';

import { useSetFeatureStage } from '../hooks/useAdminEarlyAccess';

import { AdminPanel } from './adminUi';

const COUNTRIES: Record<EarlyAccessCountry, string> = {
  'de-DE': 'Deutschland',
  'de-AT': 'Österreich',
};

/** In the order of the enum, from the fewest people to the most. */
const STAGES: Record<EarlyAccessStage, string> = {
  admins: 'Nur Admins',
  next: 'Next',
  all: 'Alle',
};

/** What is still missing before everybody may use it. Drop the line once it is done. */
const OPEN_POINTS: Partial<Record<EarlyAccessFeature, string>> = {
  'studio-ki-schnitt': 'In der Datenschutzerklärung fehlt ein eigener Abschnitt.',
  meetings: 'In der Datenschutzerklärung fehlt ein eigener Abschnitt.',
  parteitage: 'Auf dem Server fehlt der Speicher für die Aufnahmen.',
};

const people = (count: number) => (count === 1 ? '1 Person wartet' : `${count} Personen warten`);

/** Who may use which feature, per country. A change works at once, without a deploy. */
export function FeatureStages({ entries, features }: EarlyAccessAdminList) {
  const confirm = useConfirm();
  const { mutate, isPending } = useSetFeatureStage();

  const waiting = (feature: EarlyAccessFeature, country: EarlyAccessCountry) =>
    entries.filter(
      (entry) =>
        entry.feature === feature && entry.country === country && entry.status === 'requested'
    ).length;

  const isConfirmed = (
    feature: EarlyAccessFeature,
    country: EarlyAccessCountry,
    from: EarlyAccessStage,
    to: EarlyAccessStage
  ): Promise<boolean> | boolean => {
    const what = `${EARLY_ACCESS_FEATURES[feature].title} in ${COUNTRIES[country]}`;
    const order = earlyAccessStageSchema.options;
    if (to === 'all') {
      const count = waiting(feature, country);
      return confirm({
        title: `${what} für alle öffnen?`,
        description: [
          OPEN_POINTS[feature] && `Noch offen: ${OPEN_POINTS[feature]}`,
          count > 0 &&
            `${people(count)} darauf und ${count === 1 ? 'bekommt' : 'bekommen'} Bescheid.`,
          'Die Funktion verschwindet dort aus „Next“.',
        ]
          .filter(Boolean)
          .join(' '),
        confirmLabel: 'Für alle öffnen',
        variant: 'default',
      });
    }
    if (order.indexOf(to) > order.indexOf(from)) return true;
    return confirm({
      title: `${what} einschränken?`,
      description:
        to === 'next'
          ? 'Nur noch Admins und Freigeschaltete kommen hinein. Inhalte bleiben erhalten.'
          : 'Nur noch Admins kommen hinein. Inhalte, Anfragen und Freischaltungen bleiben erhalten.',
      confirmLabel: 'Einschränken',
    });
  };

  const change = async (
    feature: EarlyAccessFeature,
    country: EarlyAccessCountry,
    from: EarlyAccessStage,
    stage: EarlyAccessStage
  ) => {
    if (!(await isConfirmed(feature, country, from, stage))) return;
    mutate(
      { feature, country, stage },
      {
        onSuccess: (unlocked) =>
          toast.success(
            `${EARLY_ACCESS_FEATURES[feature].title} in ${COUNTRIES[country]}: ${STAGES[stage]}.${
              unlocked > 0
                ? ` ${unlocked === 1 ? '1 Person' : `${unlocked} Personen`} freigeschaltet.`
                : ''
            }`
          ),
        onError: () => toast.error('Die Änderung ist fehlgeschlagen. Bitte versuche es erneut.'),
      }
    );
  };

  return (
    <AdminPanel flush>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Funktion</TableHead>
            {earlyAccessCountrySchema.options.map((country) => (
              <TableHead key={country}>{COUNTRIES[country]}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {features.map(({ feature, stages }) => {
            const { title } = EARLY_ACCESS_FEATURES[feature];
            return (
              <TableRow key={feature}>
                <TableCell className="min-w-56 whitespace-normal align-top">
                  <span className="block font-medium text-foreground-heading">{title}</span>
                  {OPEN_POINTS[feature] && (
                    <span className="block text-xs text-muted-foreground">
                      Offen: {OPEN_POINTS[feature]}
                    </span>
                  )}
                </TableCell>
                {earlyAccessCountrySchema.options.map((country) => {
                  const count = waiting(feature, country);
                  return (
                    <TableCell key={country} className="align-top">
                      <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={stages[country]}
                        disabled={isPending}
                        onValueChange={(value) =>
                          value &&
                          void change(
                            feature,
                            country,
                            stages[country],
                            earlyAccessStageSchema.parse(value)
                          )
                        }
                        aria-label={`${title} in ${COUNTRIES[country]}`}
                      >
                        {earlyAccessStageSchema.options.map((stage) => (
                          <ToggleGroupItem key={stage} value={stage}>
                            {STAGES[stage]}
                          </ToggleGroupItem>
                        ))}
                      </ToggleGroup>
                      {count > 0 && (
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {people(count)}
                        </span>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </AdminPanel>
  );
}
