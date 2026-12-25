import {
  SITE_DOMAIN_PROBLEM_MESSAGES,
  SITE_DOMAIN_STATUS_LABEL,
  type SiteDomain,
} from '@gruenerator/contracts';
import { announce, Button, Input, Label } from '@gruenerator/ui';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

import { useSiteDomain } from '../../../hooks/useSiteDomain';
import { useSiteDomainPurchase } from '../../../hooks/useSiteDomainPurchase';
import { useToast } from '../../../hooks/useToast';
import { handleApiError } from '../../../utils/errorHandler';

import { DomainPurchase } from './DomainPurchase';

export const DOMAIN_PROBLEM_MESSAGES = SITE_DOMAIN_PROBLEM_MESSAGES;

/** The host fetches the certificate within this time after activation (Salt timer). */
const CERT_SETUP_MS = 10 * 60 * 1000;

const STATUS_TEXT = SITE_DOMAIN_STATUS_LABEL;

/** Read out the result of „Verbinden“ or „Jetzt prüfen“; the status line itself is no live region. */
function announceDomain(domain: SiteDomain | null) {
  if (!domain) return;
  const problem =
    domain.problem && domain.status !== 'active' ? DOMAIN_PROBLEM_MESSAGES[domain.problem] : '';
  announce(`${STATUS_TEXT[domain.status]}: ${domain.hostname}. ${problem}`.trim());
}

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-xs">
      <code className="min-w-0 flex-1 break-all rounded-md bg-grey-50 px-xs py-1 text-xs text-foreground dark:bg-grey-800">
        {value}
      </code>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`${label} kopieren`}
        onClick={() => {
          void navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? (
          <Check className="size-4" aria-hidden />
        ) : (
          <Copy className="size-4" aria-hidden />
        )}
      </Button>
    </div>
  );
}

function DnsRecord({ type, name, value }: { type: string; name: string; value: string }) {
  return (
    <div className="grid gap-1 border-t border-grey-200 py-xs first:border-t-0 dark:border-grey-700">
      <span className="text-xs font-semibold text-grey-600 dark:text-grey-400">{type}</span>
      <CopyValue label={`Name des ${type}-Eintrags`} value={name} />
      <CopyValue label={`Wert des ${type}-Eintrags`} value={value} />
    </div>
  );
}

