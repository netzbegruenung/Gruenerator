/**
 * Landesverband — der Reiter für die Landesgeschäftsstelle.
 *
 * Oben steht, was die Rolle freischaltet (Notebook, Projekt, Rezepte) als
 * Schnellzugriff. Darunter, nur für LV-Admins (`landesverband_admins`), die
 * Verwaltung: Zitatgeber*innen und Lage im Land (die `{{lv:…}}`-Platzhalter in
 * den Rezepten), die Abschnitte der eigenen Rezepte, Vorgaben je Rezept,
 * Sichtbarkeit und LV-weit geteilte Rezepte.
 * Was hier gespeichert wird, liest `resolveRecipeBody` beim nächsten Turn.
 *
 * Sichtbar ist der Reiter, wenn die Rolle einen Landesverband zuteilt ODER die
 * Person ausdrücklich LV-Admin ist (SettingsDialog, `onlyWith: 'landesverband'`).
 */
import { useUserLandesverbaende } from '@gruenerator/chat';
import { useUserProfileStore } from '@gruenerator/chat/stores';
import {
  type LandesverbandAudience,
  type LandesverbandRecipeSection,
  type LandesverbandRecipeSectionHistoryEntry,
  type LandesverbandShareCandidate,
  type LandesverbandSpokespersonInput,
  LANDESVERBAND_RECIPE_NOTE_MAX,
  LANDESVERBAND_RECIPE_SECTION_MAX,
} from '@gruenerator/contracts';
import { getLandesverbandHubsByIds, landesverbandIdsForRoles } from '@gruenerator/shared/agents';
import { landesverbandHubHref } from '@gruenerator/shared/marketplace';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
  useAnnouncement,
} from '@gruenerator/ui';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { FiBookOpen, FiChevronRight, FiFolder, FiLayers } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { SettingsList, SettingsListRow } from '../components/SettingsListRow';
import { SettingsRowLayout } from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';
import { useSettingsDialogStore } from '../settingsDialogStore';

import NotebookPrioritiesSection from './NotebookPrioritiesSection';
import ReisekostenVorgabeEditor from './ReisekostenVorgabeEditor';

import { CURRENT_INSTANCE } from '@/config/instance';
import {
  type LandesverbandSkillEntry,
  useLandesverbandContent,
  useLandesverbandDetail,
  useLandesverbandRecipeSections,
  useLandesverbandRecipeShares,
  useLandesverbandSkills,
  useMyLandesverbandAdminScopes,
  useReplaceLandesverbandSpokespeople,
  useSetLandesverbandRecipeNote,
  useSetLandesverbandRecipeSection,
  useSetLandesverbandSkillHidden,
  useToggleLandesverbandRecipeShare,
  useUpdateLandesverbandSituation,
} from '@/features/landesverband-admin/hooks/useLandesverbandAdmin';
import { getNotebookById } from '@/features/notebook/config/notebooksConfig';
import { useVorgaben } from '@/features/reisekosten/vorgaben';
import { useSetUserDefault, useUserDefault } from '@/features/user-defaults/userDefaultsQueries';

/** Die Landesverbände, die diese Person ausdrücklich verwaltet — ohne den
 * „alle"-Zugriff der Instanz-Admins, der hier nur Rauschen wäre. */
