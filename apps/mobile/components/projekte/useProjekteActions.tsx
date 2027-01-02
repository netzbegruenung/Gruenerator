import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { useCreateGroup } from '../../hooks/useGroups';
import { RenameSheet } from '../common/RenameSheet';
import { type TabAction } from '../navigation/TabScreen';

/** What the plus of „Projekte“ makes. `sheet` belongs on the page, after its list. */
export function useProjekteActions() {
  const router = useRouter();
  const createGroup = useCreateGroup();
  const [isNaming, setNaming] = useState(false);
  const newProject: TabAction = {
    label: 'Neues Projekt',
    icon: 'folder.badge.plus',
    glyph: 'folder-outline',
    run: () => setNaming(true),
  };
  const newRecipe: TabAction = {
    label: 'Neues Rezept',
    icon: 'text.badge.plus',
    glyph: 'document-text-outline',
    run: () => router.push('/(focused)/grueneratoren/rezept/neu'),
  };
  return {
    newProject,
    newRecipe,
    sheet: (
      <RenameSheet
        title={isNaming ? '' : null}
        heading="Neues Projekt"
        saveLabel="Anlegen"
        onSave={(name) =>
          createGroup.mutate(
            { name },
            {
              onSuccess: (group) => router.push(`/(focused)/projekte/${group.id}`),
              onError: (err) => Alert.alert('Nicht angelegt', err.message),
            }
          )
        }
        onClose={() => setNaming(false)}
      />
    ),
  };
}
