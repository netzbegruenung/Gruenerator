import { siteLegalSchema } from '@gruenerator/contracts';
import { variantPreview } from '@gruenerator/sites-design';
import { Button, Switch } from '@gruenerator/ui';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { FiCheck, FiChevronLeft, FiChevronRight } from 'react-icons/fi';

import { useDraft } from '../../../draft/SiteDraftContext';
import { rememberedLegal } from '../../../hooks/legalSaveGate';
import { type HandleCheck } from '../../../hooks/useHandleCheck';
import { useSite, useSiteLocale } from '../../../hooks/useSite';
import { useSiteChatbot } from '../../../hooks/useSiteChatbot';
import { useSiteLanguages } from '../../../hooks/useSiteLanguages';
import { useToast } from '../../../hooks/useToast';
import { useSitesSupport } from '../../../SitesContext';
import { useEditorPrefs, useMultiPage } from '../../../stores/editorPrefsStore';
import { useEditorStore, type FocusedField } from '../../../stores/editorStore';
import { handleApiError } from '../../../utils/errorHandler';
import { LegalPanel } from '../legal/LegalPanel';

import { AddressField } from './AddressField';
import { ChatbotSettings } from './ChatbotSettings';
import { DomainSettings } from './DomainSettings';
import { MenuSettings } from './MenuSettings';
import { VARIANT_LABELS, VariantPicker } from './VariantPicker';

type SettingsView = 'list' | 'farben' | 'menue' | 'adresse' | 'impressum' | 'chatbot';

/** A publish issue or a click on the page asks for a field: open the subview that holds it. */
function viewFor(field: FocusedField | null): SettingsView | null {
  if (field?.panel === 'settings' && field.path === 'nav') return 'menue';
  if (field?.panel === 'legal') return 'impressum';
  if (field?.panel === 'settings') return 'adresse';
  return null;
}

function AddressSettings() {
  const { site, publicOrigin, updateSite, isUpdating } = useSite();
  const toast = useToast();
  const saved = site ? site.subdomain : null;
  const locked = site ? site.last_published !== null : false;
  const [value, setValue] = useState<string | null>(null);
  const input = value ?? saved ?? '';
  const [state, setState] = useState<HandleCheck>('idle');

  if (!site) return null;

  const apply = async () => {
    try {
      await updateSite({ id: site.id, data: { subdomain: input.trim().toLowerCase() } });
      setValue(null);
      toast.success('Adresse übernommen');
    } catch (err) {
      handleApiError(err, toast);
    }
  };

  return (
    <div>
      <AddressField
        id="site-address"
        value={input}
        onChange={setValue}
        current={saved}
        publicOrigin={publicOrigin}
        locked={locked}
        disabled={isUpdating}
        onStateChange={setState}
      />
      {!locked && (
        <Button
          type="button"
          onClick={apply}
          disabled={state !== 'available' || isUpdating}
          className="mt-xs"
        >
          Adresse übernehmen
        </Button>
      )}
    </div>
  );
}

const CARD =
  'overflow-hidden rounded-[14px] bg-white shadow-[inset_0_0_0_1px_var(--color-grey-200)] dark:bg-grey-900 dark:shadow-[inset_0_0_0_1px_var(--color-grey-700)]';

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mb-5">
      <h3 id={id} className="mb-2 px-1 text-[15px] font-semibold text-grey-600 dark:text-grey-400">
        {title}
      </h3>
      <ul className={`${CARD} divide-y divide-grey-200 dark:divide-grey-700`}>{children}</ul>
    </section>
  );
}

/** „Mehrere Seiten“: off for a one-pager, and locked on while the site has subpages. */
function MultiPageRow() {
  const titleId = useId();
  const detailId = useId();
  const { enabled, locked } = useMultiPage();
  const setMultiPage = useEditorPrefs((s) => s.setMultiPage);
  return (
    <li className="flex min-h-[60px] items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1">
        <span id={titleId} className="block font-semibold text-foreground">
          Mehrere Seiten
        </span>
        <span id={detailId} className="block text-sm text-grey-600 dark:text-grey-400">
          {locked ? 'Bleibt an, solange es Unterseiten gibt' : 'Unterseiten neben der Startseite'}
        </span>
      </span>
      <Switch
        aria-labelledby={titleId}
        aria-describedby={detailId}
        checked={enabled}
        disabled={locked}
        onCheckedChange={setMultiPage}
      />
    </li>
  );
}