function useAssignedLandesverbandScopes() {
  const { data } = useMyLandesverbandAdminScopes();
  return data?.filter((scope) => scope.assigned === true) ?? null;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

function ErrorLine({ children, announce = false }: { children: ReactNode; announce?: boolean }) {
  useAnnouncement(announce && typeof children === 'string' ? children : '', 'assertive');
  return (
    <p
      role={announce ? undefined : 'alert'}
      className="m-0 py-2 text-sm text-red-700 dark:text-red-300"
    >
      {children}
    </p>
  );
}

// ─── Schnellzugriff ─────────────────────────────────────────────────────────

function QuickTile({
  icon,
  title,
  meta,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  meta: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 items-center gap-sm rounded-lg border border-grey-200 px-sm py-2.5 text-left transition-colors hover:bg-hover-alt dark:border-grey-800"
    >
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-100 text-primary-700 dark:bg-primary-950 dark:text-primary-200"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="block truncate text-xs text-grey-500 dark:text-grey-400">{meta}</span>
      </span>
      <FiChevronRight aria-hidden size={16} className="text-muted-foreground" />
    </button>
  );
}

function QuickAccess({ lvIds }: { lvIds: readonly string[] }) {
  const navigate = useNavigate();
  const closeSettings = useSettingsDialogStore((s) => s.close);
  const hub = getLandesverbandHubsByIds(lvIds, CURRENT_INSTANCE)[0];
  if (!hub) return null;
  const goTo = (to: string) => {
    closeSettings();
    void navigate(to);
  };
  const notebookPath = getNotebookById(hub.notebookId)?.path;

  return (
    <SettingsSection
      title="Dein Landesverband"
      description={
        <>
          Über deine Rolle in der Landesgeschäftsstelle sind dir die Inhalte von{' '}
          <strong>{hub.name}</strong> zugeteilt.
        </>
      }
    >
      <div className="grid gap-sm pt-sm sm:grid-cols-3">
        {notebookPath && (
          <QuickTile
            icon={<FiBookOpen size={16} />}
            title="Notebook"
            meta={`Wissen von ${hub.name}`}
            onClick={() => goTo(notebookPath)}
          />
        )}
        <QuickTile
          icon={<FiFolder size={16} />}
          title="Projekt"
          meta="Gemeinsam mit der LGS"
          onClick={() => goTo('/projekte')}
        />
        <QuickTile
          icon={<FiLayers size={16} />}
          title="Rezepte"
          meta={`Für ${hub.title}`}
          onClick={() => goTo(landesverbandHubHref(hub.slug))}
        />
      </div>
      <SidebarShortcutRow lvId={hub.lvId} />
    </SettingsSection>
  );
}

/**
 * Derselbe Schalter wie auf der Rollenkarte: er setzt `showInSidebar` an den
 * Rollen, die diesem Verband zugeteilt sind. Sichtbar heißt „mindestens eine
 * dieser Rollen zeigt ihn"; Standard ist „anzeigen", dann bleibt das Feld weg.
 */
function SidebarShortcutRow({ lvId }: { lvId: string }) {
  const locale = useUserProfileStore((s) => s.locale);
  const { value: roles } = useUserDefault('profile', 'roles');
  const setRoles = useSetUserDefault<'profile', 'roles'>();
  const all = roles ?? [];
  const forLv = (role: (typeof all)[number]) =>
    landesverbandIdsForRoles([role], locale).includes(lvId);
  if (!all.some(forLv)) return null;
  const shown = all.some((role) => forLv(role) && role.showInSidebar !== false);

  return (
    <SettingsRowLayout
      title="In der Seitenleiste"
      description="Eintrag mit Notebook, Projekt und Rezepten in der linken Leiste."
    >
      <Switch
        aria-label="Landesverband in der Seitenleiste zeigen"
        checked={shown}
        disabled={setRoles.isPending}
        onCheckedChange={(show) =>
          setRoles.mutate({
            generator: 'profile',
            key: 'roles',
            value: all.map((role) => {
              if (!forLv(role)) return role;
              const { showInSidebar: _previous, ...rest } = role;
              return show ? rest : { ...rest, showInSidebar: false };
            }),
          })
        }
      />
    </SettingsRowLayout>
  );
}

// ─── Landesvorsitz / Zitatgeber*innen ───────────────────────────────────────

const EMPTY_PERSON: LandesverbandSpokespersonInput = { name: '', roleTitle: '', note: null };

function SpokespeopleSection({ lvId, lvName }: { lvId: string; lvName: string }) {
  const { data, isPending } = useLandesverbandContent(lvId);
  const save = useReplaceLandesverbandSpokespeople(lvId);
  const [draft, setDraft] = useState<LandesverbandSpokespersonInput | null>(null);
  const people = data?.spokespeople ?? [];
  const asInput = people.map(({ name, roleTitle, note }) => ({ name, roleTitle, note }));

  const commit = (next: LandesverbandSpokespersonInput[]) =>
    save.mutate(next, { onSuccess: () => setDraft(null) });

  return (
    <SettingsSection
      title="Landesvorsitz"
      description={`Wer in Pressemitteilungen von ${lvName} zitiert wird. Die Rezepte nennen ausschließlich diese Personen.`}
      aside={
        draft === null && (
          <Button variant="outline" size="sm" onClick={() => setDraft(EMPTY_PERSON)}>
            Hinzufügen
          </Button>
        )
      }
    >
      <SettingsList
        isEmpty={!isPending && people.length === 0 && draft === null}
        empty="Noch niemand hinterlegt. Ohne Eintrag setzen die Rezepte einen Platzhalter statt eines Namens."
      >
        {people.map((person, index) => (
          <SettingsListRow
            key={person.id}
            mark={initials(person.name)}
            name={person.name}
            meta={[person.roleTitle, person.note].filter(Boolean).join(' · ')}
            actions={
              <Button
                variant="ghost"
                size="sm"
                disabled={save.isPending}
                onClick={() => commit(asInput.filter((_, i) => i !== index))}
                aria-label={`${person.name} entfernen`}
              >
                Entfernen
              </Button>
            }
          />
        ))}
      </SettingsList>
      {draft !== null && (
        <form
          className="grid gap-sm py-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            commit([...asInput, { ...draft, note: draft.note?.trim() || null }]);
          }}
        >
          <Input
            aria-label="Name"
            placeholder="Name"
            required
            maxLength={120}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <Input
            aria-label="Funktion"
            placeholder="Funktion, z. B. Landesvorsitzende"
            required
            maxLength={160}
            value={draft.roleTitle}
            onChange={(e) => setDraft({ ...draft, roleTitle: e.target.value })}
          />
          <Input
            aria-label="Hinweis"
            placeholder="Hinweis (optional), z. B. Themen"
            maxLength={300}
            className="sm:col-span-2"
            value={draft.note ?? ''}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
          <div className="flex gap-xs sm:col-span-2">
            <Button type="submit" size="sm" disabled={save.isPending}>
              Speichern
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
              Abbrechen
            </Button>
          </div>
        </form>
      )}
      {save.isError && <ErrorLine announce>Speichern hat nicht geklappt.</ErrorLine>}
    </SettingsSection>
  );
}

