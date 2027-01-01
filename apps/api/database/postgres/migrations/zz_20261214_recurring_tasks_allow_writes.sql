-- Opt-in for background writes in recurring tasks: when true, the headless run
-- executes create-type confirm actions directly (e.g. boards_tasks add_card)
-- instead of refusing them for lack of a confirmable thread. Deletes, shares
-- and publishes stay refused in background runs regardless.
ALTER TABLE recurring_tasks ADD COLUMN IF NOT EXISTS allow_writes BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE recurring_tasks OWNER TO gruenerator;
