-- Grünerator Wrapped: frozen stories per edition (services/wrapped/).
-- `ref` is 'platform' or a Landesverband id; `published_at` NULL = draft,
-- visible only to instance admins with ?preview=1.
CREATE TABLE IF NOT EXISTS wrapped_snapshots (
    edition TEXT NOT NULL,
    ref TEXT NOT NULL,
    payload JSONB NOT NULL,
    computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ,
    PRIMARY KEY (edition, ref)
);
