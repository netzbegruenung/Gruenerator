import { type UserRole } from '@gruenerator/chat/stores';
import {
  SKILL_SLIMS,
  getLandesverbandHubsByIds,
  isSkillOfferedIn,
  landesverbandIdsForRoles,
  type LvHub,
} from '@gruenerator/shared/agents';
import { type InstanceId } from '@gruenerator/shared/instances';
import { landesverbandHubHref, marketplaceHref } from '@gruenerator/shared/marketplace';
import { NOTEBOOK_ICONS } from '@gruenerator/shared/notebook-icons';
import { isNotebookOfferedIn, type NotebookId } from '@gruenerator/shared/notebooks';
import { grueneJugendRoleLocale } from '@gruenerator/shared/roles';
import { type IconType } from 'react-icons';

import { GiHedgehog, PiBank, PiBuildings } from '@/config/shellIcons.generated';
import { landesverbandRecipeLinks } from '@/features/chat/landesverbandHubLinks';
import {
  getNotebookById,
  type NotebookConfigEntry,
} from '@/features/notebook/config/notebooksConfig';

export interface RoleShortcutLink {
  key: string;
  label: string;
  path: string;
}

/** Ein Ziel neben den Rezepten: ein Notebook oder eine Ecke des Marktplatzes. */
export interface RoleShortcutPlace extends RoleShortcutLink {
  kind: 'notebook' | 'marketplace';
  description: string;
}

/**
 * Ein Seitenleisten-Eintrag für eine Rolle und die Seite dahinter
 * (`RolePage`): ein Chat mit der Rolle, ihre Rezepte und weitere Ziele.
 * Landesverband und Grüne Jugend sind nur zwei Ableitungen derselben Form —
 * Leiste und Seite kennen keine von beiden.
 */
export interface RoleShortcut {
  /** Steht in der Adresse der Seite (`rolePagePath`) und bleibt deshalb fest. */
  key: string;
  name: string;
  Icon: IconType;
  /** Die Rolle, mit der ein neuer Chat startet; `null` = kein Knopf. */
  role: UserRole | null;
  /** Nur beim Landesverband: dessen Projekt zeigt die Seite, wenn die Person darin ist. */
  landesverbandId?: string;
  /** Der Schlüssel ist die Mention des Rezepts. */
  recipes: RoleShortcutLink[];
  links: RoleShortcutPlace[];
}

export const rolePagePath = (key: string): string => `/rolle/${encodeURIComponent(key)}`;

const chatRecipe = ({ mention, title }: { mention: string; title: string }): RoleShortcutLink => ({
  key: mention,
  label: title,
  path: `/chat?rezept=${mention}`,
});

/** Eine Zeile für ein Notebook mit eigener Seite, sonst keine. */
function notebookPlace(key: string, notebook: NotebookConfigEntry): RoleShortcutPlace[] {
  const { title, description, path } = notebook;
  return path ? [{ key, kind: 'notebook', label: title, description, path }] : [];
}

/**
 * Je Landesverband-Hub: seine Rezepte, sein Notebook und die Marktplatz-Seite.
 * Ein Rezept öffnet das LV-Notebook mit dem Rezept (`?rezept=`): die Antwort
 * stützt sich auf die Quellen des Landesverbands, das Rezept gibt die Form.
 * Ohne Notebook-Seite bleibt es beim Chat mit `@<rezept>`. Die LV-Familien
 * sind alle Textsorten; `skillRole` prüft das hier bewusst nicht, es zöge den
 * vollen Rezept-Index auf den Startpfad.
 */
