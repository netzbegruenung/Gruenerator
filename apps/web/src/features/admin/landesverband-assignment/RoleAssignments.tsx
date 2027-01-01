import { type AssignLvRole } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
  toast,
} from '@gruenerator/ui';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { type AdminUserRow } from '../components/AdminUserTable';

import { useLandesverbaende } from './hooks/useLvAdminAssignment';

function usePeople(landesverbandId: string, userId?: string) {
  return useQuery({
    queryKey: ['lv-people', landesverbandId, userId ?? null],
    queryFn: async () => {
      const result = await getContractsClient().lvAdminAssignment.listPeople({
        params: { landesverbandId },
        query: userId ? { userId } : {},
      });
      if (result.status !== 200) throw new Error('Die Rollen konnten nicht geladen werden.');
      return result.body;
    },
  });
}

function useChangeRole(landesverbandId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (change: AssignLvRole | string) => {
      const client = getContractsClient().lvAdminAssignment;
      const result =
        typeof change === 'string'
          ? await client.revokeRole({ params: { landesverbandId, assignmentId: change }, body: {} })
          : await client.assignRole({ params: { landesverbandId }, body: change });
      if (result.status !== 200)
        throw new Error(
          result.status === 409 || result.status === 404
            ? result.body.message
            : 'Die Änderung ist fehlgeschlagen.'
        );
    },
    onError: (error) => toast.error(error.message),
    onSuccess: (_, change) => {
      toast.success(typeof change === 'string' ? 'Zuweisung entfernt.' : 'Rolle zugewiesen.');
      for (const key of [
        'lv-people',
        'user-defaults',
        'groups',
        'landesverband-users',
        'landesverband-detail',
      ]) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

const selectClass = 'w-full rounded-md border bg-background p-sm text-sm';

export function AssignRoleForm({
  lvId,
  userId,
  onDone,
}: {
  lvId: string;
  userId: string;
  onDone: () => void;
}) {
  const { data, isError } = usePeople(lvId, userId);
  const { data: lvs } = useLandesverbaende();
  const [selected, setSelected] = useState('');
  const [add, setAdd] = useState(false);
  const [primary, setPrimary] = useState(false);
  const change = useChangeRole(lvId);
  if (!data)
    return <p>{isError ? 'Rollen konnten nicht geladen werden.' : 'Rollen werden geladen…'}</p>;
  const option = data.options.find((o) => o.key === selected) ?? data.options[0];
  if (!option) return null;
  const member = data.selectedUserInProject;
  const existing = data.people.find((p) => p.role === option.label);
  const conflict = Boolean(data.primaryId && data.primaryId !== lvId);
  const addToProject = add && data.projectAvailable && !member;
  const makePrimary = primary && conflict;
  return (
    <fieldset disabled={change.isPending} className="flex min-w-0 flex-col gap-sm text-sm">
      <label>
        Rolle
        <select
          className={selectClass}
          value={option.key}
          onChange={(e) => setSelected(e.target.value)}
        >
          {data.options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {existing && (
        <span>
          {existing.assignmentId
            ? 'Diese Rolle ist bereits zugewiesen.'
            : 'Diese Rolle besteht schon und bleibt beim Entfernen der Zuweisung erhalten.'}
        </span>
      )}
      {conflict && (
        <label>
          <input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} />{' '}
          Primären Landesverband von{' '}
          {lvs?.find((l) => l.id === data.primaryId)?.name ?? data.primaryId} zu{' '}
          {lvs?.find((l) => l.id === lvId)?.name ?? lvId} wechseln (Marktplatz und Freigaben)
        </label>
      )}
      {member ? (
        <span>Bereits im Projekt.</span>
      ) : data.projectAvailable ? (
        <label>
          <input type="checkbox" checked={add} onChange={(e) => setAdd(e.target.checked)} /> Als
          Mitglied ins Landesverbandsprojekt aufnehmen
        </label>
      ) : (
        <span>Für diesen Landesverband ist kein Projekt verfügbar.</span>
      )}
      <Button
        variant="brand"
        disabled={Boolean(existing?.assignmentId && !addToProject && !makePrimary)}
        onClick={() =>
          change.mutate(
            { userId, role: option.key, addToProject, makePrimary },
            { onSuccess: onDone }
          )
        }
      >
        {change.isPending
          ? 'Wird gespeichert…'
          : existing?.assignmentId
            ? 'Änderung speichern'
            : 'Rolle zuweisen'}
      </Button>
    </fieldset>
  );
}

export function RoleDialog({ user, close }: { user: AdminUserRow; close: () => void }) {
  const { data, isError } = useLandesverbaende();
  const [lvId, setLvId] = useState('');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Landesverband zuweisen</DialogTitle>
          <DialogDescription>
            {user.name} · {user.email}
          </DialogDescription>
        </DialogHeader>
        <label>
          Landesverband
          <select className={selectClass} value={lvId} onChange={(e) => setLvId(e.target.value)}>
            <option value="">{isError ? 'Laden fehlgeschlagen' : 'Bitte auswählen'}</option>
            {data?.map((lv) => (
              <option key={lv.id} value={lv.id}>
                {lv.name} ({lv.country})
              </option>
            ))}
          </select>
        </label>
        {lvId && <AssignRoleForm key={lvId} lvId={lvId} userId={user.id} onDone={close} />}
      </DialogContent>
    </Dialog>
  );
}

export function PeopleList({ lvId }: { lvId: string }) {
  const { data, isError } = usePeople(lvId);
  const change = useChangeRole(lvId);
  if (!data)
    return <p>{isError ? 'Personen konnten nicht geladen werden.' : 'Personen werden geladen…'}</p>;
  if (!data.people.length) return <p>Noch keine Personen mit einer Rolle auf Landesebene.</p>;
  return (
    <ul className="m-0 list-none divide-y p-0">
      {data.people.map((person, index) => {
        const assignmentId = person.assignmentId;
        return (
          <li
            key={assignmentId ?? index}
            className="flex flex-wrap items-center justify-between gap-sm py-sm text-sm"
          >
            <div className="min-w-0 break-words">
              <strong>{person.displayName ?? person.email ?? 'Ohne Namen'}</strong>
              {person.displayName && <span> {person.email}</span>}
              <div>
                {person.role}
                {person.projectMember ? ' · Im Projekt' : ''}
              </div>
              <div className="text-xs">
                {person.assignedAt
                  ? `Zugewiesen am ${new Date(person.assignedAt).toLocaleDateString('de-DE')}${person.assignedBy ? ' von ' + person.assignedBy : ''}`
                  : 'Aus dem Profil'}
              </div>
            </div>
            {assignmentId && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button disabled={change.isPending} variant="ghost" size="sm">
                    Zuweisung entfernen
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Zuweisung entfernen?</AlertDialogTitle>
                    <AlertDialogDescription>
                      {person.displayName ?? person.email} · {person.role}.{' '}
                      {person.createdRole
                        ? 'Die zugewiesene Rolle wird aus dem Profil entfernt. Dadurch kann sich der primäre Landesverband ändern.'
                        : 'Die bestehende Profilrolle bleibt erhalten.'}{' '}
                      Projektmitgliedschaft und Adminrechte bleiben unverändert.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Abbrechen</AlertDialogCancel>
                    <AlertDialogAction onClick={() => change.mutate(assignmentId)}>
                      Entfernen
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </li>
        );
      })}
    </ul>
  );
}
