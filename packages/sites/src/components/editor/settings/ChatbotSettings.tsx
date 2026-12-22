import {
  defaultSiteChatbotSettings,
  normalizeChatbotContact,
  normalizeEmbedOrigin,
  SITE_CHATBOT_CONTACT_MAX,
  SITE_CHATBOT_LIMITS,
  SITE_CHATBOT_MODEL_LABEL,
  SITE_CHATBOT_PROBLEM_MESSAGES,
  SITE_CHATBOT_VOICE_LABEL,
  type SiteChatbot,
  type SiteChatbotFaqEntry,
  siteChatbotModelSchema,
  type SiteChatbotResponse,
  type SiteChatbotSettings,
  type SiteChatbotTheme,
  siteChatbotVoiceSchema,
} from '@gruenerator/contracts';
import { Button, Checkbox, CopyLinkRow, Input, Label, Switch, Textarea } from '@gruenerator/ui';
import { useId, useState } from 'react';
import { FiCopy, FiX } from 'react-icons/fi';

import { ChatbotAppearanceFields } from '../../../chatbots/ChatbotAppearanceFields';
import { ChatbotTrial } from '../../../chatbots/ChatbotTrial';
import { ChatbotUsage } from '../../../chatbots/ChatbotUsage';
import { useSiteChatbot } from '../../../hooks/useSiteChatbot';
import { useToast } from '../../../hooks/useToast';
import { handleApiError } from '../../../utils/errorHandler';

const HINT = 'text-sm text-grey-600 dark:text-grey-400';

function initial(chatbot: SiteChatbot | null, siteTitle: string): SiteChatbotSettings {
  if (chatbot) {
    const {
      id: _id,
      slug: _slug,
      site: _site,
      url: _url,
      problem: _problem,
      ...settings
    } = chatbot;
    return settings;
  }
  return defaultSiteChatbotSettings(siteTitle);
}

const themeQuery = (theme: SiteChatbotTheme) => (theme === 'light' ? '' : `?theme=${theme}`);

/**
 * The form's key: it starts again from the saved settings whenever those change. After a save the
 * server's normalized values (contact link, domains) replace the typed ones, so the form is no
 * longer "unsaved" and the trial is open; a refetch with the same settings keeps typed edits.
 */
export function chatbotFormKey(chatbot: SiteChatbot | null): string {
  return chatbot ? JSON.stringify(initial(chatbot, '')) : 'new';
}