export function landesverbandShortcut(
  hub: LvHub,
  roles: readonly UserRole[],
  userLocale: string,
  instance: InstanceId
): RoleShortcut {
  const notebook = getNotebookById(hub.notebookId);
  const notebookPath = notebook?.path;
  const recipes = landesverbandRecipeLinks(hub, instance);
  const recipePath = (mention: string, chatPath: string) =>
    notebookPath ? `${notebookPath}?rezept=${encodeURIComponent(mention)}` : chatPath;
  return {
    key: hub.slug,
    name: hub.name,
    Icon: NOTEBOOK_ICONS[hub.notebookId],
    landesverbandId: hub.lvId,
    role: roles.find((r) => landesverbandIdsForRoles([r], userLocale).includes(hub.lvId)) ?? null,
    recipes: recipes.map((recipe) => ({
      key: recipe.mention,
      label: recipe.title,
      path: recipePath(recipe.mention, recipe.path),
    })),
    links: [
      ...(notebook ? notebookPlace('notebook', notebook) : []),
      // Die Marktplatz-Seite führt das Land wie der Marktplatz selbst (siehe
      // `LandesverbandHub`) — nur, wo sie für diese Person auch aufgeht.
      ...(hub.audience === userLocale
        ? [
            {
              key: 'rezepte',
              kind: 'marketplace' as const,
              label: 'Alle Rezepte',
              description: `Die Rezepte von ${hub.name} ansehen`,
              path: landesverbandHubHref(hub.slug),
            },
          ]
        : []),
    ],
  };
}

const GJ_BRAND = {
  'de-DE': { name: 'GRÜNE JUGEND', mention: 'gj-insta', collection: 'gruene-jugend' },
  'de-AT': {
    name: 'Grüne Jugend',
    mention: 'gj-insta-at',
    collection: 'gruene-jugend-oesterreich',
  },
} as const;

/**
 * Für eine Rolle in der Grünen Jugend: ihr Insta-Rezept und ihre Sharepic-
 * Vorlagen. Mit aktiver GJ-Rolle schreibt der Chat ohnehin im GJ-Stil und baut
 * Sharepics im GJ-Design (`lvRecipePreference`, `vorlagenTools`) — der Eintrag
 * macht das nur auffindbar.
 *
 * Bei mehreren GJ-Rollen zählt die aus dem eigenen Land: die Kollektion des
 * anderen Landes blendet der Marktplatz aus.
 */
export function grueneJugendShortcut(
  roles: readonly UserRole[],
  userLocale: string
): RoleShortcut | null {
  const gjRoles = roles.filter((r) => grueneJugendRoleLocale(r) !== null);
  const role = gjRoles.find((r) => grueneJugendRoleLocale(r) === userLocale) ?? gjRoles[0];
  if (!role) return null;

  const brand = GJ_BRAND[grueneJugendRoleLocale(role) ?? 'de-DE'];
  const recipe = SKILL_SLIMS.find((skill) => skill.mention === brand.mention);
  return {
    key: 'gruene-jugend',
    name: brand.name,
    Icon: GiHedgehog,
    role,
    recipes: recipe ? [chatRecipe(recipe)] : [],
    links: [
      {
        key: 'sharepics',
        kind: 'marketplace',
        label: 'Sharepic-Vorlagen',
        description: `Die Kollektion der ${brand.name}`,
        path: marketplaceHref({ collection: brand.collection }),
      },
    ],
  };
}

/** Notebook-Links, soweit die Instanz das Notebook anbietet (bgst blendet z. B. `parlamente` aus). */
function notebookLinks(ids: readonly NotebookId[], instance: InstanceId): RoleShortcutPlace[] {
  return ids.flatMap((id) => {
    const notebook = getNotebookById(id);
    return notebook && isNotebookOfferedIn(id, instance) ? notebookPlace(id, notebook) : [];
  });
}

const BGST_ROLLE = 'Mitarbeiter*in Bundesgeschäftsstelle';
/** Die Rezepte, die nur die Bundesgeschäftsstelle bekommt (`instances: ['bgst', 'local']`). */
const BGST_RECIPES = [
  'beschlusslage',
  'rechtsstand',
  'sprechzettel',
  'leitantrag',
  'presse-beschluss',
] as const;

/**
 * Für die Bundesgeschäftsstelle: ihre fünf Rezepte und die Notebooks
 * Bundesverband und Wahlprüfsteine. Ohne angebotenes Rezept (jede Instanz außer
 * bgst und local) gibt es keinen Eintrag — die Rolle allein trägt ihn nicht.
 */