function ConnectedDomain({
  domain,
  target,
  addresses,
  busy,
  managed,
  onCheck,
  onDisconnect,
}: {
  domain: SiteDomain;
  target: string;
  addresses: string[];
  busy: boolean;
  /** Bought through us: we set the records ourselves, so no instructions. */
  managed: boolean;
  onCheck: () => void;
  onDisconnect: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [mountedAt] = useState(() => Date.now());
  // Without a public-suffix list `gruene-graz.or.at` (a Hauptdomain) and `wahl.anna.de` (a
  // subdomain) look alike; for those both ways are shown and the provider decides.
  const pointing: 'cname' | 'apex' | 'either' = domain.hostname.startsWith('www.')
    ? 'cname'
    : domain.hostname.split('.').length === 2
      ? 'apex'
      : 'either';
  const addressRecords = addresses.map((address) => (
    <DnsRecord
      key={address}
      type={address.includes(':') ? 'AAAA' : 'A'}
      name={domain.hostname}
      value={address}
    />
  ));
  return (
    <div className="grid gap-sm">
      <p className="text-sm text-foreground">
        <span className="font-semibold">{STATUS_TEXT[domain.status]}</span>
        {domain.status === 'active' ? (
          <>
            {': '}
            <a
              href={`https://${domain.hostname}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-700 underline dark:text-primary-300"
            >
              {domain.hostname}
            </a>
          </>
        ) : (
          ` · ${domain.hostname}`
        )}
      </p>
      {domain.status === 'active' &&
        domain.verified_at &&
        mountedAt - Date.parse(domain.verified_at) < CERT_SETUP_MS && (
          <p className="text-sm text-grey-600 dark:text-grey-400">
            Die Verschlüsselung wird gerade eingerichtet. In bis zu zehn Minuten ist deine Website
            unter der Domain erreichbar.
          </p>
        )}
      {domain.problem && domain.status !== 'active' && (
        <p className="text-sm text-grey-600 dark:text-grey-400">
          {DOMAIN_PROBLEM_MESSAGES[domain.problem]}
        </p>
      )}

      {domain.status !== 'active' && !managed && (
        <div>
          <p className="mb-xs text-sm text-grey-600 dark:text-grey-400">
            Trag diese Einträge bei dem Anbieter ein, bei dem deine Domain liegt. Bis sie wirken,
            kann es ein paar Minuten bis Stunden dauern; wir prüfen regelmäßig von selbst.
          </p>
          <div className="rounded-lg border border-grey-200 px-sm dark:border-grey-700">
            {pointing === 'apex' ? (
              addressRecords
            ) : (
              <DnsRecord type="CNAME" name={domain.hostname} value={target} />
            )}
            <DnsRecord
              type="TXT"
              name={domain.verify_record_name}
              value={domain.verify_record_value}
            />
          </div>
          {pointing === 'either' && addresses.length > 0 && (
            <>
              <p className="mt-sm mb-xs text-sm text-grey-600 dark:text-grey-400">
                Ist {domain.hostname} deine Hauptdomain (etwa bei .or.at oder .co.at), lässt dein
                Anbieter dort keinen CNAME zu. Trag dann statt des CNAME diese Einträge ein:
              </p>
              <div className="rounded-lg border border-grey-200 px-sm dark:border-grey-700">
                {addressRecords}
              </div>
            </>
          )}
          {pointing !== 'cname' && addresses.length === 0 && (
            <p className="mt-xs text-sm text-grey-600 dark:text-grey-400">
              Für eine Domain ohne „www“ brauchst du A- und AAAA-Einträge mit denselben Adressen wie{' '}
              {target}.
            </p>
          )}
        </div>
      )}

      <p className="text-sm text-grey-600 dark:text-grey-400">
        {domain.alias_active
          ? `${domain.alias_hostname} leitet auf ${domain.hostname} weiter.`
          : `Optional: lass auch ${domain.alias_hostname} auf ${target} zeigen, dann leitet es weiter.`}{' '}
        Der TXT-Eintrag muss bleiben, solange die Domain verbunden ist.
      </p>

      <div className="flex flex-wrap items-center gap-xs">
        <Button type="button" variant="outline" onClick={onCheck} disabled={busy}>
          Jetzt prüfen
        </Button>
        {managed ? (
          <p className="text-sm text-grey-600 dark:text-grey-400">
            Diese Domain wurde über uns gekauft und wird von uns verwaltet, deshalb kann sie hier
            nicht getrennt werden. Zum Umzug zu einem anderen Anbieter nutze den Umzugscode im
            Domain-Kauf-Bereich oben.
          </p>
        ) : confirming ? (
          <>
            <Button type="button" variant="destructive" onClick={onDisconnect} disabled={busy}>
              Wirklich trennen
            </Button>
            <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
              Abbrechen
            </Button>
          </>
        ) : (
          <Button type="button" variant="ghost" onClick={() => setConfirming(true)} disabled={busy}>
            Domain trennen
          </Button>
        )}
      </div>
    </div>
  );
}

export function DomainSettings({ siteId }: { siteId: string }) {
  const { data, isLoading, connect, check, disconnect, isBusy } = useSiteDomain(siteId);
  const purchase = useSiteDomainPurchase(siteId);
  const bought = purchase.data?.order;
  // We run the records of a domain we registered (or are registering), not of anything else.
  const managedDomain =
    bought && ['paid', 'registering', 'active'].includes(bought.status) ? bought.domain : null;
  const toast = useToast();
  const [input, setInput] = useState('');

  if (isLoading) {
    return (
      <div className="h-11 animate-pulse rounded-lg bg-grey-100 dark:bg-grey-800" aria-hidden />
    );
  }
  if (!data?.target) return null;
  const { target } = data;

  const run = async (action: () => Promise<unknown>, success?: string) => {
    try {
      await action();
      if (success) toast.success(success);
    } catch (err) {
      handleApiError(err, toast);
    }
  };

  return (
    <section aria-labelledby="settings-domain" className="mt-lg">
      <h4 id="settings-domain" className="mb-sm text-base font-semibold text-foreground">
        Eigene Domain
      </h4>
      <div className="mb-sm">
        <DomainPurchase siteId={siteId} hasDomain={data.domain !== null} />
      </div>
      {data.domain ? (
        <ConnectedDomain
          domain={data.domain}
          target={target}
          addresses={data.target_addresses}
          busy={isBusy}
          managed={managedDomain === data.domain.hostname}
          onCheck={() => void run(async () => announceDomain((await check()).domain))}
          onDisconnect={() => void run(disconnect, 'Domain getrennt')}
        />
      ) : (
        <form
          className="grid gap-xs"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const { domain } = await connect(input);
              setInput('');
              announceDomain(domain);
            });
          }}
        >
          <Label htmlFor="site-domain">Domain</Label>
          <Input
            id="site-domain"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="www.dein-name.de"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
          />
          <p className="text-sm text-grey-600 dark:text-grey-400">
            Deine Website erscheint dann unter deiner eigenen Domain. Die Domain brauchst du bei
            einem Anbieter deiner Wahl.
          </p>
          <Button
            type="submit"
            disabled={isBusy || input.trim() === ''}
            className="justify-self-start"
          >
            Domain verbinden
          </Button>
        </form>
      )}
    </section>
  );
}
