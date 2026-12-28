import { siteLegalSchema } from '@gruenerator/contracts';
import { variantPreview } from '@gruenerator/sites-design';
import { Button, cn, Switch } from '@gruenerator/ui';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { FiCheck, FiChevronLeft, FiChevronRight } from 'react-icons/fi';

import { useBlogEnabled } from '../../../blog/useBlogEnabled';
import { useDraft } from '../../../draft/SiteDraftContext';
import {
  DeleteSiteDialog,
  PUBLISH_ADMINS_ONLY,
  UnpublishSiteDialog,
} from '../../../editor/publish/DeleteSiteDialog';
import { rememberedLegal } from '../../../hooks/legalSaveGate';
import { type HandleCheck } from '../../../hooks/useHandleCheck';
import { useSite, useSiteLocale, type SiteData } from '../../../hooks/useSite';
import { useSiteChatbot } from '../../../hooks/useSiteChatbot';
import { useSiteLanguages } from '../../../hooks/useSiteLanguages';
import { useSiteLifecycle } from '../../../hooks/useSiteLifecycle';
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

/** A part of the editor the site can do without: a switch, and what it is for. */
function SwitchRow({
  title,
  detail,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  detail: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const titleId = useId();
  const detailId = useId();
  return (
    <li className="flex min-h-[60px] items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1">
        <span id={titleId} className="block font-semibold text-foreground">
          {title}
        </span>
        <span id={detailId} className="block text-sm text-grey-600 dark:text-grey-400">
          {detail}
        </span>
      </span>
      <Switch
        aria-labelledby={titleId}
        aria-describedby={detailId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </li>
  );
}

/** „Unterseiten“: off for a one-pager, and locked on while the site has some. */
function MultiPageRow() {
  const { enabled, locked } = useMultiPage();
  const setMultiPage = useEditorPrefs((s) => s.setMultiPage);
  return (
    <SwitchRow
      title="Unterseiten"
      detail={
        locked ? 'Bleibt an, solange es Unterseiten gibt' : 'Weitere Seiten neben der Startseite'
      }
      checked={enabled}
      disabled={locked}
      onChange={setMultiPage}
    />
  );
}

/** „Blog“: off until someone wants it, and locked on while there are articles. */
function BlogRow({ siteId }: { siteId: string }) {
  const { enabled, locked } = useBlogEnabled(siteId);
  const setBlog = useEditorPrefs((s) => s.setBlog);
  return (
    <SwitchRow
      title="Blog"
      detail={locked ? 'Bleibt an, solange es Artikel gibt' : 'Eigene Artikel auf deiner Website'}
      checked={enabled}
      disabled={locked}
      onChange={setBlog}
    />
  );
}

/** „Ebenen“: the block order over the preview, off until someone wants it. */
function LayersRow() {
  const layers = useEditorPrefs((s) => s.layers);
  const setLayers = useEditorPrefs((s) => s.setLayers);
  return (
    <SwitchRow
      title="Ebenen"
      detail="Reihenfolge der Bausteine über der Vorschau"
      checked={layers}
      onChange={setLayers}
    />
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

/** „Sprachen“: on, the editor has a place of its own for them; off, the versions rest. */
function LanguagesRow() {
  const toast = useToast();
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
    <SwitchRow
      title="Sprachen"
      detail={
        !enabled && data && data.versions.length > 0
          ? 'Aus: Deine Fassungen sind offline, bleiben aber gespeichert'
          : 'Übersetzungen und Leichte Sprache'
      }
      checked={enabled}
      disabled={!data || isBusy}
      onChange={(next) => void toggle(next)}
    />
  );
}

/** Taking the site offline and deleting it: rare, and asked about first. */
function SiteActions({ site }: { site: SiteData }) {
  const { busy, unpublish, remove } = useSiteLifecycle(site.id);
  const [asking, setAsking] = useState<'unpublish' | 'delete' | null>(null);
  const unpublishRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const rowClass =
    'flex min-h-[52px] w-full items-center px-4 py-2 text-left font-semibold hover:bg-grey-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed dark:hover:bg-grey-800';
  return (
    <>
      <ul
        aria-label="Website offline nehmen oder löschen"
        className={`${CARD} mb-5 divide-y divide-grey-200 dark:divide-grey-700`}
      >
        {site.is_published && (
          <li>
            <button
              ref={unpublishRef}
              type="button"
              disabled={busy}
              onClick={() => setAsking('unpublish')}
              className={cn(rowClass, 'text-foreground')}
            >
              Offline nehmen
            </button>
          </li>
        )}
        <li>
          <button
            ref={deleteRef}
            type="button"
            disabled={busy}
            onClick={() => setAsking('delete')}
            className={cn(rowClass, 'text-red-700 dark:text-red-400')}
          >
            Website löschen
          </button>
        </li>
      </ul>
      <UnpublishSiteDialog
        open={asking === 'unpublish'}
        onOpenChange={(open) => !open && setAsking(null)}
        onConfirm={() => void unpublish()}
        returnFocusRef={unpublishRef}
      />
      <DeleteSiteDialog
        open={asking === 'delete'}
        onOpenChange={(open) => !open && setAsking(null)}
        onConfirm={() => void remove()}
        returnFocusRef={deleteRef}
      />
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
 * The settings as a grouped list (Aussehen, Bei Bedarf, Website, Hilfe); each row opens its subview in the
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
        {!isAdmin && (
          <p className="mt-0 mb-4 px-1 text-sm text-grey-600 dark:text-grey-400">
            {PUBLISH_ADMINS_ONLY}
          </p>
        )}
        <Group id="settings-group-look" title="Aussehen">
          <Row title="Farben" status={<VariantStatus />} onClick={() => setView('farben')} />
          <Row
            title="Menü"
            detail="Punkte umbenennen oder ausblenden"
            onClick={() => setView('menue')}
          />
        </Group>
        <Group id="settings-group-optional" title="Bei Bedarf">
          <MultiPageRow />
          <BlogRow siteId={site.id} />
          {isAdmin && (
            <>
              <LanguagesRow />
              <ChatbotRow siteId={site.id} onOpen={() => setView('chatbot')} />
            </>
          )}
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
          </Group>
        )}
        {openSupport && (
          <Group id="settings-group-help" title="Hilfe">
            <Row title="Support" detail="Frage stellen oder Problem melden" onClick={openSupport} />
          </Group>
        )}
        {isAdmin && <SiteActions site={site} />}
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