export function bundesgeschaeftsstelleShortcut(
  roles: readonly UserRole[],
  instance: InstanceId
): RoleShortcut | null {
  const role = roles.find((r) => r.ebene === 'bund' && r.rolle === BGST_ROLLE);
  if (!role) return null;

  // Aus `SKILL_SLIMS`, nicht aus `agentsList`: die Rezepte gehören dem Universal-
  // Agenten, und der ist `hiddenFromInventory`.
  const recipes = BGST_RECIPES.flatMap((mention) => {
    const recipe = SKILL_SLIMS.find((skill) => skill.mention === mention);
    return recipe && isSkillOfferedIn(recipe, instance) ? [recipe] : [];
  });
  if (recipes.length === 0) return null;

  return {
    key: 'bundesgeschaeftsstelle',
    name: 'Bundesgeschäftsstelle',
    Icon: PiBuildings,
    role,
    recipes: recipes.map(chatRecipe),
    links: notebookLinks(['gruene-notebook', 'wahlpruefsteine-notebook'], instance),
  };
}

const MDB_BUERO_ROLLE = 'Mitarbeiter*in MdB-Büro';
/**
 * Seit 11/2026 Rezepte statt Agents (#6122): die Rezepte stehen vor ihren
 * Agents, Abgeordnetenwatch ist ohne Agent ein Werkzeug des Chats.
 */
const MDB_BUERO_RECIPES = ['bundestagsrecherche', 'rede', 'buergermail'] as const;

/**
 * Für ein MdB-Büro: die Rezepte Bundestag-Recherche, Rede und
 * Bürger*innenmail, dazu die Notebooks Bundestagsfraktion und DIP. Benannt
 * nach der*dem Abgeordneten, sobald die Rolle sie*ihn kennt.
 */
export function mdbBueroShortcut(
  roles: readonly UserRole[],
  instance: InstanceId
): RoleShortcut | null {
  const role = roles.find((r) => r.ebene === 'bund' && r.rolle === MDB_BUERO_ROLLE);
  if (!role) return null;

  const abgeordnete = role.abgeordnete?.trim();
  return {
    key: 'mdb-buero',
    name: abgeordnete ? `Büro ${abgeordnete}` : 'MdB-Büro',
    Icon: PiBank,
    role,
    recipes: MDB_BUERO_RECIPES.flatMap((mention) => {
      const recipe = SKILL_SLIMS.find((skill) => skill.mention === mention);
      return recipe && isSkillOfferedIn(recipe, instance) ? [chatRecipe(recipe)] : [];
    }),
    links: notebookLinks(['bundestagsfraktion-notebook', 'bundestag-dip-notebook'], instance),
  };
}

/**
 * Alle Seitenleisten-Einträge der Person: je Landesverband einer, dazu je einer
 * für Bundesgeschäftsstelle, MdB-Büro und Grüne Jugend. Rollen mit
 * `showInSidebar: false` zählen nicht mit.
 */
export function buildRoleShortcuts(
  roles: readonly UserRole[],
  userLocale: string,
  instance: InstanceId
): RoleShortcut[] {
  return allRoleShortcuts(
    roles.filter((r) => r.showInSidebar !== false),
    userLocale,
    instance
  );
}

/** Dieselben Einträge samt der ausgeblendeten Rollen: deren Seiten bleiben erreichbar. */
export function allRoleShortcuts(
  roles: readonly UserRole[],
  userLocale: string,
  instance: InstanceId
): RoleShortcut[] {
  const lvIds = landesverbandIdsForRoles(roles, userLocale);
  const shortcuts = getLandesverbandHubsByIds(lvIds, instance).map((hub) =>
    landesverbandShortcut(hub, roles, userLocale, instance)
  );
  const extra = [
    bundesgeschaeftsstelleShortcut(roles, instance),
    mdbBueroShortcut(roles, instance),
    grueneJugendShortcut(roles, userLocale),
  ].filter((shortcut): shortcut is RoleShortcut => shortcut !== null);
  return [...shortcuts, ...extra];
}

/** Bekommt diese Rolle einen Eintrag in der Seitenleiste? Dann bietet die Rollenkarte den Schalter an. */
export function roleHasSidebarShortcut(
  role: UserRole,
  userLocale: string,
  instance: InstanceId
): boolean {
  return allRoleShortcuts([role], userLocale, instance).length > 0;
}
