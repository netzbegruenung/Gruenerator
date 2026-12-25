-- Sites: eine eigene Domain je Website (services/sites/customDomains.ts).
-- `hostname` ist der Name, den die Person eingetragen hat; die Schreibweise mit bzw. ohne `www.`
-- leitet darauf um und darf deshalb keiner zweiten Website gehören (Index auf dem Namen ohne `www.`).
-- Eine Website im Papierkorb behält ihre Domain, die Auslieferung filtert über user_sites.
CREATE TABLE IF NOT EXISTS site_domains (
    site_id         UUID PRIMARY KEY REFERENCES user_sites(id) ON DELETE CASCADE,
    hostname        TEXT NOT NULL,
    verify_token    TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'failed')),
    problem         TEXT CHECK (problem IN ('txt_missing', 'not_pointing', 'dns_error')),
    alias_active    BOOLEAN NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    verified_at     TIMESTAMPTZ,
    last_checked_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS site_domains_name_unique
    ON site_domains ((regexp_replace(hostname, '^www\.', '')));
