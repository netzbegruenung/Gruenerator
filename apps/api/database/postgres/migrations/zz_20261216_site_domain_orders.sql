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
                        CHECK (status IN ('awaiting_payment', 'paid', 'registering', 'active', 'failed', 'cancelled', 'ended')),
    problem             TEXT CHECK (problem IN ('taken', 'registrar_error')),
    price_cents         INTEGER NOT NULL,
    autodns_contact_id  TEXT NOT NULL,
    mollie_payment_id   TEXT,
    checkout_url        TEXT,
    error_detail        TEXT,
    expires_at          TIMESTAMPTZ,
    -- Lease für die Registrierung: nur wer diesen Zeitstempel atomar setzt, ruft AutoDNS auf
    -- (doppelte Webhooks). Nach Prozessabsturz läuft die Lease ab und der nächste Lauf übernimmt.
    registration_started_at TIMESTAMPTZ,
    -- Gesetzt, sobald eine gescheiterte Bestellung erstattet ist; bis dahin versucht es der Lauf neu.
    refunded_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS site_domain_orders_site_idx ON site_domain_orders (site_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS site_domain_orders_payment_unique
    ON site_domain_orders (mollie_payment_id) WHERE mollie_payment_id IS NOT NULL;
-- Ein Name kann nur einmal gleichzeitig in Arbeit sein.
CREATE UNIQUE INDEX IF NOT EXISTS site_domain_orders_open_domain_unique
    ON site_domain_orders (domain) WHERE status IN ('awaiting_payment', 'paid', 'registering');
-- Ebenso eine Website: egal welcher Name, höchstens eine Bestellung in Arbeit (site_id NULL
-- zählt nicht, Postgres behandelt NULLs als verschieden).
CREATE UNIQUE INDEX IF NOT EXISTS site_domain_orders_open_site_unique
    ON site_domain_orders (site_id) WHERE status IN ('awaiting_payment', 'paid', 'registering');

-- Verlängerung je Jahr: eine Zeile je Periode (period_end = expires_at der Bestellung, als sie
-- fällig wurde). Den Mollie-Link legt erst der Klick auf „Verlängern“ an; jeder neue Versuch
-- ersetzt mollie_payment_id. Ohne Zahlung bis pay_until wird die Domain zum Ablauf gekündigt.
CREATE TABLE IF NOT EXISTS site_domain_renewals (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES site_domain_orders(id) ON DELETE CASCADE,
    period_end          TIMESTAMPTZ NOT NULL,
    pay_until           TIMESTAMPTZ NOT NULL,
    status              TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'paid', 'lapsed')),
    price_cents         INTEGER NOT NULL,
    mollie_payment_id   TEXT,
    reminded_at         TIMESTAMPTZ,
    -- Eine Zahlung, die erst nach der Kündigung ankam, wird erstattet.
    refunded_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (order_id, period_end)
);

CREATE UNIQUE INDEX IF NOT EXISTS site_domain_renewals_payment_unique
    ON site_domain_renewals (mollie_payment_id) WHERE mollie_payment_id IS NOT NULL;
