import {
  SITE_EASY_LANGUAGE,
  SITE_EASY_TEXT_MAX,
  SITE_LANGUAGES,
  SITE_TRANSLATION_MAX,
  siteLanguage,
  type SiteLanguage,
  type SiteLanguageVersion,
  type SiteTranslationText,
  type SiteVersionLanguage,
} from '@gruenerator/contracts';
import {
  announce,
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from '@gruenerator/ui';
import { Loader2 } from 'lucide-react';
import { useId, useState } from 'react';

import { useSite } from '../../../hooks/useSite';
import {
  useSiteEasyText,
  useSiteLanguages,
  useSiteTranslationTexts,
} from '../../../hooks/useSiteLanguages';
import { useToast } from '../../../hooks/useToast';
import { handleApiError } from '../../../utils/errorHandler';

const BLOCKED = {
  unpublished: 'Veröffentliche deine Website zuerst. Übersetzt wird, was online steht.',
  pages: 'Sprachen gibt es bisher nur für Websites ohne Unterseiten.',
} as const;

const CHECK_WARNING = {
  unchecked: 'Dieser Entwurf ist ungeprüft: Ein Prüfschritt ist ausgefallen.',
  open: 'Die Prüfung hat in diesem Entwurf noch offene Punkte gefunden.',
} as const;

const HINT = 'text-sm text-grey-600 dark:text-grey-400';
const isEasy = (language: SiteVersionLanguage): language is typeof SITE_EASY_LANGUAGE =>
  language === SITE_EASY_LANGUAGE;

function useRun() {
  const toast = useToast();
  return async (action: () => Promise<unknown>, success?: string) => {
    try {
      await action();
      if (success) toast.success(success);
    } catch (err) {
      handleApiError(err, toast);
    }
  };
}

function stateText(version: SiteLanguageVersion): string {
  const { language, status, online, outdated, draft_waiting: draftWaiting, error } = version;
  const easy = isEasy(language);
  if (status === 'working') return easy ? 'Wird geschrieben …' : 'Wird übersetzt …';
  if (status === 'failed') return error ?? 'Das hat nicht geklappt.';
  if (!online) return 'Entwurf: Lies den Text und schalte ihn frei.';
  if (draftWaiting) return 'Online ist die bisherige Fassung. Ein neuer Entwurf wartet auf dich.';
  if (!outdated) return 'Online';
  return easy
    ? 'Online. Deine Website hat sich seitdem geändert.'
    : 'Online. Geänderte Texte stehen dort noch auf Deutsch.';
}

function VersionCard({
  version,
  href,
  busy,
  onEdit,
  onMake,
  onRemove,
}: {
  version: SiteLanguageVersion;
  href: string;
  busy: boolean;
  onEdit: () => void;
  onMake: () => void;
  onRemove: () => void;
}) {
  const [confirming, setConfirming] = useState<'remove' | 'rewrite' | null>(null);
  const easy = isEasy(version.language);
  const working = version.status === 'working';
  const name = isEasy(version.language)
    ? 'Leichte Sprache'
    : `${siteLanguage(version.language).flag} ${siteLanguage(version.language).label}`;
  const canRemake = version.outdated || version.status === 'failed';
  return (
    <li className="grid gap-xs rounded-lg border border-grey-200 bg-white p-sm dark:border-grey-700 dark:bg-grey-900">
      <div>
        <p className="font-semibold text-foreground">{name}</p>
        <p
          className={version.status === 'failed' ? 'text-sm text-red-700 dark:text-red-400' : HINT}
        >
          {working && (
            <Loader2
              className="mr-1 inline-block size-4 animate-spin align-text-bottom"
              aria-hidden
            />
          )}
          {stateText(version)}
        </p>
      </div>
      {confirming ? (
        <div className="grid gap-xs">
          <p className="text-sm text-foreground">
            {confirming === 'remove'
              ? 'Die Fassung verschwindet von deiner Website, samt deinen Änderungen daran.'
              : 'Der neue Entwurf ersetzt den Text, den du bearbeitet hast. Online bleibt die bisherige Fassung, bis du den neuen Text freischaltest.'}
          </p>
          <div className="flex flex-wrap gap-xs">
            <Button
              type="button"
              variant={confirming === 'remove' ? 'destructive' : 'default'}
              disabled={busy}
              onClick={() => {
                setConfirming(null);
                if (confirming === 'remove') onRemove();
                else onMake();
              }}
            >
              {confirming === 'remove' ? 'Wirklich entfernen' : 'Neu erstellen'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setConfirming(null)}>
              Abbrechen
            </Button>
          </div>
        </div>
      ) : (
        !working && (
          <div className="flex flex-wrap gap-xs">
            {version.online && (
              <Button asChild variant="outline">
                <a href={href} target="_blank" rel="noopener noreferrer">
                  Ansehen<span className="sr-only">: {name}</span>
                </a>
              </Button>
            )}
            {(version.online || version.status === 'ready' || version.has_draft) && (
              <Button
                type="button"
                variant="outline"
                onClick={onEdit}
                aria-label={`${easy ? 'Text öffnen' : 'Texte korrigieren'}: ${name}`}
              >
                {easy ? 'Text öffnen' : 'Texte korrigieren'}
              </Button>
            )}
            {canRemake && (
              <Button
                type="button"
                disabled={busy}
                onClick={easy && version.has_draft ? () => setConfirming('rewrite') : onMake}
              >
                {easy ? 'Neu erstellen' : 'Nachübersetzen'}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setConfirming('remove')}
              aria-label={`${name} entfernen`}
            >
              Entfernen
            </Button>
          </div>
        )
      )}
    </li>
  );
}

function TranslationText({
  entry,
  language,
  saving,
  save,
}: {
  entry: SiteTranslationText;
  language: SiteLanguage;
  saving: boolean;
  save: (body: { key: string; text: string }) => Promise<unknown>;
}) {
  const run = useRun();
  // Only what was typed is kept here: a translation loaded later still shows up.
  const [edited, setEdited] = useState<string | null>(null);
  const text = edited ?? entry.text ?? '';
  const id = `translation-${entry.key}`;
  const changed = text.trim() !== '' && text.trim() !== (entry.text ?? '').trim();
  return (
    <li className="grid gap-xs border-t border-grey-200 py-sm first:border-t-0 dark:border-grey-700">
      <Label htmlFor={id} className="whitespace-pre-line font-normal leading-snug">
        {entry.source}
      </Label>
      <Textarea
        id={id}
        lang={language}
        dir="auto"
        value={text}
        maxLength={SITE_TRANSLATION_MAX}
        placeholder="Noch nicht übersetzt"
        onChange={(e) => setEdited(e.target.value)}
      />
      {changed && (
        <Button
          type="button"
          className="justify-self-start"
          disabled={saving}
          onClick={() =>
            void run(async () => {
              await save({ key: entry.key, text: text.trim() });
              setEdited(null);
            }, 'Übersetzung gespeichert')
          }
        >
          Speichern
        </Button>
      )}
    </li>
  );
}

function TranslationTexts({ siteId, language }: { siteId: string; language: SiteLanguage }) {
  const { texts, save, isSaving } = useSiteTranslationTexts(siteId, language);
  if (!texts) return <p className={HINT}>Texte werden geladen …</p>;
  return (
    <>
      <p className={`${HINT} mb-sm`}>
        Deine Korrektur ist sofort online. Sie gilt, bis du den deutschen Text änderst. Sternchen,
        Rauten, == und Links bitte stehen lassen: Sie formatieren den Text.
      </p>
      <ul>
        {texts.map((entry) => (
          <TranslationText
            key={entry.key}
            entry={entry}
            language={language}
            saving={isSaving}
            save={save}
          />
        ))}
      </ul>
    </>
  );
}

function EasyText({ siteId }: { siteId: string }) {
  const { data, save, isSaving } = useSiteEasyText(siteId);
  const run = useRun();
  const [edited, setEdited] = useState<string | null>(null);
  if (!data) return <p className={HINT}>Text wird geladen …</p>;
  const text = edited ?? data.draft;
  const store = (publish: boolean) =>
    run(
      async () => {
        await save({ text: text.trim(), publish });
        setEdited(null);
      },
      publish ? 'Leichte Sprache ist online' : 'Entwurf gespeichert'
    );
  const empty = text.trim() === '';
  return (
    <div className="grid gap-sm">
      <p className={HINT}>
        Eine KI hat den Text geschrieben{data.check === null && ' und geprüft'}. Lies ihn ganz,
        bevor du ihn freischaltest: Stimmt alles, und fehlt nichts Wichtiges? Zeilen mit # sind
        Überschriften.
      </p>
      {data.check && (
        <p className="text-sm font-semibold text-foreground">{CHECK_WARNING[data.check]}</p>
      )}
      <Label htmlFor="easy-text">Text in Leichter Sprache</Label>
      <Textarea
        id="easy-text"
        value={text}
        maxLength={SITE_EASY_TEXT_MAX}
        className="min-h-[50vh]"
        onChange={(e) => setEdited(e.target.value)}
      />
      <div className="flex flex-wrap gap-xs">
        <Button
          type="button"
          disabled={isSaving || empty || text.trim() === data.published?.trim()}
          onClick={() => void store(true)}
        >
          {data.published === null ? 'Freischalten' : 'Änderungen freischalten'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isSaving || empty || text.trim() === data.draft.trim()}
          onClick={() => void store(false)}
        >
          Als Entwurf speichern
        </Button>
      </div>
    </div>
  );
}

/** The tab „Sprachen“ of the open site. */
export function LanguageSettings() {
  const { site, publicOrigin } = useSite();
  const { data, isLoading, update, make, remove, isBusy } = useSiteLanguages();
  const noticeId = useId();
  const run = useRun();
  const [choice, setChoice] = useState<SiteLanguage | ''>('');
  const [editing, setEditing] = useState<SiteVersionLanguage | null>(null);

  if (!site) return null;
  if (isLoading) {
    return (
      <div className="h-11 animate-pulse rounded-lg bg-grey-100 dark:bg-grey-800" aria-hidden />
    );
  }
  if (!data) return <p className={HINT}>Die Sprachen konnten nicht geladen werden.</p>;

  if (editing) {
    return (
      <section
        aria-label={isEasy(editing) ? 'Leichte Sprache' : siteLanguage(editing).label}
        className="grid gap-sm"
      >
        <Button
          type="button"
          variant="ghost"
          className="justify-self-start"
          onClick={() => setEditing(null)}
        >
          Alle Sprachen
        </Button>
        {isEasy(editing) ? (
          <EasyText siteId={site.id} />
        ) : (
          <TranslationTexts siteId={site.id} language={editing} />
        )}
      </section>
    );
  }

  const taken = new Set<SiteVersionLanguage>(data.versions.map((version) => version.language));
  const free = SITE_LANGUAGES.filter((language) => !taken.has(language.code));
  const start = (language: SiteVersionLanguage) =>
    run(async () => {
      await make(language);
      announce(isEasy(language) ? 'Der Text wird geschrieben' : 'Die Übersetzung läuft');
    });

  return (
    <div className="grid gap-lg">
      {data.blocked && <p className="text-sm text-foreground">{BLOCKED[data.blocked]}</p>}
      {data.versions.length > 0 && (
        <ul className="grid gap-sm" aria-label="Sprachen deiner Website">
          {data.versions.map((version) => (
            <VersionCard
              key={version.language}
              version={version}
              href={`${publicOrigin ?? ''}/${site.subdomain}/${version.language}`}
              busy={isBusy || data.blocked !== null}
              onEdit={() => setEditing(version.language)}
              onMake={() => void start(version.language)}
              onRemove={() => void run(() => remove(version.language), 'Fassung entfernt')}
            />
          ))}
        </ul>
      )}
      {data.versions.some((version) => !isEasy(version.language)) && (
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span id={noticeId} className="block font-semibold text-foreground">
              KI-Hinweis anzeigen
            </span>
            <span id={`${noticeId}-detail`} className={`block ${HINT}`}>
              Am Ende jeder übersetzten Seite steht, dass eine KI sie übersetzt hat. Schalte ihn nur
              aus, wenn du die Übersetzungen selbst geprüft hast.
            </span>
          </span>
          <Switch
            aria-labelledby={noticeId}
            aria-describedby={`${noticeId}-detail`}
            checked={data.notice}
            disabled={isBusy}
            onCheckedChange={(notice) => void run(() => update({ notice }))}
          />
        </div>
      )}
      {!data.blocked && free.length > 0 && (
        <form
          className="grid gap-xs"
          onSubmit={(e) => {
            e.preventDefault();
            if (!choice) return;
            void start(choice);
            setChoice('');
          }}
        >
          <Label htmlFor="site-language">Übersetzen in</Label>
          <Select value={choice} onValueChange={(value) => setChoice(value as SiteLanguage)}>
            <SelectTrigger id="site-language">
              <SelectValue placeholder="Sprache wählen" />
            </SelectTrigger>
            <SelectContent>
              {free.map((language) => (
                <SelectItem key={language.code} value={language.code}>
                  {`${language.flag} ${language.label}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className={HINT}>
            DeepL übersetzt die Texte deiner Website mit KI, sie sind danach sofort online. Oben auf
            der Seite erscheint ein Umschalter. Impressum, Datenschutz und Blog bleiben deutsch.
          </p>
          <Button type="submit" disabled={isBusy || !choice} className="justify-self-start">
            Übersetzen
          </Button>
        </form>
      )}
      {!data.blocked && !taken.has(SITE_EASY_LANGUAGE) && (
        <section aria-labelledby="site-easy-language" className="grid gap-xs">
          <h4 id="site-easy-language" className="text-base font-semibold text-foreground">
            Leichte Sprache
          </h4>
          <p className={HINT}>
            Aus deiner Website entsteht eine eigene Textseite in Leichter Sprache. Das dauert einige
            Minuten. Online geht sie erst, wenn du sie gelesen und freigeschaltet hast.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            className="justify-self-start"
            onClick={() => void start(SITE_EASY_LANGUAGE)}
          >
            Seite erstellen
          </Button>
        </section>
      )}
    </div>
  );
}
