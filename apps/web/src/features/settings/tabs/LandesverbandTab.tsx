/**
 * Landesverband — der Reiter für die Landesgeschäftsstelle.
 *
 * Oben steht, was die Rolle freischaltet (Notebook, Projekt, Rezepte) als
 * Schnellzugriff. Darunter, nur für LV-Admins (`landesverband_admins`), die
 * Verwaltung: Zitatgeber*innen und Lage im Land (die `{{lv:…}}`-Platzhalter in
 * den Rezepten), Vorgaben je Rezept, Sichtbarkeit und LV-weit geteilte Rezepte.
 * Was hier gespeichert wird, liest `resolveRecipeBody` beim nächsten Turn.
 *
 * Sichtbar ist der Reiter, wenn die Rolle einen Landesverband zuteilt ODER die
 * Person ausdrücklich LV-Admin ist (SettingsDialog, `onlyWith: 'landesverband'`).
 */
import { useUserLandesverbaende } from '@gruenerator/chat';
import {
  type LandesverbandShareCandidate,
  type LandesverbandSpokespersonInput,
  LANDESVERBAND_RECIPE_NOTE_MAX,
} from '@gruenerator/contracts';
import { getLandesverbandHubsByIds } from '@gruenerator/shared/agents';
import { landesverbandHubHref } from '@gruenerator/shared/marketplace';
import { Button, Input, Switch, Textarea } from '@gruenerator/ui';
import { useState, type ReactNode } from 'react';
import { FiBookOpen, FiChevronRight, FiFolder, FiLayers } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { SettingsList, SettingsListRow } from '../components/SettingsListRow';
import { SettingsRowLayout } from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';
import { useSettingsDialogStore } from '../settingsDialogStore';

import { CURRENT_INSTANCE } from '@/config/instance';
import {
  type LandesverbandSkillEntry,
  useLandesverbandContent,
  useLandesverbandDetail,
  useLandesverbandRecipeShares,
  useLandesverbandSkills,
  useMyLandesverbandAdminScopes,
  useReplaceLandesverbandSpokespeople,
  useSetLandesverbandRecipeNote,
  useSetLandesverbandSkillHidden,
  useToggleLandesverbandRecipeShare,
  useUpdateLandesverbandSituation,
} from '@/features/landesverband-admin/hooks/useLandesverbandAdmin';
import { getNotebookById } from '@/features/notebook/config/notebooksConfig';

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

function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="m-0 py-2 text-sm text-red-700 dark:text-red-300">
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
      <FiChevronRight aria-hidden size={16} className="text-foreground/40" />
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
    </SettingsSection>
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
      {save.isError && <ErrorLine>Speichern hat nicht geklappt.</ErrorLine>}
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
      {save.isError && <ErrorLine>Speichern hat nicht geklappt.</ErrorLine>}
    </SettingsSection>
  );
}

// ─── Rezepte: Vorgaben und Sichtbarkeit ─────────────────────────────────────

function RecipeRow({ lvId, skill }: { lvId: string; skill: LandesverbandSkillEntry }) {
  const setNote = useSetLandesverbandRecipeNote(lvId);
  const setHidden = useSetLandesverbandSkillHidden(lvId);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(skill.lvNote ?? '');
  const panelId = `lv-note-${skill.mention}`;

  return (
    <SettingsListRow
      mark={initials(skill.title)}
      name={skill.title}
      meta={skill.lvNote ? 'Mit Vorgaben des Landesverbands' : `@${skill.mention}`}
      badge={skill.hiddenForLv ? { label: 'Ausgeblendet', tone: 'neutral' } : undefined}
      actions={
        <>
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
      {open && (
        <form
          id={panelId}
          className="flex flex-col gap-xs pl-[46px]"
          onSubmit={(event) => {
            event.preventDefault();
            setNote.mutate(
              { mention: skill.mention, note: text.trim() || null },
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
            <span className="text-xs text-grey-500">
              {text.length} / {LANDESVERBAND_RECIPE_NOTE_MAX.toLocaleString('de-DE')}
            </span>
          </div>
          {setNote.isError && <ErrorLine>Speichern hat nicht geklappt.</ErrorLine>}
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
      description="Vorgaben ergänzen ein Rezept für alle im Landesverband. Ausgeblendete Rezepte stehen nicht mehr im Marktplatz, lassen sich per @-Erwähnung aber weiter nutzen."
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
          <select
            aria-label="Allgemeines Rezept wählen"
            className="h-9 max-w-64 rounded-md border border-grey-300 bg-background px-2 text-sm dark:border-grey-700"
            value=""
            onChange={(e) => e.target.value && setExtra([...extra, e.target.value])}
          >
            <option value="">Rezept wählen …</option>
            {others.map((s) => (
              <option key={s.mention} value={s.mention}>
                {s.title}
              </option>
            ))}
          </select>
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
  const shared = data?.shared ?? [];
  const sharedIds = new Set(shared.map((s) => s.textFormId));
  const candidates = (data?.candidates ?? []).filter((c) => !sharedIds.has(c.textFormId));

  return (
    <SettingsSection
      title={`Für ganz ${lvName} geteilt`}
      description="Eigene Rezepte oder Rezepte aus Projekten, die du verwaltest. Alle im Landesverband sehen und nutzen sie."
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
              <Button
                variant="ghost"
                size="sm"
                disabled={toggle.isPending}
                onClick={() => toggle.mutate({ textFormId: item.textFormId, shared: false })}
                aria-label={`Freigabe von ${item.title} zurücknehmen`}
              >
                Entfernen
              </Button>
            }
          />
        ))}
      </SettingsList>
      {picking && (
        <div className="py-3">
          <p className="m-0 pb-xs text-xs font-medium text-grey-600 dark:text-grey-400">
            Teilbare Rezepte
          </p>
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
                    onClick={() => toggle.mutate({ textFormId: c.textFormId, shared: true })}
                  >
                    Teilen
                  </Button>
                }
              />
            ))}
          </SettingsList>
        </div>
      )}
      {toggle.isError && <ErrorLine>Das hat nicht geklappt.</ErrorLine>}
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
        title={data ? `${data.memberCount.toLocaleString('de-DE')} im Landesverband` : '…'}
        description="Alle, deren Rolle zu diesem Landesverband gehört."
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
          <RecipesSection lvId={adminScope.id} lvName={adminScope.name} />
          <SharesSection lvId={adminScope.id} lvName={adminScope.name} />
          <MembersSection lvId={adminScope.id} />
        </>
      )}
    </div>
  );
}
