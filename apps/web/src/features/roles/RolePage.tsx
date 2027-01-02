import { useAgentStore, useUserProfileStore, type UserRole } from '@gruenerator/chat/stores';
import { SKILLS } from '@gruenerator/shared/agents';
import { useUserGroups } from '@gruenerator/shared/groups';
import {
  Button,
  EntryList,
  entryListPage,
  ListHeader,
  MarketplaceThumb,
  NewButton,
  NotebookThumb,
  RecipeThumb,
  useAnnouncement,
  WidgetNote,
} from '@gruenerator/ui';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { EntryRow } from '../../components/common/EntryRow';
import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../components/common/PageContainer';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { allRoleShortcuts, type RoleShortcut } from '../../components/layout/Sidebar/roleShortcuts';
import { CURRENT_INSTANCE } from '../../config/instance';
import { ProjektRow } from '../groups/components/ProjektRow';
import { useUserDefaultsQuery } from '../user-defaults/userDefaultsQueries';

const KIND = {
  notebook: { label: 'Notebook', thumb: <NotebookThumb /> },
  marketplace: { label: 'Marktplatz', thumb: <MarketplaceThumb /> },
};

/**
 * Was das Rezept schreibt. Der Satz danach („Nutzen statt …") sagt dem Modell,
 * wann es das Rezept wählen soll. Aus dem vollen Index, den die Seitenleiste
 * nicht laden darf; die Seite ist ein eigener Chunk.
 */
function recipeDescription(mention: string): string | null {
  const recipe = SKILLS.find((skill) => skill.mention === mention);
  return recipe?.description.split(' Nutzen')[0] ?? null;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="m-0 mb-1 font-[inherit] text-sm font-normal text-muted-foreground">
        {title}
      </h2>
      <EntryList>{children}</EntryList>
    </section>
  );
}

function RoleOverview({ shortcut }: { shortcut: RoleShortcut }) {
  const { name, role, landesverbandId } = shortcut;
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  useDocumentTitle(name);

  const term = search.toLocaleLowerCase('de');
  const matches = ({ label }: { label: string }) => label.toLocaleLowerCase('de').includes(term);
  const recipes = shortcut.recipes.filter(matches);
  const links = shortcut.links.filter(matches);
  // Nur eigene Mitgliedschaften: wer nicht im Projekt ist, sieht keine Zeile.
  const { data: projects } = useUserGroups({ enabled: !!landesverbandId });
  const project = landesverbandId
    ? projects?.find((p) => p.auto_landesverband === landesverbandId && matches({ label: p.name }))
    : null;
  const count = recipes.length + links.length + (project ? 1 : 0);
  useAnnouncement(search ? `${count} Treffer` : '');

  const startRoleChat = ({ ebene, rolle }: UserRole) => {
    // Die Rolle wird Kontovoreinstellung (wie im Plus-Menü); `resetChatContext`
    // nimmt den Agent heraus und legt sie über `draftRoleState` auf den Entwurf.
    // Herkunft `default`: nichts wird in einen gerade offenen Thread geschrieben.
    useUserProfileStore.getState().setActiveRole({ ebene, rolle });
    const store = useAgentStore.getState();
    store.resetChatContext();
    store.setChatViewMode('overview');
    void navigate('/chat');
  };

  return (
    <>
      <ListHeader
        title={name}
        tabs={[]}
        current=""
        searchLabel={`${name} durchsuchen`}
        searchPlaceholder="Name suchen"
        onSearch={setSearch}
        action={
          role && (
            <NewButton title={`Als ${role.rolle}`} onClick={() => startRoleChat(role)}>
              Neuer Chat
            </NewButton>
          )
        }
      />
      {(project || links.length > 0) && (
        <Section title="Nachschlagen">
          {project && <ProjektRow projekt={project} kind="Projekt" />}
          {links.map(({ key, kind, label, description, path }) => (
            <EntryRow
              key={key}
              href={path}
              title={label}
              thumb={KIND[kind].thumb}
              detail={[KIND[kind].label, description]}
            />
          ))}
        </Section>
      )}
      {recipes.length > 0 && (
        <Section title="Neuer Chat mit Rezept">
          {recipes.map(({ key, label, path }) => (
            <EntryRow
              key={key}
              href={path}
              title={label}
              thumb={<RecipeThumb />}
              detail={[recipeDescription(key)]}
            />
          ))}
        </Section>
      )}
      {count === 0 && (
        <WidgetNote>Nichts gefunden. Versuch es mit einem anderen Begriff.</WidgetNote>
      )}
    </>
  );
}

/**
 * `/rolle/<key>` — die Seite einer Rolle (Landesverband, Bundesgeschäftsstelle,
 * MdB-Büro, GRÜNE JUGEND): ein Chat mit der Rolle, ihre Notebooks,
 * beim Landesverband dessen Projekt, und ihre Rezepte.
 * Aufgelöst aus den eigenen Rollen, auch aus denen, die in der Seitenleiste
 * ausgeblendet sind.
 */
function RolePage() {
  const { key } = useParams<{ key: string }>();
  const roles = useUserProfileStore((s) => s.roles);
  const locale = useUserProfileStore((s) => s.locale);
  const isHydrated = useUserProfileStore((s) => s.isHydrated);
  // Derselbe Abruf, der die Rollen in den Store bringt (`useHydrateUserProfile`).
  const { isError, refetch } = useUserDefaultsQuery();
  const shortcut = useMemo(
    () => allRoleShortcuts(roles, locale, CURRENT_INSTANCE).find((s) => s.key === key),
    [roles, locale, key]
  );

  return (
    <PageContainer bgClassName="bg-background" className={entryListPage}>
      {shortcut ? (
        <RoleOverview key={shortcut.key} shortcut={shortcut} />
      ) : isHydrated ? (
        <div className="flex flex-col items-start gap-sm">
          <h1 className="m-0 text-[28px] leading-tight font-bold text-foreground-heading">
            Diese Seite gehört zu keiner deiner Rollen
          </h1>
          <WidgetNote>Trag die passende Rolle ein, dann findest du hier ihre Rezepte.</WidgetNote>
          <Button asChild variant="brand-outline" className="h-11 px-5 text-widget font-normal">
            <Link to="/settings/rollen">Rollen einrichten</Link>
          </Button>
        </div>
      ) : isError ? (
        <div className="flex flex-col items-start gap-sm">
          <WidgetNote>Deine Rollen konnten nicht geladen werden.</WidgetNote>
          <Button
            variant="brand-outline"
            className="h-11 px-5 text-widget font-normal"
            onClick={() => void refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      ) : (
        <WidgetNote>Wird geladen …</WidgetNote>
      )}
    </PageContainer>
  );
}

export default withAuthRequired(RolePage, { title: 'Deine Rolle' });
