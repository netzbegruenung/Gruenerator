-- Sites get optional subpages: `sections.blocks` becomes `sections.pages`, the first page being
-- the home page (slug ''). Published snapshots (version 2 -> 3) are converted the same way so
-- live sites stay online. Idempotent: only rows that still carry `blocks` and no `pages` change.
UPDATE user_sites
SET sections = (sections - 'blocks') || jsonb_build_object(
  'pages',
  jsonb_build_array(jsonb_build_object(
    'id', 'start', 'slug', '', 'title', '', 'blocks', sections -> 'blocks'
  ))
)
WHERE jsonb_typeof(sections -> 'blocks') = 'array' AND NOT (sections ? 'pages');

UPDATE user_sites
SET published_snapshot = jsonb_set(
  jsonb_set(
    published_snapshot,
    '{sections}',
    ((published_snapshot -> 'sections') - 'blocks') || jsonb_build_object(
      'pages',
      jsonb_build_array(jsonb_build_object(
        'id', 'start', 'slug', '', 'title', '',
        'blocks', published_snapshot -> 'sections' -> 'blocks'
      ))
    )
  ),
  '{version}', '3'::jsonb
)
WHERE jsonb_typeof(published_snapshot -> 'sections' -> 'blocks') = 'array'
  AND NOT (published_snapshot -> 'sections' ? 'pages');

-- Draft rooms keep the old block order keys; delete them so the draft reseeds from the row.
-- Site draft rooms store their Yjs rows under the bare site id.
DELETE FROM yjs_document_updates WHERE document_id IN (SELECT id FROM user_sites);
DELETE FROM yjs_document_snapshots WHERE document_id IN (SELECT id FROM user_sites);
