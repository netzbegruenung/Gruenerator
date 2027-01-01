import { siteFormLabel, siteLegalSchema } from '@gruenerator/contracts';
import { formatVariantLabels } from '@gruenerator/sites-design';
import { Button, cn, Switch } from '@gruenerator/ui';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { FiCheck } from 'react-icons/fi';

import { useBlogEnabled } from '../../../blog/useBlogEnabled';
import { useDraftFormat } from '../../../draft/useDraftFormat';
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
import { CHATBOT_VIEW_TITLE, ChatbotSettings, type ChatbotView } from './ChatbotSettings';
import { DomainSettings } from './DomainSettings';
import { FormatSettings } from './FormatSettings';
import { MenuSettings } from './MenuSettings';
import { CARD, Row } from './SettingsRow';
import { scrollPanelToTop, Subview } from './Subview';
import { VariantPicker } from './VariantPicker';

type SettingsView = 'list' | 'menue' | 'adresse' | 'impressum' | 'chatbot';

const FORMAT_FIELD =
  /^(sections\.format|site_title|tagline|profile_image|contact_email|contact_phone|social_links)\b/;

/** A publish issue or a click on the page asks for a field: open the subview that holds it. */
function viewFor(field: FocusedField | null): SettingsView | null {
  if (field?.panel === 'settings' && field.path === 'nav') return 'menue';
  if (field?.panel === 'legal') return 'impressum';
  // The fields of a link page or business card are on the list itself.
  if (field?.panel === 'settings' && FORMAT_FIELD.test(field.path)) return 'list';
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
  const label = siteFormLabel(useDraftFormat());
  const { busy, unpublish, remove } = useSiteLifecycle(site.id, label);
  const [asking, setAsking] = useState<'unpublish' | 'delete' | null>(null);
  const unpublishRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const rowClass =
    'flex min-h-[52px] w-full items-center px-4 py-2 text-left font-semibold hover:bg-grey-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed dark:hover:bg-grey-800';
  return (
    <>
      <ul
        aria-label={`${label} offline nehmen oder löschen`}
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
            {label} löschen
          </button>
        </li>
      </ul>
      <UnpublishSiteDialog
        open={asking === 'unpublish'}
        onOpenChange={(open) => !open && setAsking(null)}
        onConfirm={() => void unpublish()}
        returnFocusRef={unpublishRef}
        label={label}
      />
      <DeleteSiteDialog
        open={asking === 'delete'}
        onOpenChange={(open) => !open && setAsking(null)}
        onConfirm={() => void remove()}
        returnFocusRef={deleteRef}
        label={label}
      />
    </>
  );
}

/**
 * The settings as a grouped list (Farben, Menü, Bei Bedarf, Website, Hilfe); the colours are chosen right
 * here, a row opens its subview in the same panel. Address and Impressum are admin-only (the server refuses them otherwise).
 */
export function SettingsPanel() {
  const { site, role, publicOrigin } = useSite();
  const openSupport = useSitesSupport();
  const focusedField = useEditorStore((s) => s.focusedField);
  const isAdmin = role === 'admin';
  const format = useDraftFormat();
  const locale = useSiteLocale();
  // The menu is open to everyone who edits; address and Impressum are admin-only.
  const allowed = (view: SettingsView | null) =>
    view === 'menue' || view === 'list' || (isAdmin && view !== null) ? view : null;
  const [view, setView] = useState<SettingsView>(() => allowed(viewFor(focusedField)) ?? 'list');
  const [chatbotView, setChatbotView] = useState<ChatbotView>('main');

  // A new focus request while the panel is open switches to its subview (state from props).
  const [seenField, setSeenField] = useState(focusedField);
  if (focusedField !== seenField) {
    setSeenField(focusedField);
    const next = allowed(viewFor(focusedField));
    if (next) setView(next);
  }

  // Back in the list: from its top, not where the subview was scrolled to.
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => scrollPanelToTop(rootRef.current), [view]);

  if (!site) return null;
  const back = () => setView('list');

  let content: ReactNode;
  if (view === 'menue') {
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
      <Subview
        title={CHATBOT_VIEW_TITLE[chatbotView]}
        {...(chatbotView === 'main'
          ? { onBack: back }
          : { backLabel: 'Chatbot', onBack: () => setChatbotView('main') })}
      >
        <ChatbotSettings
          siteId={site.id}
          siteTitle={site.site_title}
          view={chatbotView}
          onView={setChatbotView}
        />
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
        {format && <FormatSettings format={format} siteId={site.id} />}
        {formatVariantLabels(format, locale) && (
          <section className="mb-6 px-1">
            <h3
              id="settings-colours"
              className="mt-0 mb-3 text-[15px] font-semibold text-grey-600 dark:text-grey-400"
            >
              Farben
            </h3>
            <VariantPicker labelledBy="settings-colours" />
          </section>
        )}
        {/* A form is one page: no menu, subpages, blog, languages or block order. */}
        {!format && (
          <ul className={`${CARD} mb-5`}>
            <Row
              title="Menü"
              detail="Punkte umbenennen oder ausblenden"
              onClick={() => setView('menue')}
            />
          </ul>
        )}
        {(!format || (isAdmin && format.kind === 'links')) && (
          <Group id="settings-group-optional" title="Bei Bedarf">
            {!format && (
              <>
                <MultiPageRow />
                <BlogRow siteId={site.id} />
              </>
            )}
            {isAdmin && (
              <>
                {!format && <LanguagesRow />}
                <ChatbotRow
                  siteId={site.id}
                  onOpen={() => {
                    setChatbotView('main');
                    setView('chatbot');
                  }}
                />
              </>
            )}
            {!format && <LayersRow />}
          </Group>
        )}
        {isAdmin && (
          <Group id="settings-group-site" title={siteFormLabel(format)}>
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
    <div
      ref={rootRef}
      className="-m-3 flex-1 bg-grey-50 p-3 max-canvas-mobile:-mx-5 max-canvas-mobile:-mt-4 max-canvas-mobile:-mb-5 max-canvas-mobile:px-5 max-canvas-mobile:pt-4 max-canvas-mobile:pb-5 dark:bg-grey-950"
    >
      {content}
    </div>
  );
}
