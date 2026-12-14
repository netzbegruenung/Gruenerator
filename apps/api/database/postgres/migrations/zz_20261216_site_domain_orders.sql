-- Sites: Domain kaufen (services/sites/domainOrders.ts). Eine Zeile je Kauf; die Verbindung der
-- Domain mit der Website bleibt site_domains. Keine Anschrift: die Inhaberdaten liegen nur im
-- AutoDNS-Handle (autodns_contact_id). Eine Bestellung ist Buchhaltung und kein Nutzerinhalt:
-- kein Papierkorb, und sie bleibt stehen, wenn die Website gelöscht wird (site_id wird NULL).
CREATE TABLE IF NOT EXISTS site_domain_orders (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id             UUID REFERENCES user_sites(id) ON DELETE SET NULL,
    profile_id          UUID REFERENCES profiles(id) ON DELETE SET NULL,
    domain              TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'awaiting_payment'
                        CHECK (status IN ('awaiting_payment', 'paid', 'registering', 'active', 'failed', 'cancelled')),
    problem             TEXT CHECK (problem IN ('taken', 'registrar_error')),
    price_cents         INTEGER NOT NULL,
    autodns_contact_id  TEXT NOT NULL,
    mollie_payment_id   TEXT,
    checkout_url        TEXT,
    error_detail        TEXT,
    expires_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS site_domain_orders_site_idx ON site_domain_orders (site_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS site_domain_orders_payment_unique
    ON site_domain_orders (mollie_payment_id) WHERE mollie_payment_id IS NOT NULL;
-- Ein Name kann nur einmal gleichzeitig in Arbeit sein.
CREATE UNIQUE INDEX IF NOT EXISTS site_domain_orders_open_domain_unique
    ON site_domain_orders (domain) WHERE status IN ('awaiting_payment', 'paid', 'registering');