/** The iframe snippet for pages that may embed the Chatbot. */
export function embedCode(url: string, name: string, theme: SiteChatbotTheme = 'light'): string {
  const title = name.replace(/"/g, '&quot;');
  return `<iframe src="${url}${themeQuery(theme)}" title="${title}" style="width:100%;height:600px;border:0" allow="clipboard-write" loading="lazy"></iframe>`;
}

/** The floating button for other pages (`/bot/<slug>/embed.js`); only a `/bot/` address has it. */
export function embedScriptCode(
  url: string,
  theme: SiteChatbotTheme,
  open: boolean
): string | null {
  if (!/\/bot\/[^/?#]+$/.test(url)) return null;
  const params = [...(theme === 'light' ? [] : [`theme=${theme}`]), ...(open ? ['open=1'] : [])];
  return `<script src="${url}/embed.js${params.length > 0 ? `?${params.join('&')}` : ''}" async></script>`;
}

const THEME_LABEL: Record<SiteChatbotTheme, string> = {
  light: 'Hell',
  dark: 'Dunkel',
  auto: 'Wie das Gerät',
};

function CodeBlock({
  id,
  label,
  hint,
  code,
}: {
  id: string;
  label: string;
  hint: string;
  code: string;
}) {
  const toast = useToast();
  return (
    <div className="grid gap-xs">
      <Label htmlFor={id}>{label}</Label>
      <p id={`${id}-hint`} className={HINT}>
        {hint}
      </p>
      <Textarea
        id={id}
        aria-describedby={`${id}-hint`}
        readOnly
        rows={3}
        value={code}
        className="font-mono text-sm"
      />
      <div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void navigator.clipboard
              .writeText(code)
              .then(() => toast.success('Code kopiert'))
              .catch(() => toast.error('Kopieren hat nicht geklappt'));
          }}
        >
          <FiCopy aria-hidden="true" className="size-4" />
          {`${label} kopieren`}
        </Button>
      </div>
    </div>
  );
}

function EmbedFields({
  id,
  origins,
  onChange,
  url,
  name,
}: {
  id: string;
  origins: string[];
  onChange: (origins: string[]) => void;
  url: string | null;
  name: string;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const full = origins.length >= SITE_CHATBOT_LIMITS.embedOriginsMax;

  const add = () => {
    if (!draft.trim()) return;
    const origin = normalizeEmbedOrigin(draft);
    if (!origin) {
      setError('Das ist keine gültige Domain, etwa „beispiel.de“.');
      return;
    }
    setError(null);
    setDraft('');
    if (!origins.includes(origin)) onChange([...origins, origin]);
  };
  const [theme, setTheme] = useState<SiteChatbotTheme>('light');
  const [startOpen, setStartOpen] = useState(false);
  const ready = url !== null && origins.length > 0;
  const script = ready ? embedScriptCode(url, theme, startOpen) : null;

  return (
    <fieldset className="grid gap-xs">
      <legend className="mb-xs font-semibold text-foreground">Einbetten erlauben auf</legend>
      <p id={`${id}-embed-hint`} className={HINT}>
        Nur diese Seiten dürfen den Chatbot per iframe zeigen. Höchstens{' '}
        {SITE_CHATBOT_LIMITS.embedOriginsMax}.
      </p>
      {origins.length > 0 && (
        <ul className="m-0 grid list-none gap-xs p-0">
          {origins.map((origin) => (
            <li key={origin} className="flex min-h-11 items-center justify-between gap-xs">
              <span className="min-w-0 [overflow-wrap:anywhere]">{origin}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`${origin} entfernen`}
                onClick={() => onChange(origins.filter((o) => o !== origin))}
              >
                <FiX aria-hidden="true" className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-xs">
        <Input
          id={`${id}-embed`}
          aria-label="Domain hinzufügen"
          aria-describedby={`${id}-embed-hint${error ? ` ${id}-embed-error` : ''}`}
          aria-invalid={error ? true : undefined}
          value={draft}
          placeholder="beispiel.de"
          disabled={full}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="outline" disabled={full || !draft.trim()} onClick={add}>
          Hinzufügen
        </Button>
      </div>
      {error && (
        <p
          id={`${id}-embed-error`}
          role="alert"
          className="text-sm font-semibold text-red-700 dark:text-red-400"
        >
          {error}
        </p>
      )}
      {ready && (
        <div className="mt-xs grid gap-sm">
          <fieldset className="grid gap-xs">
            <legend className="text-sm font-semibold text-foreground">Darstellung</legend>
            <div className="flex flex-wrap gap-x-md gap-y-xs">
              {(['light', 'dark', 'auto'] as const).map((option) => (
                <label key={option} className="flex min-h-11 items-center gap-xs">
                  <input
                    type="radio"
                    name={`${id}-theme`}
                    className="size-4 accent-primary-600"
                    checked={theme === option}
                    onChange={() => setTheme(option)}
                  />
                  {THEME_LABEL[option]}
                </label>
              ))}
            </div>
          </fieldset>
          {script && (
            <>
              <label className="flex min-h-11 items-center gap-xs">
                <Checkbox checked={startOpen} onCheckedChange={(on) => setStartOpen(on === true)} />
                Chat beim Laden gleich öffnen
              </label>
              <CodeBlock
                id={`${id}-embed-script`}
                label="Knopf-Code"
                hint="Ein schwebender Knopf unten auf der Seite, wie auf einer Website: in den HTML-Code der Seite, am besten vor </body>."
                code={script}
              />
            </>
          )}
          <CodeBlock
            id={`${id}-embed-code`}
            label="Einbettungs-Code"
            hint="Der Chat als Fläche mitten im Inhalt der Seite."
            code={embedCode(url, name, theme)}
          />
        </div>
      )}
    </fieldset>
  );
}

/** Feste Antworten: je Eintrag eine Frage und die Antwort, die der Chatbot darauf gibt. */
function FaqFields({
  id,
  faq,
  onChange,
}: {
  id: string;
  faq: SiteChatbotFaqEntry[];
  onChange: (faq: SiteChatbotFaqEntry[]) => void;
}) {
  const update = (index: number, entry: Partial<SiteChatbotFaqEntry>) =>
    onChange(faq.map((e, i) => (i === index ? { ...e, ...entry } : e)));
  return (
    <fieldset className="grid gap-sm">
      <legend className="mb-xs font-semibold text-foreground">Feste Antworten</legend>
      <p className={HINT}>
        Was der Chatbot auf bestimmte Fragen sicher sagen soll, etwa Sprechstunde, Termine oder
        Mitgliedschaft. Sie gelten als maßgeblich. Höchstens {SITE_CHATBOT_LIMITS.faqMax}.
      </p>
      {faq.map((entry, index) => (
        <div
          // Controlled inputs, entries carry no id; the position is the identity.
          // eslint-disable-next-line react/no-array-index-key
          key={index}
          className="grid gap-xs rounded-lg border border-grey-200 p-sm dark:border-grey-700"
        >
          <Label htmlFor={`${id}-faq-${index}-q`}>Frage {index + 1}</Label>
          <Input
            id={`${id}-faq-${index}-q`}
            value={entry.question}
            maxLength={SITE_CHATBOT_LIMITS.faqQuestionMaxChars}
            required
            onChange={(e) => update(index, { question: e.target.value })}
          />
          <Label htmlFor={`${id}-faq-${index}-a`}>Antwort</Label>
          <Textarea
            id={`${id}-faq-${index}-a`}
            value={entry.answer}
            maxLength={SITE_CHATBOT_LIMITS.faqAnswerMaxChars}
            rows={3}
            required
            onChange={(e) => update(index, { answer: e.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            className="justify-self-start"
            onClick={() => onChange(faq.filter((_, i) => i !== index))}
          >
            Frage {index + 1} entfernen
          </Button>
        </div>
      ))}
      {faq.length < SITE_CHATBOT_LIMITS.faqMax && (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          onClick={() => onChange([...faq, { question: '', answer: '' }])}
        >
          Feste Antwort hinzufügen
        </Button>
      )}
    </fieldset>
  );
}

export function ChatbotForm({
  data,
  siteTitle,
  busy,
  onSave,
  onRemove,
}: {
  data: SiteChatbotResponse;
  siteTitle: string;
  busy: boolean;
  onSave: (settings: SiteChatbotSettings) => Promise<void>;
  /** Without it the form has no remove button (the standalone page deletes from its header). */
  onRemove?: () => Promise<void>;
}) {
  const id = useId();
  const [form, setForm] = useState(() => initial(data.chatbot, siteTitle));
  const [suggestionText, setSuggestionText] = useState(form.suggestions.join('\n'));
  const [confirming, setConfirming] = useState(false);
  const set = <K extends keyof SiteChatbotSettings>(field: K, value: SiteChatbotSettings[K]) =>
    setForm((prev) => ({ ...prev, [field]: value }));
  const toggleNotebook = (notebookId: string, on: boolean) =>
    set(
      'notebook_ids',
      on ? [...form.notebook_ids, notebookId] : form.notebook_ids.filter((n) => n !== notebookId)
    );
  const full = form.notebook_ids.length >= SITE_CHATBOT_LIMITS.notebooksMax;
  const { chatbot } = data;
  // The settings row of a Website has no Chatbot yet before the first save; only a saved one
  // without `site` stands alone (no launcher, no Website in the wording).
  const onSite = !chatbot || chatbot.site !== null;
  // The trial asks the saved Chatbot; with unsaved changes it would answer from the old state.
  const dirty =
    !chatbot ||
    JSON.stringify({ ...form, suggestions: [] }) !==
      JSON.stringify({ ...initial(chatbot, siteTitle), suggestions: [] }) ||
    suggestionText.trim() !== chatbot.suggestions.join('\n');
  const contactInvalid =
    form.contact_url.trim() !== '' && normalizeChatbotContact(form.contact_url) === null;

  return (
    <div className="grid gap-md">
      <p className={HINT}>
        {onSite ? 'Besucher*innen deiner Website' : 'Besucher*innen'} stellen Fragen und bekommen
        Antworten mit Quellen, nur aus dem, was du hier freigibst. Fragen werden nicht gespeichert,
        nur gezählt.
      </p>
      {chatbot?.enabled && chatbot.problem && (
        <p role="status" className="text-sm font-semibold text-red-700 dark:text-red-400">
          {SITE_CHATBOT_PROBLEM_MESSAGES[chatbot.problem]}
        </p>
      )}
      {chatbot && <ChatbotUsage data={data} enabled={chatbot.enabled} />}
      {chatbot?.url && chatbot.enabled && !chatbot.problem && (
        <CopyLinkRow value={chatbot.url} copyLabel="Link kopieren" copiedLabel="Kopiert" />
      )}
      <form
        className="grid gap-md"
        onSubmit={(e) => {
          e.preventDefault();
          const suggestions = suggestionText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, SITE_CHATBOT_LIMITS.suggestionsMax);
          void onSave({ ...form, suggestions });
        }}
      >
        <div className="flex items-center justify-between gap-sm">
          <Label htmlFor={`${id}-enabled`}>Chatbot antwortet</Label>
          <Switch
            id={`${id}-enabled`}
            checked={form.enabled}
            onCheckedChange={(on) => set('enabled', on)}
          />
        </div>

        <fieldset className="grid gap-xs">
          <legend className="mb-xs font-semibold text-foreground">Notebooks</legend>
          <p className={HINT}>
            Alles in diesen Notebooks kann Besucher*innen als Quelle gezeigt werden. Höchstens{' '}
            {SITE_CHATBOT_LIMITS.notebooksMax}. Quellen mit Internetadresse (Seiten deiner Website,
            Programme, Beschlüsse) erscheinen als Link, eigene Uploads nur mit Titel und Zitat.
          </p>
          {data.notebooks.length === 0 ? (
            <p className={HINT}>
              Du hast noch kein Notebook. Leg eins an und lade die Unterlagen hoch, aus denen der
              Chatbot antworten soll.
            </p>
          ) : (
            data.notebooks.map((notebook) => {
              const checked = form.notebook_ids.includes(notebook.id);
              return (
                <div key={notebook.id} className="flex min-h-11 items-center gap-xs">
                  <Checkbox
                    id={`${id}-nb-${notebook.id}`}
                    checked={checked}
                    disabled={!checked && full}
                    onCheckedChange={(on) => toggleNotebook(notebook.id, on === true)}
                  />
                  <Label htmlFor={`${id}-nb-${notebook.id}`} className="leading-snug font-normal">
                    {notebook.name}
                  </Label>
                </div>
              );
            })
          )}
        </fieldset>

        {data.system_notebooks.length > 0 && (
          <fieldset className="grid gap-xs">
            <legend className="mb-xs font-semibold text-foreground">Grünes Wissen</legend>
            <p className={HINT}>
              Programme, Beschlüsse und Positionen der Partei, passend zu deinem Land. Sie zählen
              mit zu den höchstens {SITE_CHATBOT_LIMITS.notebooksMax} Notebooks. Der Chatbot zitiert
              daraus mit Quelle.
            </p>
            {data.system_notebooks.map((notebook) => {
              const checked = form.notebook_ids.includes(notebook.id);
              return (
                <div key={notebook.id} className="flex min-h-11 items-center gap-xs">
                  <Checkbox
                    id={`${id}-nb-${notebook.id}`}
                    checked={checked}
                    disabled={!checked && full}
                    aria-describedby={`${id}-nb-${notebook.id}-hint`}
                    onCheckedChange={(on) => toggleNotebook(notebook.id, on === true)}
                  />
                  <Label htmlFor={`${id}-nb-${notebook.id}`} className="leading-snug font-normal">
                    {notebook.name}
                    <span id={`${id}-nb-${notebook.id}-hint`} className={`${HINT} block`}>
                      {notebook.description}
                    </span>
                  </Label>
                </div>
              );
            })}
          </fieldset>
        )}

        {onSite && (
          <div className="grid gap-xs">
            <div className="flex items-center justify-between gap-sm">
              <Label htmlFor={`${id}-site-content`}>Inhalte der Website als Quelle</Label>
              <Switch
                id={`${id}-site-content`}
                checked={form.use_site_content}
                aria-describedby={`${id}-site-content-hint`}
                onCheckedChange={(on) => set('use_site_content', on)}
              />
            </div>
            <p id={`${id}-site-content-hint`} className={HINT}>
              Seiten und Blogartikel deiner veröffentlichten Website. Sie werden beim
              Veröffentlichen eingelesen und zählen nicht zu den Notebooks.
            </p>
          </div>
        )}

        <FaqFields id={id} faq={form.faq} onChange={(faq) => set('faq', faq)} />

        <div className="grid gap-xs">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            value={form.name}
            maxLength={60}
            required
            onChange={(e) => set('name', e.target.value)}
          />
        </div>

        <fieldset className="grid gap-xs">
          <legend className="mb-xs font-semibold text-foreground">Er spricht</legend>
          {siteChatbotVoiceSchema.options.map((voice) => (
            <label key={voice} className="flex min-h-11 items-center gap-xs">
              <input
                type="radio"
                name={`${id}-voice`}
                value={voice}
                checked={form.voice === voice}
                onChange={() => set('voice', voice)}
                className="size-4 accent-primary-600"
              />
              {SITE_CHATBOT_VOICE_LABEL[voice]}
            </label>
          ))}
        </fieldset>

        <div className="grid gap-xs">
          <Label htmlFor={`${id}-model`}>Modell</Label>
          <select
            id={`${id}-model`}
            value={form.model}
            onChange={(e) => set('model', siteChatbotModelSchema.parse(e.target.value))}
            aria-describedby={`${id}-model-hint`}
            className="min-h-11 w-full min-w-0 rounded-md border border-grey-300 bg-background px-sm text-foreground dark:border-grey-600"
          >
            {siteChatbotModelSchema.options.map((model) => (
              <option key={model} value={model}>
                {SITE_CHATBOT_MODEL_LABEL[model]}
              </option>
            ))}
          </select>
          <p id={`${id}-model-hint`} className={HINT}>
            Fällt das Modell aus, antwortet Gemma 4.
          </p>
        </div>

        <div className="grid gap-xs">
          <Label htmlFor={`${id}-greeting`}>Begrüßung</Label>
          <Textarea
            id={`${id}-greeting`}
            value={form.greeting}
            maxLength={300}
            rows={2}
            onChange={(e) => set('greeting', e.target.value)}
          />
        </div>

        <div className="grid gap-xs">
          <Label htmlFor={`${id}-suggestions`}>Vorgeschlagene Fragen</Label>
          <Textarea
            id={`${id}-suggestions`}
            value={suggestionText}
            rows={3}
            aria-describedby={`${id}-suggestions-hint`}
            onChange={(e) => setSuggestionText(e.target.value)}
          />
          <p id={`${id}-suggestions-hint`} className={HINT}>
            Eine Frage pro Zeile, höchstens {SITE_CHATBOT_LIMITS.suggestionsMax}.
          </p>
        </div>

        <div className="grid gap-xs">
          <Label htmlFor={`${id}-instructions`}>Hinweise für den Chatbot</Label>
          <Textarea
            id={`${id}-instructions`}
            value={form.instructions}
            maxLength={500}
            rows={3}
            aria-describedby={`${id}-instructions-hint`}
            onChange={(e) => set('instructions', e.target.value)}
          />
          <p id={`${id}-instructions-hint`} className={HINT}>
            Etwa Ton oder Schwerpunkte. Die Quellen ersetzen sie nicht: geantwortet wird nur aus den
            Notebooks.
          </p>
        </div>

        <div className="grid gap-xs">
          <Label htmlFor={`${id}-contact`}>Kontakt</Label>
          <Input
            id={`${id}-contact`}
            value={form.contact_url}
            maxLength={SITE_CHATBOT_CONTACT_MAX}
            placeholder="name@beispiel.de oder https://beispiel.de/kontakt"
            aria-invalid={contactInvalid}
            aria-describedby={`${id}-contact-hint`}
            onChange={(e) => set('contact_url', e.target.value)}
          />
          <p
            id={`${id}-contact-hint`}
            className={contactInvalid ? 'text-sm text-red-700 dark:text-red-400' : HINT}
          >
            {contactInvalid
              ? 'Bitte einen https-Link oder eine E-Mail-Adresse eintragen.'
              : onSite
                ? 'Wohin „Kontakt aufnehmen“ im Chat führt, etwa wenn der Chatbot etwas nicht weiß. Leer: die E-Mail-Adresse deiner Website.'
                : 'Wohin „Kontakt aufnehmen“ im Chat führt, etwa wenn der Chatbot etwas nicht weiß. Leer: kein Kontakt-Link.'}
          </p>
        </div>

        {onSite && (
          <div className="flex items-center justify-between gap-sm">
            <Label htmlFor={`${id}-launcher`}>Knopf auf jeder Seite</Label>
            <Switch
              id={`${id}-launcher`}
              checked={form.show_launcher}
              onCheckedChange={(on) => set('show_launcher', on)}
            />
          </div>
        )}

        <ChatbotAppearanceFields
          id={`${id}-look`}
          value={form.appearance}
          onChange={(appearance) => set('appearance', appearance)}
          onSite={onSite}
          name={form.name}
          greeting={form.greeting}
        />

        <EmbedFields
          id={id}
          origins={form.embed_origins}
          onChange={(origins) => set('embed_origins', origins)}
          url={chatbot?.url ?? null}
          name={form.name}
        />

        <div className="flex flex-wrap gap-xs">
          <Button type="submit" disabled={busy || contactInvalid}>
            Speichern
          </Button>
          {chatbot &&
            onRemove &&
            (confirming ? (
              <>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => void onRemove()}
                >
                  Wirklich entfernen
                </Button>
                <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
                  Abbrechen
                </Button>
              </>
            ) : (
              <Button type="button" variant="ghost" onClick={() => setConfirming(true)}>
                Chatbot entfernen
              </Button>
            ))}
        </div>
      </form>
      {chatbot && <ChatbotTrial chatbotId={chatbot.id} dirty={dirty} />}
    </div>
  );
}

export function ChatbotSettings({ siteId, siteTitle }: { siteId: string; siteTitle: string }) {
  const { data, isLoading, save, remove, isBusy } = useSiteChatbot(siteId);
  const toast = useToast();

  if (isLoading) {
    return (
      <div className="h-11 animate-pulse rounded-lg bg-grey-100 dark:bg-grey-800" aria-hidden />
    );
  }
  if (!data) return null;

  return (
    <ChatbotForm
      key={chatbotFormKey(data.chatbot)}
      data={data}
      siteTitle={siteTitle}
      busy={isBusy}
      onSave={async (settings) => {
        try {
          await save(settings);
          toast.success('Chatbot gespeichert');
        } catch (err) {
          handleApiError(err, toast);
        }
      }}
      onRemove={async () => {
        try {
          await remove();
          toast.success('Chatbot entfernt');
        } catch (err) {
          handleApiError(err, toast);
        }
      }}
    />
  );
}
