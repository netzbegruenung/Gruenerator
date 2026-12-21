import { useAuth } from '@gruenerator/shared/hooks';
import { AT_EBENEN, DE_EBENEN, type UserRole } from '@gruenerator/shared/roles';
import { getSettingsEntry } from '@gruenerator/shared/settings';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import {
  SettingsFootnote,
  SettingsRow,
  SettingsScreen,
  SettingsSection,
} from '../../components/settings/SettingsScreen';
import { fetchRoles } from '../../services/roles';

/** Read-only: roles are created and changed on the web (`personalisierung.rollen`). */
export default function RollenScreen() {
  const { user } = useAuth();
  const [roles, setRoles] = useState<UserRole[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void fetchRoles().then((next) => {
        if (active) setRoles(next);
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const ebenen = user?.locale === 'de-AT' ? AT_EBENEN : DE_EBENEN;

  return (
    <SettingsScreen title={getSettingsEntry('personalisierung.rollen').title}>
      <SettingsFootnote>
        {getSettingsEntry('personalisierung.rollen').description ?? ''}
      </SettingsFootnote>
      {roles && roles.length > 0 ? (
        <SettingsSection>
          {roles.map((role, i) => {
            const ebene = ebenen.find((e) => e.id === role.ebene);
            const subtitle = [role.gliederung, role.bundesland, role.abgeordnete]
              .filter(Boolean)
              .join(' · ');
            return (
              <SettingsRow
                // Roles carry no id and two can be identical. The list is
                // read-only and never reordered, so the index is stable here.
                // eslint-disable-next-line react/no-array-index-key
                key={`${role.ebene}-${role.rolle}-${i}`}
                icon={ebene ? 'ribbon-outline' : 'pin-outline'}
                title={role.rolle}
                subtitle={subtitle || null}
                control={{ kind: 'none' }}
              />
            );
          })}
        </SettingsSection>
      ) : null}
    </SettingsScreen>
  );
}
