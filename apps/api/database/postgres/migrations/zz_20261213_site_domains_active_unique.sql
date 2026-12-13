-- Sites: ein Domainname gehört nur unter AKTIVEN Domains einer einzigen Website.
-- Vorher galt der Index für jeden Status: wer einen fremden Namen eintrug und nie DNS setzte,
-- hielt ihn als `pending` für immer, und die echte Inhaberin bekam „schon verbunden“.
-- Jetzt entscheidet der DNS-Nachweis; wer ihn erbringt, während der Name an einer anderen
-- Website aktiv ist, bleibt `pending` mit dem Problem `in_use`.
ALTER TABLE site_domains DROP CONSTRAINT IF EXISTS site_domains_problem_check;
ALTER TABLE site_domains ADD CONSTRAINT site_domains_problem_check
    CHECK (problem IN ('txt_missing', 'not_pointing', 'dns_error', 'in_use'));

DROP INDEX IF EXISTS site_domains_name_unique;
CREATE UNIQUE INDEX IF NOT EXISTS site_domains_active_name_unique
    ON site_domains ((regexp_replace(hostname, '^www\.', '')))
    WHERE status = 'active';
