import { FiUsers } from 'react-icons/fi';
import { Navigate, useParams } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import ErrorBoundary from '../../components/ErrorBoundary';
import AdminShell, { type AdminNavGroup } from '../admin/components/AdminShell';
import { AdminPageHeader, AdminPanel } from '../admin/components/adminUi';
import AdminUserTable from '../admin/components/AdminUserTable';
import RequireAdmin from '../admin/components/RequireAdmin';

import { useLandesverbandDetail, useLandesverbandUsers } from './hooks/useLandesverbandAdmin';
import LandesverbandSwitcher from './LandesverbandSwitcher';

/**
 * Von der alten LV-Admin-Seite ist nur die Nutzerliste geblieben. Begrüßung
 * (nie gelesen) und Rezepte sind in den Einstellungsreiter „Landesverband"
 * gewandert; ihre Pfade leiten dorthin weiter.
 */
function UsersTab({ landesverbandId }: { landesverbandId: string }) {
  const { data: users, isLoading } = useLandesverbandUsers(landesverbandId);
  return (
    <div className="flex flex-col gap-md">
      {!isLoading && (
        <p className="m-0 text-sm text-grey-600 tabular-nums dark:text-grey-400">
          {users?.length ?? 0} {users?.length === 1 ? 'Person' : 'Personen'}
        </p>
      )}
      <AdminPanel flush>
        <AdminUserTable
          isLoading={isLoading}
          emptyLabel="Noch niemand mit einer Rolle auf Landesebene in diesem Landesverband."
          users={(users ?? []).map((u) => ({
            id: u.id,
            name: u.displayName ?? u.email ?? u.id,
            email: u.email,
            joinedAt: u.joinedAt,
            emailVerified: u.emailVerified,
          }))}
        />
      </AdminPanel>
    </div>
  );
}

function LandesverbandAdminPage() {
  const { lvId, tab } = useParams<{ lvId: string; tab?: string }>();
  const { data: detail } = useLandesverbandDetail(lvId ?? null);

  if (!lvId) return null;
  if (tab !== 'nutzer') return <Navigate to="/settings/landesverband" replace />;

  const nav: AdminNavGroup[] = [
    {
      key: 'lv',
      items: [
        {
          to: `/admin/landesverband/${lvId}/nutzer`,
          label: 'Nutzer:innen',
          icon: FiUsers,
          active: true,
        },
      ],
    },
  ];

  return (
    <RequireAdmin type="lvAdmin" landesverbandId={lvId}>
      <ErrorBoundary>
        <AdminShell
          navLabel="Landesverband verwalten"
          heading={
            <div className="flex flex-col gap-sm">
              <span className="font-[Raleway] text-lg font-bold text-foreground-heading">
                {detail?.name ?? 'Landesverband'}
              </span>
              <LandesverbandSwitcher currentLvId={lvId} />
            </div>
          }
          nav={nav}
        >
          <AdminPageHeader
            title="Nutzer:innen"
            description="Alle mit einer Rolle auf Landesebene: Geschäftsstelle, Landtagsfraktion, Abgeordnetenbüros."
          />
          <UsersTab landesverbandId={lvId} />
        </AdminShell>
      </ErrorBoundary>
    </RequireAdmin>
  );
}

export default withAuthRequired(LandesverbandAdminPage, {
  title: 'Landesverband-Admin',
});
