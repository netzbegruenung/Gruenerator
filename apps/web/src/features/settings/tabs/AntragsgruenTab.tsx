/**
 * Section „Antragsgrün" (experimental) in the settings area „Wolke & Grüne Tools" — the person's sites on
 * antragsgruen.de (created by the Grünerator or connected by the person), the
 * way to connect an existing one, and the way to take its access away again.
 *
 * Antragsgrün does not let a site admin remove itself, so the Grünerator
 * cannot leave a site on its own. The person removes its account on their
 * site; this section says which account, links the page, and checks the
 * result live. "Aus der Liste entfernen" deletes our row: the Grünerator then
 * stores nothing about the site and never acts on it again.
 */
import { type AntragsgruenSite, type AntragsgruenSiteAccess } from '@gruenerator/contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  FieldError,
  Input,
} from '@gruenerator/ui';
import { type QueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent } from 'react';
import { FiFileText, FiMoreHorizontal } from 'react-icons/fi';

import { SettingsCardsSkeleton } from '../components/SettingsSkeleton';
import {
  antragsgruenSitesQuery,
  useAntragsgruenSiteAccess,
  useAntragsgruenSites,
  useConnectAntragsgruenSite,
  useForgetAntragsgruenSite,
} from '../hooks/useAntragsgruenSites';

import { cn } from '@/utils/cn';

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function formatCreated(site: AntragsgruenSite): string {
  const d = new Date(site.createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return `${site.kind === 'connected' ? 'verbunden' : 'angelegt'} am ${d.toLocaleDateString('de-DE')}`;
}

const ACCESS_LABEL: Record<AntragsgruenSiteAccess, string> = {
  admin: 'Der Grünerator ist dort Admin',
  removed: 'Der Grünerator hat dort keinen Zugriff mehr',
  unknown: 'Status gerade nicht abrufbar',
};

function AccessLine({ access }: { access: AntragsgruenSiteAccess | 'checking' }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        aria-hidden
        className={cn(
          'h-1.5 w-1.5 shrink-0 rounded-full',
          access === 'admin' && 'bg-primary-500',
          access === 'removed' && 'bg-grey-400',
          access === 'unknown' && 'bg-amber-500',
          access === 'checking' && 'bg-grey-300 animate-pulse'
        )}
      />
      {access === 'checking' ? 'Status wird geprüft …' : ACCESS_LABEL[access]}
    </span>
  );
}

interface SiteCardProps {
  site: AntragsgruenSite;
  access: AntragsgruenSiteAccess | 'checking';
  botAccount: string | null;
  onCheck: () => void;
  checking: boolean;
}

const MENU_ITEM =
  'min-h-[38px] rounded-lg px-2.5 text-[15px] pointer-coarse:min-h-11 sm:min-h-[38px]';

