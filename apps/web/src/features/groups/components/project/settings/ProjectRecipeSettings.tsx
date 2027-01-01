import { type GroupAudience, type LandesverbandId } from '@gruenerator/contracts';
import { landesverbandTitle } from '@gruenerator/shared/agents';
import { landesverbandOptions, useUpdateGroupInfo } from '@gruenerator/shared/groups';
import {
  AdvancedSettings,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingRow,
  Switch,
} from '@gruenerator/ui';

import { useProject } from '../ProjectContext';

import { useAuthStore } from '@/stores/authStore';

const NONE = 'none';

interface ProjectRecipeSettingsProps {
  audience: GroupAudience | null | undefined;
  landesverband: LandesverbandId | null | undefined;
  exclusive: boolean;
}

/**
 * Welche Rezepte Chats im Projekt nutzen (nur Admins, speichert sofort). Mit
 * Landesverband schreibt der Grünerator in dessen Stil, nicht in dem der aktiven
 * Rolle. „Nur Projekt-Rezepte" lässt Recherche-Methoden und ein ausdrücklich
 * gewähltes @Rezept weiter zu.
 */
export function ProjectRecipeSettings({
  audience,
  landesverband,
  exclusive,
}: ProjectRecipeSettingsProps) {
  const { groupId, isSystem, onSuccessMessage, onErrorMessage } = useProject();
  const locale = useAuthStore((s) => s.locale);
  const update = useUpdateGroupInfo(groupId);
  const options = landesverbandOptions(audience, locale, landesverband);
  const lvTitle = landesverband ? landesverbandTitle(landesverband) : null;
  const save = (body: Parameters<typeof update.mutate>[0], message: string) =>
    update.mutate(body, {
      onSuccess: () => onSuccessMessage?.(message),
      onError: (error: Error) => onErrorMessage?.(error.message),
    });

  return (
    <AdvancedSettings
      hint="Gilt für alle im Projekt."
      active={[...(lvTitle ? [lvTitle] : []), ...(exclusive ? ['Nur Projekt-Rezepte'] : [])]}
    >
      <SettingRow title="Landesverband" description="Chats schreiben mit seinen Rezepten." stacked>
        {({ labelledby, describedby }) => (
          <Select
            value={landesverband ?? NONE}
            disabled={update.isPending}
            onValueChange={(value) =>
              save(
                { landesverband: options.find((o) => o.id === value)?.id ?? null },
                'Landesverband gespeichert.'
              )
            }
          >
            <SelectTrigger aria-labelledby={labelledby} aria-describedby={describedby}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Keiner</SelectItem>
              {options.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </SettingRow>
      {!isSystem && (
        <SettingRow
          title="Nur Projekt-Rezepte verwenden"
          description="Andere Rezepte nutzt der Chat nur, wenn du sie mit @ auswählst."
        >
          {({ labelledby, describedby }) => (
            <Switch
              aria-labelledby={labelledby}
              aria-describedby={describedby}
              checked={exclusive}
              disabled={update.isPending}
              onCheckedChange={(next) =>
                save(
                  { recipesExclusive: next },
                  next
                    ? 'Chats nutzen nur noch die Projekt-Rezepte.'
                    : 'Alle Rezepte wieder verfügbar.'
                )
              }
            />
          )}
        </SettingRow>
      )}
    </AdvancedSettings>
  );
}