/** „Ebenen“: the block order over the preview, off until someone wants it. */
function LayersRow() {
  const titleId = useId();
  const detailId = useId();
  const layers = useEditorPrefs((s) => s.layers);
  const setLayers = useEditorPrefs((s) => s.setLayers);
  return (
    <li className="flex min-h-[60px] items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1">
        <span id={titleId} className="block font-semibold text-foreground">
          Ebenen
        </span>
        <span id={detailId} className="block text-sm text-grey-600 dark:text-grey-400">
          Reihenfolge der Bausteine über der Vorschau
        </span>
      </span>
      <Switch
        aria-labelledby={titleId}
        aria-describedby={detailId}
        checked={layers}
        onCheckedChange={setLayers}
      />
    </li>
  );
}

function Row({
  title,
  detail,
  status,
  onClick,
}: {
  title: string;
  detail?: string;
  status?: ReactNode;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-grey-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 dark:hover:bg-grey-800"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-foreground">{title}</span>
          {detail && (
            <span className="block truncate text-sm text-grey-600 dark:text-grey-400">
              {detail}
            </span>
          )}
        </span>
        {status && <span className="flex shrink-0 items-center gap-1.5 text-sm">{status}</span>}
        <FiChevronRight aria-hidden="true" className="size-5 shrink-0 text-grey-500" />
      </button>
    </li>
  );
}

/**
 * A subview: the panel's title row names it (`settingsTitle`), so it brings only the way back
 * and labels itself for screen readers by that title.
 */
function Subview({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children: ReactNode;
}) {
  const setSettingsTitle = useEditorStore((s) => s.setSettingsTitle);
  useEffect(() => {
    setSettingsTitle(title);
    return () => setSettingsTitle(null);
  }, [title, setSettingsTitle]);
  return (
    <section aria-label={title}>
      <button
        type="button"
        onClick={onBack}
        className="-ml-1 mb-3 flex min-h-11 items-center gap-1 rounded-md px-1 font-semibold text-primary-600 hover:underline focus-visible:outline-2 focus-visible:outline-primary-600 dark:text-primary-400"
      >
        <FiChevronLeft aria-hidden="true" className="size-5" />
        Einstellungen
      </button>
      {children}
    </section>
  );
}

/** Shown only while Chatbots are open to this person (the server answers 404 otherwise). */
function ChatbotRow({ siteId, onOpen }: { siteId: string; onOpen: () => void }) {
  const { data, available } = useSiteChatbot(siteId);
  if (!available) return null;
  const chatbot = data?.chatbot ?? null;
  const status = !chatbot ? null : !chatbot.enabled ? (
    <span className="text-grey-600 dark:text-grey-400">Aus</span>
  ) : chatbot.problem ? (
    <span className="font-semibold text-red-700 dark:text-red-400">Antwortet nicht</span>
  ) : (
    <span className="flex items-center gap-1 font-semibold text-primary-600 dark:text-primary-400">
      <FiCheck aria-hidden="true" className="size-4" />
      Antwortet
    </span>
  );
  return (
    <Row
      title="Chatbot"
      detail="Fragen an deine Website, beantwortet aus deinen Notebooks"
      status={status}
      onClick={onOpen}
    />
  );
}

/** „Sprachen“: on, the editor has a tab of its own for them; off, the versions rest. */
function LanguagesRows() {
  const titleId = useId();
  const detailId = useId();
  const toast = useToast();
  const openTab = useEditorStore((s) => s.openSidebarTab);
  const { data, update, isBusy } = useSiteLanguages();
  const enabled = data?.enabled ?? false;
  const toggle = async (next: boolean) => {
    try {
      await update({ enabled: next });
    } catch (err) {
      handleApiError(err, toast);
    }
  };
  return (
    <>
      <li className="flex min-h-[60px] items-center gap-3 px-4 py-2">
        <span className="min-w-0 flex-1">
          <span id={titleId} className="block font-semibold text-foreground">
            Sprachen
          </span>
          <span id={detailId} className="block text-sm text-grey-600 dark:text-grey-400">
            {!enabled && data && data.versions.length > 0
              ? 'Aus: Deine Fassungen sind offline, bleiben aber gespeichert'
              : 'Übersetzungen und Leichte Sprache'}
          </span>
        </span>
        <Switch
          aria-labelledby={titleId}
          aria-describedby={detailId}
          checked={enabled}
          disabled={!data || isBusy}
          onCheckedChange={(next) => void toggle(next)}
        />
      </li>
      {enabled && <Row title="Sprachen bearbeiten" onClick={() => openTab('sprachen')} />}
    </>
  );
}

