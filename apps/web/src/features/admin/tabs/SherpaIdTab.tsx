import { Skeleton } from '@gruenerator/ui';

import { AdminPanel, AdminStat, AdminStatGrid } from '../components/adminUi';
import { useInstanceAdminSherpaIdCoverage } from '../hooks/useInstanceOverview';

/** Frühester Tag der Umstellung im Keycloak-Broker, ein Jahr nach Beginn des Sammelns. */
const CUTOVER_NOT_BEFORE = '10.12.2027';

function percent(part: number, whole: number): string {
  if (whole === 0) return '–';
  return `${Math.round((part / whole) * 100)} %`;
}

export default function SherpaIdTab() {
  const { data, isLoading, isError } = useInstanceAdminSherpaIdCoverage();

  if (isLoading) return <Skeleton className="h-24 w-full" />;
  if (isError || !data) {
    return <p className="m-0 text-sm text-error">Die Abdeckung konnte nicht geladen werden.</p>;
  }

  const activeMissing = data.active - data.activeWithSherpaId;
  const nothingArrived = data.accounts > 0 && data.withSherpaId === 0;

  return (
    <div className="flex flex-col gap-md">
      <AdminStatGrid>
        <AdminStat label="Grünes-Netz-Konten" value={data.accounts} />
        <AdminStat
          label="Mit Sherpa-ID"
          value={data.withSherpaId}
          hint={percent(data.withSherpaId, data.accounts)}
        />
        <AdminStat
          label="Aktiv ohne Sherpa-ID"
          value={activeMissing}
          hint={`von ${data.active} in den letzten 365 Tagen angemeldeten`}
        />
        <AdminStat
          label="Doppelte Sherpa-IDs"
          value={data.duplicateSherpaIds}
          hint="vor der Umstellung klären"
        />
      </AdminStatGrid>

      {nothingArrived && (
        <AdminPanel title="Noch keine Sherpa-ID angekommen">
          <p className="m-0 text-sm">
            Bei keinem Login stand bisher der Claim <code>uidnumber</code> im ID-Token. In Keycloak
            (Realm <code>gruenerator</code>) prüfen: am Identity Provider <code>gruenes-netz</code>{' '}
            ein Attribute Importer <code>uidnumber</code> → <code>sherpa_id</code> (Sync „force“),
            am Client des Grünerators ein User-Attribute-Mapper <code>sherpa_id</code> →{' '}
            <code>uidnumber</code> mit „Add to ID token“.
          </p>
        </AdminPanel>
      )}

      <AdminPanel title="Umstellung" description={`Frühestens am ${CUTOVER_NOT_BEFORE}.`}>
        <p className="m-0 text-sm">
          Dann erkennt Keycloak Personen aus dem Grünen Netz an der Sherpa-ID statt an der
          wechselnden Keycloak-ID, und „Das Benutzerkonto existiert bereits“ nach einem LDAP-Resync
          entfällt. Verknüpfungen mit bekannter Sherpa-ID werden umgeschrieben; wer bis dahin keine
          hat, bestätigt beim nächsten Login einmal per Mail. Je kleiner „Aktiv ohne Sherpa-ID“,
          desto weniger Personen trifft das.
        </p>
      </AdminPanel>
    </div>
  );
}