// One flat list row per site, matching the Wolke folders above. The revoke and forget steps open underneath the row they belong to.
function SiteRow({ site, access, botAccount, onCheck, checking }: SiteCardProps) {
  const forget = useForgetAntragsgruenSite();
  const [revoking, setRevoking] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const stillAdmin = access !== 'removed';
  // Der gewählte Schritt öffnet unter der Zeile; dorthin geht auch der Fokus.
  const stepsRef = useRef<HTMLDivElement>(null);
  const focusSteps = useRef(false);

  return (
    <li className="flex flex-col gap-sm py-3">
      <div className="flex items-center gap-3">
        <FiFileText
          aria-hidden
          className="size-5 shrink-0 text-primary-600 dark:text-primary-400"
        />
        <div className="min-w-0 flex-1">
          <a
            href={site.url}
            target="_blank"
            rel="noopener noreferrer"
            title={site.url}
            className="block truncate rounded text-base text-foreground no-underline outline-none hover:underline focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            {site.title}
          </a>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-sm gap-y-0.5 text-sm text-muted-foreground">
            <span>
              {hostOf(site.url)} · {formatCreated(site)}
            </span>
            <AccessLine access={access} />
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Weitere Aktionen für ${site.title}`}
              className="grid size-[38px] shrink-0 place-items-center rounded-lg outline-none hover:bg-hover-alt focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 max-md:size-11 pointer-coarse:size-11"
            >
              <FiMoreHorizontal aria-hidden className="size-[18px] text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="min-w-[210px] rounded-xl p-1.5"
            onCloseAutoFocus={(event) => {
              if (!focusSteps.current) return;
              focusSteps.current = false;
              event.preventDefault();
              stepsRef.current?.focus();
            }}
          >
            <DropdownMenuItem asChild className={MENU_ITEM}>
              <a
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground no-underline"
              >
                Öffnen
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem
              className={MENU_ITEM}
              onSelect={() => {
                focusSteps.current = true;
                setRevoking(stillAdmin);
                setConfirmForget(!stillAdmin);
              }}
            >
              {stillAdmin ? 'Zugriff entziehen' : 'Aus der Liste entfernen'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {revoking && stillAdmin && !confirmForget && (
        <div
          ref={stepsRef}
          tabIndex={-1}
          role="group"
          aria-label={`${site.title}: Zugriff entziehen`}
          className="flex flex-col gap-sm rounded-lg bg-background-alt p-sm text-sm outline-none text-grey-600 dark:text-grey-300"
        >
          <p className="m-0">
            Antragsgrün lässt den Grünerator sich nicht selbst austragen. Das machst du als
            Seiten-Admin:
          </p>
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-md">
            <li>
              <a
                href={site.usersUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary-600 underline-offset-2 hover:underline dark:text-primary-400"
              >
                Personenverwaltung deiner Seite öffnen
              </a>
            </li>
            <li>
              Dort das Konto{' '}
              {botAccount ? (
                <strong className="font-medium text-foreground">{botAccount}</strong>
              ) : (
                'des Grünerators'
              )}{' '}
              entfernen.
            </li>
            <li>Hier prüfen, ob der Zugriff weg ist.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-xs">
            <Button type="button" size="sm" onClick={onCheck} disabled={checking}>
              {checking ? 'Wird geprüft …' : 'Prüfen'}
            </Button>
            <Button type="button" variant="link" size="sm" onClick={() => setConfirmForget(true)}>
              Nur aus der Liste entfernen
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setRevoking(false)}>
              Schließen
            </Button>
          </div>
        </div>
      )}

      {confirmForget && (
        <div
          ref={stepsRef}
          tabIndex={-1}
          role="group"
          aria-label={`${site.title} aus der Liste entfernen`}
          className="flex flex-col gap-sm rounded-lg bg-background-alt p-sm text-sm outline-none text-grey-600 dark:text-grey-300"
        >
          <p className="m-0">
            Der Grünerator speichert danach nichts mehr über diese Seite und bearbeitet sie nicht
            mehr. Die Seite selbst bleibt auf antragsgruen.de bestehen.
            {stillAdmin && (
              <>
                {' '}
                <strong className="font-medium text-foreground">
                  Das Grünerator-Konto bleibt dort Admin, bis du es austrägst.
                </strong>
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-xs">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={forget.isPending}
              onClick={() => forget.mutate(site.id)}
            >
              {forget.isPending ? 'Wird entfernt …' : 'Entfernen'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setConfirmForget(false);
                setRevoking(false);
              }}
            >
              Abbrechen
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * Connect a site the person created themselves. The Grünerator account must be
 * a site admin there first, and the person too, under the email address of
 * their Grünerator account — the server checks both.
 */
function ConnectSite({ botAccount }: { botAccount: string | null }) {
  const connect = useConnectAntragsgruenSite();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const inputId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    connect.mutate(url.trim(), {
      onSuccess: () => {
        setUrl('');
        setOpen(false);
      },
    });
  };

  if (!open) {
    return (
      <div>
        <Button
          type="button"
          variant="brand-outline"
          size="brand-sm"
          className="pointer-coarse:h-11"
          onClick={() => setOpen(true)}
        >
          Bestehende Seite verbinden
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Bestehende Antragsgrün-Seite verbinden"
      className="flex flex-col gap-sm text-sm"
    >
      <h3 className="m-0 text-sm font-semibold text-foreground">Bestehende Seite verbinden</h3>
      <ol className="m-0 flex max-w-[64ch] list-decimal flex-col gap-1 pl-md text-sm text-grey-600 dark:text-grey-300">
        <li>
          Öffne auf deiner Seite <em>Einstellungen → Registrierte Benutzer*innen</em> und trage das
          Konto{' '}
          {botAccount ? (
            <strong className="font-medium text-foreground">{botAccount}</strong>
          ) : (
            'des Grünerators'
          )}{' '}
          in die Gruppe „Seiten-Admin“ ein. Nur eintragen, nicht damit einloggen: Fehlversuche
          sperren das Konto bei Antragsgrün für alle.
        </li>
        <li>Du selbst musst dort Admin sein – mit der E-Mail-Adresse deines Grünerator-Kontos.</li>
        <li>Füge die Adresse deiner Seite hier ein.</li>
      </ol>
      <label htmlFor={inputId} className="sr-only">
        Adresse der Antragsgrün-Seite
      </label>
      <div className="flex flex-wrap items-center gap-xs">
        <Input
          id={inputId}
          // Kein type="url": der verlangt ein Schema und blockierte „kv-x.antragsgruen.de/kmv"
          // ohne https:// schon im Browser. Die Adresse prüft der Server.
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://kv-beispiel.antragsgruen.de/kmv"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-invalid={connect.isError}
          aria-describedby={connect.isError ? `${inputId}-error` : undefined}
          className="min-w-0 flex-1 basis-64"
        />
        <Button type="submit" size="sm" disabled={connect.isPending || !url.trim()}>
          {connect.isPending ? 'Wird geprüft …' : 'Verbinden'}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Abbrechen
        </Button>
      </div>
      <FieldError id={`${inputId}-error`} className="m-0 text-xs text-red-700 dark:text-red-300">
        {connect.isError ? connect.error.message : null}
      </FieldError>
    </form>
  );
}

export const prefetch = (queryClient: QueryClient) => {
  void queryClient.prefetchQuery(antragsgruenSitesQuery);
};

export default function AntragsgruenTab() {
  const { data, isPending, isError } = useAntragsgruenSites();
  const hasSites = (data?.sites.length ?? 0) > 0;
  const createdCount = data?.sites.filter((s) => s.kind === 'created').length ?? 0;
  const access = useAntragsgruenSiteAccess(hasSites);

  if (isPending) return <SettingsCardsSkeleton cards={2} />;

  return (
    // Settings design: no tab title, the section heading carries the name.
    <section aria-labelledby="antragsgruen-seiten" className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2
          id="antragsgruen-seiten"
          className="m-0 font-[Raleway] text-xl font-semibold text-foreground-heading"
        >
          Antragsgrün
        </h2>
        <span className="rounded-full bg-primary-100 px-2.5 py-0.5 text-[13px] text-primary-700 dark:bg-primary-950 dark:text-primary-200">
          Experimentell
        </span>
        {data && createdCount > 0 && (
          <span className="ml-auto text-sm tabular-nums text-muted-foreground">
            {createdCount} von {data.limit} Seiten
          </span>
        )}
      </div>

      {isError ? (
        <p className="m-0 border-t border-grey-200 py-md text-[15px] text-muted-foreground dark:border-grey-800">
          Antragsgrün-Seiten konnten nicht geladen werden.
        </p>
      ) : !hasSites ? (
        <p className="m-0 border-t border-grey-200 py-md text-[15px] text-muted-foreground dark:border-grey-800">
          Noch keine Seite. Schreib im Chat zum Beispiel: „Leg mir eine Antragsgrün-Seite für unsere
          Kreismitgliederversammlung an.“
        </p>
      ) : (
        <ul className="m-0 list-none divide-y divide-grey-200 border-y border-grey-200 p-0 dark:divide-grey-800 dark:border-grey-800">
          {data?.sites.map((site) => (
            <SiteRow
              key={site.id}
              site={site}
              botAccount={data.botAccount}
              access={access.isFetching ? 'checking' : (access.data?.[site.id] ?? 'unknown')}
              checking={access.isFetching}
              onCheck={() => void access.refetch()}
            />
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        <p className="m-0">
          Anträge einreichen und Tagesordnung pflegen: immer erst, wenn du bestätigst. Das geht,
          solange der Grünerator auf der Seite Admin ist.
        </p>
        <p className="m-0">
          Beim Anlegen gehen dein Name und deine E-Mail-Adresse an antragsgruen.de, dort bekommst du
          ein eigenes Konto. Der Grünerator speichert nur Titel und Adresse der Seite.
        </p>
      </div>

      {data?.enabled && <ConnectSite botAccount={data.botAccount} />}
    </section>
  );
}
