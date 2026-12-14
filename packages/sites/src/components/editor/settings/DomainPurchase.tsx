import {
  SITE_DOMAIN_ORDER_PROBLEM_MESSAGES,
  SITE_DOMAIN_ORDER_STATUS_LABEL,
  type SiteDomainOffer,
  type SiteDomainOrder,
  type SiteDomainOwner,
} from '@gruenerator/contracts';
import { announce, Button, Input, Label } from '@gruenerator/ui';
import { useId, useState } from 'react';

import { useSiteDomainPurchase } from '../../../hooks/useSiteDomainPurchase';
import { useToast } from '../../../hooks/useToast';
import { handleApiError } from '../../../utils/errorHandler';

const euro = (cents: number) =>
  (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

const EMPTY_OWNER: SiteDomainOwner = {
  type: 'person',
  first_name: '',
  last_name: '',
  organization: '',
  street: '',
  postal_code: '',
  city: '',
  country: 'DE',
  email: '',
  phone: '',
};

/** Orders that still move, or that went wrong and need saying so. */
function isOrderWorthShowing(order: SiteDomainOrder | null): order is SiteDomainOrder {
  return order !== null && order.status !== 'cancelled' && order.status !== 'active';
}

function OrderStatus({ order }: { order: SiteDomainOrder }) {
  return (
    <div className="grid gap-xs rounded-lg border border-grey-200 p-sm dark:border-grey-700">
      <p className="text-sm text-foreground">
        <span className="font-semibold">{SITE_DOMAIN_ORDER_STATUS_LABEL[order.status]}</span>
        {` · ${order.domain}`}
      </p>
      {order.status === 'awaiting_payment' && order.checkout_url && (
        <a
          href={order.checkout_url}
          className="text-sm text-primary-700 underline dark:text-primary-300"
        >
          Zur Zahlung
        </a>
      )}
      {(order.status === 'paid' || order.status === 'registering') && (
        <p className="text-sm text-grey-600 dark:text-grey-400">
          Die Registrierung dauert meist wenige Minuten, bei manchen Endungen bis zu einem Tag. Die
          DNS-Einträge richten wir selbst ein.
        </p>
      )}
      {order.status === 'failed' && order.problem && (
        <p className="text-sm text-grey-600 dark:text-grey-400">
          {SITE_DOMAIN_ORDER_PROBLEM_MESSAGES[order.problem]}
        </p>
      )}
    </div>
  );
}

function OwnerForm({
  offer,
  busy,
  onSubmit,
  onBack,
}: {
  offer: SiteDomainOffer;
  busy: boolean;
  onSubmit: (owner: SiteDomainOwner) => void;
  onBack: () => void;
}) {
  const id = useId();
  const [owner, setOwner] = useState<SiteDomainOwner>(EMPTY_OWNER);
  const field = (
    key: Exclude<keyof SiteDomainOwner, 'type' | 'country'>,
    label: string,
    autoComplete: string
  ) => (
    <div className="grid gap-1">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <Input
        id={`${id}-${key}`}
        value={owner[key] ?? ''}
        autoComplete={autoComplete}
        onChange={(e) => setOwner({ ...owner, [key]: e.target.value })}
        required={key !== 'organization'}
      />
    </div>
  );
  return (
    <form
      className="grid gap-sm"
      onSubmit={(e) => {
        e.preventDefault();
        const { organization, ...rest } = owner;
        onSubmit(organization?.trim() ? owner : rest);
      }}
    >
      <p className="text-sm text-foreground">
        <span className="font-semibold">{offer.domain}</span> für {euro(offer.price_cents)} im Jahr.
        Inhaber*in der Domain wirst du bzw. deine Gliederung, nicht der Grünerator.
      </p>
      <fieldset className="grid gap-xs">
        <legend className="mb-xs text-sm font-semibold text-foreground">Inhaber*in</legend>
        <div className="flex gap-sm">
          {(
            [
              ['person', 'Person'],
              ['organization', 'Gliederung oder Verein'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-1 text-sm">
              <input
                type="radio"
                name={`${id}-type`}
                checked={owner.type === value}
                onChange={() => setOwner({ ...owner, type: value })}
              />
              {label}
            </label>
          ))}
        </div>
        {owner.type === 'organization' &&
          field('organization', 'Name der Gliederung', 'organization')}
        {field('first_name', 'Vorname (Ansprechperson)', 'given-name')}
        {field('last_name', 'Nachname', 'family-name')}
        {field('street', 'Straße und Hausnummer', 'street-address')}
        {field('postal_code', 'PLZ', 'postal-code')}
        {field('city', 'Ort', 'address-level2')}
        <div className="grid gap-1">
          <Label htmlFor={`${id}-country`}>Land</Label>
          <select
            id={`${id}-country`}
            className="h-10 rounded-md border border-grey-300 bg-background px-xs text-sm dark:border-grey-600"
            value={owner.country}
            onChange={(e) => setOwner({ ...owner, country: e.target.value === 'AT' ? 'AT' : 'DE' })}
          >
            <option value="DE">Deutschland</option>
            <option value="AT">Österreich</option>
          </select>
        </div>
        {field('email', 'E-Mail', 'email')}
        {field('phone', 'Telefon (international, z. B. +49 30 1234567)', 'tel')}
      </fieldset>
      <p className="text-sm text-grey-600 dark:text-grey-400">
        Die Anschrift geht an die Registrierungsstelle der Domain und wird beim Grünerator nicht
        gespeichert. Bezahlt wird über Mollie.
      </p>
      <div className="flex flex-wrap gap-xs">
        <Button type="submit" disabled={busy}>
          Weiter zur Zahlung
        </Button>
        <Button type="button" variant="ghost" onClick={onBack}>
          Zurück
        </Button>
      </div>
    </form>
  );
}

/** Domain kaufen: suchen, auswählen, Inhaber*in angeben, bei Mollie bezahlen. */
const goToCheckout = (url: string) => window.location.assign(url);

export function DomainPurchase({
  siteId,
  hasDomain,
  onCheckout = goToCheckout,
}: {
  siteId: string;
  hasDomain: boolean;
  /** Where the Mollie link goes; the tests pass their own. */
  onCheckout?: (url: string) => void;
}) {
  const { data, search, order, isBusy } = useSiteDomainPurchase(siteId);
  const toast = useToast();
  const id = useId();
  const [name, setName] = useState('');
  const [offers, setOffers] = useState<SiteDomainOffer[] | null>(null);
  const [chosen, setChosen] = useState<SiteDomainOffer | null>(null);

  if (!data?.enabled) return null;
  if (isOrderWorthShowing(data.order)) return <OrderStatus order={data.order} />;
  if (hasDomain) return null;

  if (chosen) {
    return (
      <OwnerForm
        offer={chosen}
        busy={isBusy}
        onBack={() => setChosen(null)}
        onSubmit={(owner) =>
          void order({ domain: chosen.domain, owner })
            .then(({ checkout_url }) => onCheckout(checkout_url))
            .catch((err: unknown) => handleApiError(err, toast))
        }
      />
    );
  }

  return (
    <div className="grid gap-xs">
      <form
        className="grid gap-xs"
        onSubmit={(e) => {
          e.preventDefault();
          void search(name)
            .then((found) => {
              setOffers(found);
              const free = found.filter((o) => o.available).length;
              announce(free > 0 ? `${free} Domains frei` : 'Keine der Domains ist frei');
            })
            .catch((err: unknown) => handleApiError(err, toast));
        }}
      >
        <Label htmlFor={`${id}-name`}>Domain kaufen</Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="dein-name"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
        />
        <Button
          type="submit"
          variant="outline"
          disabled={isBusy || name.trim() === ''}
          className="justify-self-start"
        >
          Verfügbarkeit prüfen
        </Button>
      </form>
      {offers && (
        <ul className="grid gap-xs" aria-label="Gefundene Domains">
          {offers.map((offer) => (
            <li
              key={offer.domain}
              className="flex items-center justify-between gap-sm rounded-lg border border-grey-200 px-sm py-xs dark:border-grey-700"
            >
              <span className="text-sm text-foreground">
                {offer.domain}
                <span className="text-grey-600 dark:text-grey-400">
                  {offer.available ? ` · ${euro(offer.price_cents)} im Jahr` : ' · vergeben'}
                </span>
              </span>
              {offer.available && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setChosen(offer)}
                  aria-label={`${offer.domain} auswählen`}
                >
                  Auswählen
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
