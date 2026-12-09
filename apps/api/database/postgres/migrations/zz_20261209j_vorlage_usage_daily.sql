-- Anonymous per-day tally of which design Vorlagen are used, for the
-- instance-admin statistics (services/sharepicVorlagen/vorlagenNutzung.ts).
--
-- No user id, by design: the row is (day, art, vorlage_id, count). Nothing
-- links a count to a person or to the design it produced. A Vorlage that is
-- not public is counted as art 'privat' with an empty id, so its title never
-- reaches the admin view. See packages/contracts/src/schemas/vorlagenNutzung.ts.

CREATE TABLE IF NOT EXISTS vorlage_usage_daily (
    day DATE NOT NULL,
    art TEXT NOT NULL,
    vorlage_id TEXT NOT NULL DEFAULT '',
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, art, vorlage_id)
);