function VariantStatus() {
  const variant = useDraft((d) => d.variant);
  const blocks = useDraft((d) => d.pages[0]?.blocks ?? []);
  const locale = useSiteLocale();
  const colours = [...new Set(variantPreview(blocks, variant, locale).map((b) => b.colour))].slice(
    0,
    3
  );
  return (
    <>
      <span aria-hidden="true" className="flex -space-x-1">
        {colours.map((colour) => (
          <span
            key={colour}
            className="size-4 rounded-full ring-2 ring-white dark:ring-grey-900"
            style={{ backgroundColor: colour, boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.12)' }}
          />
        ))}
      </span>
      <span className="text-grey-600 dark:text-grey-400">{VARIANT_LABELS[variant]}</span>
    </>
  );
}

/**
 * The settings as a grouped list (Aussehen, Website, Hilfe); each row opens its subview in the
 * same panel. Address and Impressum are admin-only (the server refuses them otherwise).
 */
export function SettingsPanel() {
  const { site, role, publicOrigin } = useSite();
  const openSupport = useSitesSupport();
  const focusedField = useEditorStore((s) => s.focusedField);
  const isAdmin = role === 'admin';
  // The menu is open to everyone who edits; address and Impressum are admin-only.
  const allowed = (view: SettingsView | null) =>
    view === 'menue' || (isAdmin && view !== null) ? view : null;
  const [view, setView] = useState<SettingsView>(() => allowed(viewFor(focusedField)) ?? 'list');

  // A new focus request while the panel is open switches to its subview (state from props).
  const [seenField, setSeenField] = useState(focusedField);
  if (focusedField !== seenField) {
    setSeenField(focusedField);
    const next = allowed(viewFor(focusedField));
    if (next) setView(next);
  }

  if (!site) return null;
  const back = () => setView('list');

  let content: ReactNode;
  if (view === 'farben') {
    content = (
      <Subview title="Farben" onBack={back}>
        <VariantPicker />
      </Subview>
    );
  } else if (view === 'menue') {
    content = (
      <Subview title="Menü" onBack={back}>
        <MenuSettings />
      </Subview>
    );
  } else if (view === 'adresse' && isAdmin) {
    content = (
      <Subview title="Adresse" onBack={back}>
        <AddressSettings />
        <DomainSettings siteId={site.id} />
      </Subview>
    );
  } else if (view === 'chatbot' && isAdmin) {
    content = (
      <Subview title="Chatbot" onBack={back}>
        <ChatbotSettings siteId={site.id} siteTitle={site.site_title} />
      </Subview>
    );
  } else if (view === 'impressum' && isAdmin) {
    content = (
      <Subview title="Impressum" onBack={back}>
        <LegalPanel />
      </Subview>
    );
  } else {
    const legalComplete = siteLegalSchema.safeParse(
      rememberedLegal(site.id) ?? site.legal ?? {}
    ).success;
    const host = (publicOrigin ?? '').replace(/^https?:\/\//, '');
    content = (
      <>
        <Group id="settings-group-look" title="Aussehen">
          <Row title="Farben" status={<VariantStatus />} onClick={() => setView('farben')} />
          <Row
            title="Menü"
            detail="Punkte umbenennen oder ausblenden"
            onClick={() => setView('menue')}
          />
        </Group>
        <Group id="settings-group-pages" title="Seiten">
          <MultiPageRow />
          <LayersRow />
        </Group>
        {isAdmin && (
          <Group id="settings-group-site" title="Website">
            <Row
              title="Adresse"
              detail={`${host}/${site.subdomain}`}
              status={
                site.last_published !== null ? (
                  <span className="text-grey-600 dark:text-grey-400">Steht fest</span>
                ) : null
              }
              onClick={() => setView('adresse')}
            />
            <Row
              title="Impressum"
              status={
                legalComplete ? (
                  <span className="flex items-center gap-1 font-semibold text-primary-600 dark:text-primary-400">
                    <FiCheck aria-hidden="true" className="size-4" />
                    Ausgefüllt
                  </span>
                ) : (
                  <span className="font-semibold text-red-700 dark:text-red-400">Fehlt</span>
                )
              }
              onClick={() => setView('impressum')}
            />
            <ChatbotRow siteId={site.id} onOpen={() => setView('chatbot')} />
            <LanguagesRows />
          </Group>
        )}
        {openSupport && (
          <Group id="settings-group-help" title="Hilfe">
            <Row title="Support" detail="Frage stellen oder Problem melden" onClick={openSupport} />
          </Group>
        )}
      </>
    );
  }

  // Light grey behind the white cards, edge to edge of the panel (its padding is p-3, on a
  // phone px-5 pt-4 pb-5).
  return (
    <div className="-m-3 flex-1 bg-grey-50 p-3 max-canvas-mobile:-mx-5 max-canvas-mobile:-mt-4 max-canvas-mobile:-mb-5 max-canvas-mobile:px-5 max-canvas-mobile:pt-4 max-canvas-mobile:pb-5 dark:bg-grey-950">
      {content}
    </div>
  );
}