// ─── Lage im Land ───────────────────────────────────────────────────────────

function SituationSection({ lvId }: { lvId: string }) {
  const { data } = useLandesverbandContent(lvId);
  const save = useUpdateLandesverbandSituation(lvId);
  const [edits, setEdits] = useState<{
    headOfGovernment?: string;
    coalition?: string;
  }>({});
  if (!data) return null;
  const s = data.situation;
  const head = edits.headOfGovernment ?? s.headOfGovernment ?? '';
  const coalition = edits.coalition ?? s.coalition ?? '';
  const dirty = edits.headOfGovernment !== undefined || edits.coalition !== undefined;

  const persist = (inStateParliament: boolean | null) =>
    save.mutate(
      {
        headOfGovernment: head.trim() || null,
        coalition: coalition.trim() || null,
        inStateParliament,
      },
      { onSuccess: () => setEdits({}) }
    );

  return (
    <SettingsSection
      title="Lage im Land"
      description="Damit Rezepte Regierung und Opposition richtig benennen."
      aside={
        dirty && (
          <Button size="sm" disabled={save.isPending} onClick={() => persist(s.inStateParliament)}>
            Speichern
          </Button>
        )
      }
    >
      <SettingsRowLayout title="Regierungschef*in">
        <Input
          aria-label="Regierungschef*in"
          className="w-64"
          maxLength={200}
          value={head}
          onChange={(e) => setEdits({ ...edits, headOfGovernment: e.target.value })}
        />
      </SettingsRowLayout>
      <SettingsRowLayout title="Koalition">
        <Input
          aria-label="Koalition"
          className="w-64"
          maxLength={200}
          value={coalition}
          onChange={(e) => setEdits({ ...edits, coalition: e.target.value })}
        />
      </SettingsRowLayout>
      <SettingsRowLayout title="Im Landtag vertreten">
        <Switch
          aria-label="Grüne im Landtag vertreten"
          checked={s.inStateParliament === true}
          disabled={save.isPending}
          onCheckedChange={(checked) => persist(checked)}
        />
      </SettingsRowLayout>
      {save.isError && <ErrorLine announce>Speichern hat nicht geklappt.</ErrorLine>}
    </SettingsSection>
  );
}

// ─── Rezepte: Vorgaben und Sichtbarkeit ─────────────────────────────────────

const AUDIENCE_LABEL: Record<LandesverbandAudience, string> = {
  members: 'Alle im Landesverband',
  lgs: 'Nur Landesgeschäftsstelle',
};

/** Reichweite einer Vorgabe oder Freigabe. „Landesgeschäftsstelle" heißt: aktiv
 * im LV-Projekt — automatisch nur mit LGS-Rolle und bestätigter LV-Mail. */
function AudienceSelect({
  value,
  onChange,
  label,
  disabled,
}: {
  value: LandesverbandAudience;
  onChange: (audience: LandesverbandAudience) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as LandesverbandAudience)}
    >
      <SelectTrigger size="sm" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(AUDIENCE_LABEL) as LandesverbandAudience[]).map((key) => (
          <SelectItem key={key} value={key}>
            {AUDIENCE_LABEL[key]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ─── Abschnitte eines eigenen Rezepts ───────────────────────────────────────

const RecipeMarkdownEditor = lazy(() => import('./RecipeMarkdownEditor'));

/** Verlaufszeile ohne Markdown-Zeichen. */
const plainPreview = (markdown: string) =>
  markdown
    .replace(/[*`_\\]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 120);

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

function SectionEditor({
  lvId,
  mention,
  section,
  history,
}: {
  lvId: string;
  mention: string;
  section: LandesverbandRecipeSection;
  history: LandesverbandRecipeSectionHistoryEntry[];
}) {
  const save = useSetLandesverbandRecipeSection(lvId, mention);
  const current = section.lvText ?? section.defaultText;
  const [text, setText] = useState(current);
  // Der Editor ist ungesteuert: neuer Inhalt von außen (Verlauf) hängt ihn neu ein.
  const [loaded, setLoaded] = useState({ text: current, version: 0 });
  const [showHistory, setShowHistory] = useState(false);
  const titleId = `lv-section-${mention}-${section.key}`;
  const tooLong = text.length > LANDESVERBAND_RECIPE_SECTION_MAX;
  const dirty = text.trim() !== current.trim();
  const load = (next: string) => {
    setText(next);
    setLoaded((prev) => ({ text: next, version: prev.version + 1 }));
  };
  const persist = (next: string | null) =>
    save.mutate(
      { sectionKey: section.key, text: next },
      { onSuccess: () => load(next?.trim() || section.defaultText) }
    );

  return (
    <div className="flex flex-col gap-xs rounded-md border border-grey-200 p-sm dark:border-grey-800">
      <div className="flex flex-wrap items-baseline justify-between gap-xs">
        <span id={titleId} className="text-sm font-semibold">
          {section.title}
        </span>
        <span className="text-xs text-grey-600 dark:text-grey-400">
          {section.lvText && section.updatedAt
            ? `Angepasst${section.updatedByName ? ` von ${section.updatedByName}` : ''} am ${formatDate(section.updatedAt)}`
            : 'Grünerator-Vorlage'}
        </span>
      </div>
      {section.defaultChanged && (
        <p className="m-0 text-xs text-amber-800 dark:text-amber-300">
          Die Grünerator-Vorlage für diesen Abschnitt wurde geändert, seit ihr ihn angepasst habt.
          Vergleicht sie unten mit eurem Text.
        </p>
      )}
      <Suspense fallback={<div className="h-24 rounded-md bg-grey-50 dark:bg-grey-900" />}>
        <RecipeMarkdownEditor
          key={loaded.version}
          initialMarkdown={loaded.text}
          onChange={setText}
          labelledBy={titleId}
          placeholder={
            section.defaultText
              ? undefined
              : 'Die Vorlage ist hier leer. Beschreibt, was für euren Landesverband gilt – etwa Selbstbezeichnung, Ton oder typische Themen.'
          }
        />
      </Suspense>
      <div className="flex flex-wrap items-center gap-xs">
        <Button
          size="sm"
          disabled={!dirty || tooLong || save.isPending}
          onClick={() => persist(text)}
        >
          Speichern
        </Button>
        {section.lvText !== null && (
          <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => persist(null)}>
            Auf Vorlage zurücksetzen
          </Button>
        )}
        {history.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showHistory}
            onClick={() => setShowHistory(!showHistory)}
          >
            Verlauf ({history.length})
          </Button>
        )}
        <span
          className={`ml-auto text-xs ${tooLong ? 'text-red-700 dark:text-red-300' : 'text-grey-500'}`}
        >
          {text.length.toLocaleString('de-DE')} /{' '}
          {LANDESVERBAND_RECIPE_SECTION_MAX.toLocaleString('de-DE')}
        </span>
      </div>
      {save.isError && <ErrorLine announce>Speichern hat nicht geklappt.</ErrorLine>}
      {section.lvText !== null && section.defaultText && (
        <details className="text-xs">
          <summary className="cursor-pointer text-grey-600 dark:text-grey-400">
            Grünerator-Vorlage anzeigen
          </summary>
          <div id={`${titleId}-vorlage`} className="mt-xs flex flex-col gap-xs">
            <Suspense fallback={null}>
              <RecipeMarkdownEditor
                readOnly
                initialMarkdown={section.defaultText}
                labelledBy={`${titleId}-vorlage`}
              />
            </Suspense>
            <div>
              <Button variant="ghost" size="sm" onClick={() => load(section.defaultText)}>
                Vorlage in den Editor übernehmen
              </Button>
            </div>
          </div>
        </details>
      )}
      {showHistory && (
        <ul className="m-0 flex list-none flex-col gap-xs p-0 text-xs">
          {history.map((entry) => (
            <li
              key={entry.createdAt}
              className="flex items-start justify-between gap-xs border-t border-grey-200 pt-xs dark:border-grey-800"
            >
              <span className="text-grey-600 dark:text-grey-400">
                {formatDate(entry.createdAt)}
                {entry.byName ? ` · ${entry.byName}` : ''} ·{' '}
                {entry.text === null ? 'auf Vorlage zurückgesetzt' : `${plainPreview(entry.text)}…`}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => load(entry.text ?? section.defaultText)}
              >
                Übernehmen
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Die Abschnitte, die der Verband an seinem Rezept selbst pflegt. Was nicht
 * darin steht (Arbeitsweise, Quellenprüfung, Zitatgeber*innen, Lage), bleibt
 * Teil der Grünerator-Vorlage. */
function RecipeSectionsPanel({ lvId, mention, id }: { lvId: string; mention: string; id: string }) {
  const { data, isPending, isError } = useLandesverbandRecipeSections(lvId, mention);
  const navigate = useNavigate();
  const closeSettings = useSettingsDialogStore((s) => s.close);

  return (
    <div id={id} className="flex flex-col gap-sm pl-[46px]">
      <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
        Diese Abschnitte gehören eurem Landesverband: Euer Text ersetzt die Grünerator-Vorlage für
        alle, die das Rezept nutzen. Arbeitsweise, Quellenprüfung, Zitatgeber*innen und Lage im Land
        bleiben fest.
      </p>
      {isPending && <p className="m-0 text-xs text-grey-500">Lädt …</p>}
      {isError && <ErrorLine>Abschnitte konnten nicht geladen werden.</ErrorLine>}
      {data?.sections.map((section) => (
        <SectionEditor
          key={`${section.key}:${section.lvText ?? ''}`}
          lvId={lvId}
          mention={mention}
          section={section}
          history={data.history.filter((entry) => entry.sectionKey === section.key)}
        />
      ))}
      {data && (
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              closeSettings();
              void navigate(`/chat?rezept=${encodeURIComponent(mention)}`);
            }}
          >
            Im Chat ausprobieren
          </Button>
        </div>
      )}
    </div>
  );
}

function RecipeRow({ lvId, skill }: { lvId: string; skill: LandesverbandSkillEntry }) {
  const setNote = useSetLandesverbandRecipeNote(lvId);
  const setHidden = useSetLandesverbandSkillHidden(lvId);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(skill.lvNote ?? '');
  const [audience, setAudience] = useState<LandesverbandAudience>(
    skill.lvNoteAudience ?? 'members'
  );
  const panelId = `lv-note-${skill.mention}`;
  const sectionsId = `lv-sections-${skill.mention}`;
  const editable = skill.editableSections ?? 0;
  const customized = skill.customizedSections ?? 0;
  const meta = [
    customized > 0 ? `${customized} von ${editable} Abschnitten angepasst` : null,
    skill.lvNote
      ? skill.lvNoteAudience === 'lgs'
        ? 'Mit Vorgaben · nur Landesgeschäftsstelle'
        : 'Mit Vorgaben des Landesverbands'
      : null,
  ].filter(Boolean);

  return (
    <SettingsListRow
      mark={initials(skill.title)}
      name={skill.title}
      meta={meta.length > 0 ? meta.join(' · ') : `@${skill.mention}`}
      badge={skill.hiddenForLv ? { label: 'Ausgeblendet', tone: 'neutral' } : undefined}
      actions={
        <>
          {editable > 0 && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={editing}
              aria-controls={sectionsId}
              onClick={() => setEditing(!editing)}
            >
              Bearbeiten
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
          >
            Vorgaben
          </Button>
          <Switch
            aria-label={`${skill.title} für den Landesverband anzeigen`}
            checked={!skill.hiddenForLv}
            disabled={skill.hiddenGlobally || setHidden.isPending}
            onCheckedChange={(checked) =>
              setHidden.mutate({ mention: skill.mention, hidden: !checked })
            }
          />
        </>
      }
    >
      {editing && <RecipeSectionsPanel lvId={lvId} mention={skill.mention} id={sectionsId} />}
      {open && (
        <form
          id={panelId}
          className="flex flex-col gap-xs pl-[46px]"
          onSubmit={(event) => {
            event.preventDefault();
            setNote.mutate(
              { mention: skill.mention, note: text.trim() || null, audience },
              { onSuccess: () => setOpen(false) }
            );
          }}
        >
          <label htmlFor={`${panelId}-text`} className="text-xs text-grey-600 dark:text-grey-400">
            Vorgaben des Landesverbands — gilt zusätzlich zum Rezept, auch für persönlich angepasste
            Fassungen.
          </label>
          <Textarea
            id={`${panelId}-text`}
            rows={4}
            maxLength={LANDESVERBAND_RECIPE_NOTE_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex items-center gap-xs">
            <Button type="submit" size="sm" disabled={setNote.isPending}>
              Speichern
            </Button>
            <AudienceSelect label="Vorgaben gelten für" value={audience} onChange={setAudience} />
            <span className="text-xs text-grey-500">
              {text.length} / {LANDESVERBAND_RECIPE_NOTE_MAX.toLocaleString('de-DE')}
            </span>
          </div>
          {setNote.isError && <ErrorLine announce>Speichern hat nicht geklappt.</ErrorLine>}
        </form>
      )}
    </SettingsListRow>
  );
}

function RecipesSection({ lvId, lvName }: { lvId: string; lvName: string }) {
  const { data, isPending, isError } = useLandesverbandSkills(lvId);
  const [extra, setExtra] = useState<string[]>([]);
  const skills = data ?? [];
  const shown = skills.filter((s) => s.ownedByLv || s.lvNote || extra.includes(s.mention));
  const others = skills.filter((s) => !shown.includes(s));

  return (
    <SettingsSection
      title={`Rezepte für ${lvName}`}
      description="Eure eigenen Rezepte könnt ihr abschnittsweise selbst bearbeiten. Vorgaben ergänzen ein Rezept für alle im Landesverband. Ausgeblendete Rezepte stehen nicht mehr im Marktplatz, lassen sich per @-Erwähnung aber weiter nutzen."
    >
      {isError && <ErrorLine>Rezepte konnten nicht geladen werden.</ErrorLine>}
      <SettingsList
        isEmpty={!isPending && shown.length === 0}
        empty="Dieser Landesverband hat keine eigenen Rezepte. Du kannst unten Vorgaben für ein allgemeines Rezept anlegen."
      >
        {shown.map((skill) => (
          <RecipeRow key={skill.mention} lvId={lvId} skill={skill} />
        ))}
      </SettingsList>
      {others.length > 0 && (
        <SettingsRowLayout
          title="Allgemeines Rezept ergänzen"
          description="Etwa Vorgaben für die allgemeine Pressemitteilung."
        >
          {/* Ein Auswählen ergänzt die Liste; der Wert bleibt leer, damit das Feld
              danach wieder „Rezept wählen …" zeigt. */}
          <Select value="" onValueChange={(mention) => setExtra([...extra, mention])}>
            <SelectTrigger aria-label="Allgemeines Rezept wählen" className="w-64 max-w-full">
              <SelectValue placeholder="Rezept wählen …" />
            </SelectTrigger>
            <SelectContent>
              {others.map((s) => (
                <SelectItem key={s.mention} value={s.mention}>
                  {s.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsRowLayout>
      )}
    </SettingsSection>
  );
}

// ─── Für den ganzen Landesverband geteilt ───────────────────────────────────

function candidateMeta(candidate: LandesverbandShareCandidate): string {
  if (candidate.isPrivate) return 'Privat — erst teilbar, wenn es „Mit Anmeldung" sichtbar ist';
  return candidate.groupName ? `Aus Projekt ${candidate.groupName}` : 'Dein Rezept';
}

function SharesSection({ lvId, lvName }: { lvId: string; lvName: string }) {
  const { data, isPending, isError } = useLandesverbandRecipeShares(lvId);
  const toggle = useToggleLandesverbandRecipeShare(lvId);
  const [picking, setPicking] = useState(false);
  const [pickAudience, setPickAudience] = useState<LandesverbandAudience>('members');
  const shared = data?.shared ?? [];
  const sharedIds = new Set(shared.map((s) => s.textFormId));
  const candidates = (data?.candidates ?? []).filter((c) => !sharedIds.has(c.textFormId));

  return (
    <SettingsSection
      title={`Für ganz ${lvName} geteilt`}
      description="Eigene Rezepte oder Rezepte aus Projekten, die du verwaltest — für alle im Landesverband oder nur für die Landesgeschäftsstelle."
      aside={
        <Button variant="outline" size="sm" onClick={() => setPicking(!picking)}>
          {picking ? 'Fertig' : 'Hinzufügen'}
        </Button>
      }
    >
      {isError && <ErrorLine>Geteilte Rezepte konnten nicht geladen werden.</ErrorLine>}
      <SettingsList
        isEmpty={!isPending && shared.length === 0}
        empty="Noch nichts mit dem ganzen Landesverband geteilt."
      >
        {shared.map((item) => (
          <SettingsListRow
            key={item.textFormId}
            mark={initials(item.title)}
            name={item.title}
            meta={
              item.sourceGroupName
                ? `Aus Projekt ${item.sourceGroupName}`
                : (item.ownerName ?? `@${item.mention}`)
            }
            actions={
              <>
                <AudienceSelect
                  label={`${item.title} geteilt mit`}
                  value={item.audience}
                  disabled={toggle.isPending}
                  onChange={(next) =>
                    toggle.mutate({ textFormId: item.textFormId, audience: next })
                  }
                />
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate({ textFormId: item.textFormId, audience: null })}
                  aria-label={`Freigabe von ${item.title} zurücknehmen`}
                >
                  Entfernen
                </Button>
              </>
            }
          />
        ))}
      </SettingsList>
      {picking && (
        <div className="py-3">
          <div className="flex items-center justify-between gap-xs pb-xs">
            <p className="m-0 text-xs font-medium text-grey-600 dark:text-grey-400">
              Teilbare Rezepte
            </p>
            <AudienceSelect label="Teilen mit" value={pickAudience} onChange={setPickAudience} />
          </div>
          <SettingsList isEmpty={candidates.length === 0} empty="Nichts weiter zum Teilen.">
            {candidates.map((c) => (
              <SettingsListRow
                key={c.textFormId}
                mark={initials(c.title)}
                name={c.title}
                meta={candidateMeta(c)}
                actions={
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={c.isPrivate || toggle.isPending}
                    onClick={() =>
                      toggle.mutate({ textFormId: c.textFormId, audience: pickAudience })
                    }
                  >
                    Teilen
                  </Button>
                }
              />
            ))}
          </SettingsList>
        </div>
      )}
      {toggle.isError && <ErrorLine announce>Das hat nicht geklappt.</ErrorLine>}
    </SettingsSection>
  );
}

// ─── Nutzer*innen ───────────────────────────────────────────────────────────

function MembersSection({ lvId }: { lvId: string }) {
  const { data } = useLandesverbandDetail(lvId);
  const navigate = useNavigate();
  const closeSettings = useSettingsDialogStore((s) => s.close);
  return (
    <SettingsSection title="Nutzer*innen">
      <SettingsRowLayout
        title={data ? `${data.memberCount.toLocaleString('de-DE')} auf Landesebene` : '…'}
        description="Alle mit einer Rolle auf Landesebene in diesem Land. Kreis- und Ortsverbände zählen nicht mit."
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            closeSettings();
            void navigate(`/admin/landesverband/${encodeURIComponent(lvId)}/nutzer`);
          }}
        >
          Liste
        </Button>
      </SettingsRowLayout>
    </SettingsSection>
  );
}

// ─── Reisekosten-Formular ───────────────────────────────────────────────────

function ReisekostenFormularSection({ lvId, lvName }: { lvId: string; lvName: string }) {
  const { data, isPending, isError } = useVorgaben(lvId);
  return (
    <SettingsSection
      title="Reisekosten-Formular"
      description={`Das Formular und die Sätze für Reisekostenabrechnungen aller in ${lvName}.`}
      aside={
        <span className="rounded-full bg-primary-100 px-2 py-0.5 text-[11px] font-semibold text-primary-700 dark:bg-primary-950 dark:text-primary-200">
          Experimentell
        </span>
      }
    >
      {isPending && <p className="m-0 py-3.5 text-sm text-grey-500">Lädt …</p>}
      {isError && <ErrorLine>Das Formular konnte nicht geladen werden.</ErrorLine>}
      {data && (
        <ReisekostenVorgabeEditor
          ebene="gliederung"
          gliederungOverride={lvId}
          vorgabe={data.landesverband}
          titel={`Für alle in ${lvName} hinterlegen`}
        />
      )}
    </SettingsSection>
  );
}

// ─── Reiter ─────────────────────────────────────────────────────────────────

export default function LandesverbandTab() {
  const { lvIds } = useUserLandesverbaende();
  const scopes = useAssignedLandesverbandScopes();
  // Wer zugleich über die Rolle zugeteilt ist, verwaltet zuerst diesen Verband.
  const adminScope = scopes?.find((scope) => lvIds?.includes(scope.id)) ?? scopes?.[0] ?? null;

  return (
    <div className="flex flex-col gap-8">
      {lvIds && lvIds.length > 0 && <QuickAccess lvIds={lvIds} />}

      {adminScope && (
        <>
          <div className="flex items-center gap-sm text-xs font-medium text-grey-500 dark:text-grey-400">
            <span>Verwaltung von {adminScope.name} · nur für LV-Admins</span>
            <span aria-hidden className="h-px flex-1 bg-grey-200 dark:bg-grey-800" />
          </div>
          <SpokespeopleSection lvId={adminScope.id} lvName={adminScope.name} />
          <SituationSection lvId={adminScope.id} />
          <NotebookPrioritiesSection lvId={adminScope.id} />
          <RecipesSection lvId={adminScope.id} lvName={adminScope.name} />
          <SharesSection lvId={adminScope.id} lvName={adminScope.name} />
          <ReisekostenFormularSection lvId={adminScope.id} lvName={adminScope.name} />
          <MembersSection lvId={adminScope.id} />
        </>
      )}
    </div>
  );
}
