/**
 * Generate documentation/src/generated/ui-labels.json — a flat, namespaced map
 * of the web app's stable UI catalog labels (tool/menu/Landesverband names),
 * derived directly from the source configs. The docs embed these via <UiLabel>,
 * so a rename in code flows into the docs on regeneration instead of drifting.
 *
 * Extraction is AST-based (TypeScript compiler API) rather than importing the
 * configs: those pull in react-icons / Vite `import.meta.env`, which don't
 * resolve under plain Node. We only read string literals, so we never execute
 * the app. Every object literal that carries a string `id` AND a string
 * `title`/`label` becomes one entry — this uniformly covers array catalogs,
 * nested dropdown `items`, and objects assigned inside builder functions.
 *
 * Usage:
 *   node scripts/generate-ui-labels.mjs           # write the JSON
 *   node scripts/generate-ui-labels.mjs --check    # fail if committed JSON is stale
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { findDeclaration, objectEntries, parse, unwrap, walk } from './lib/ast.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..'); // documentation/scripts → repo root
// The editor is the installed @ggraphic/editor package (#5212), which ships
// compiled JS: read its dist files. Resolved from this package, which declares
// it, because the docs CI installs only `@gruenerator/documentation...`.
const requireFromDocs = createRequire(path.join(REPO_ROOT, 'documentation/package.json'));
const editorFile = (subpath) =>
  path.relative(REPO_ROOT, requireFromDocs.resolve(`@ggraphic/editor/internal/${subpath}`));
const OUT_FILE = path.join(REPO_ROOT, 'documentation/src/generated/ui-labels.json');

// group → source file (relative to repo root). The group namespaces ids so the
// same id in two catalogs (e.g. `office`) can't collide.
const SOURCES = [
  { group: 'catalog', file: 'apps/web/src/features/global-search/toolCatalog.ts' },
  { group: 'workplace', file: 'apps/web/src/config/workplaceToolsConfig.ts' },
  {
    group: 'workplace-create',
    file: 'apps/web/src/features/workplace/components/NewContentMenu.tsx',
  },
  { group: 'menu', file: 'apps/web/src/components/layout/Header/menuData.tsx' },
  { group: 'lv', file: 'packages/shared/src/agents/landesverbaende.ts' },
  { group: 'composer', file: 'apps/web/src/features/docs/composerLabels.ts' },
  { group: 'canvas', file: 'packages/canvas-editor/src/configs/freeform_full.config.tsx' },
  { group: 'canvas', file: 'packages/canvas-editor/src/configs/commonSections.ts' },
  { group: 'canvas', file: 'packages/canvas-editor/src/components/CanvasEditor/vorlagenTab.ts' },
  { group: 'canvas', file: 'packages/canvas-editor/src/components/CanvasEditor/designTab.ts' },
];

function stringProp(obj, name) {
  for (const p of obj.properties) {
    if (ts.isPropertyAssignment(p) && p.name && ts.isIdentifier(p.name) && p.name.text === name) {
      const value = unwrap(p.initializer);
      if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return value.text;
    }
  }
  return undefined;
}

function objectProp(obj, name) {
  for (const p of obj.properties) {
    if (
      ts.isPropertyAssignment(p) &&
      p.name &&
      ts.isIdentifier(p.name) &&
      p.name.text === name &&
      ts.isObjectLiteralExpression(p.initializer)
    ) {
      return p.initializer;
    }
  }
  return undefined;
}

function extractFile(group, absFile, out, warnings) {
  const text = readFileSync(absFile, 'utf-8');
  const sf = ts.createSourceFile(absFile, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const id = stringProp(node, 'id');
      const title = stringProp(node, 'title') ?? stringProp(node, 'label');
      if (id && title) {
        const key = `${group}.${id}`;
        const entry = { title };
        const subtitle = stringProp(node, 'subtitle') ?? stringProp(node, 'description');
        if (subtitle) entry.subtitle = subtitle;
        const routePath = stringProp(node, 'path');
        if (routePath) entry.path = routePath;
        // Landesverband entries also carry the shared notebook + hub slug — the
        // drift-prone ids AgentTiles links to. Only LV objects have these fields.
        const notebookId = stringProp(node, 'notebookId');
        if (notebookId) entry.notebook = notebookId.replace(/-notebook$/, '');
        const hub = objectProp(node, 'hub');
        const agentSlug = hub && stringProp(hub, 'slug');
        if (agentSlug) entry.agentSlug = agentSlug;
        if (out[key] && JSON.stringify(out[key]) !== JSON.stringify(entry)) {
          warnings.push(`duplicate key "${key}" with differing values — last one wins`);
        }
        out[key] = entry;
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
}

function generate() {
  const out = {};
  const warnings = [];
  for (const { group, file } of SOURCES) {
    extractFile(group, path.join(REPO_ROOT, file), out, warnings);
  }
  // Command ids are object keys rather than `id` properties. Keep the docs
  // tied to the same registry as keyboard shortcuts and the context menu.
  const commands = findDeclaration(
    parse(editorFile('utils/canvasCommandRegistry')),
    'CANVAS_COMMANDS'
  );
  if (!commands || !ts.isObjectLiteralExpression(commands)) {
    throw new Error('Cannot read CANVAS_COMMANDS for UI labels');
  }
  // The labels live in the German message catalogue, keyed by the same ids.
  const catalogue = findDeclaration(parse(editorFile('i18n/de')), 'de');
  const labels =
    catalogue && ts.isObjectLiteralExpression(catalogue)
      ? objectProp(catalogue, 'commands')
      : undefined;
  if (!labels) throw new Error('Cannot read the commands of the German message catalogue');
  for (const [id] of objectEntries(commands)) {
    const title = stringProp(labels, id);
    if (!title) throw new Error(`Cannot read canvas command label: ${id}`);
    out[`canvas-command.${id}`] = { title };
  }
  // The share tab reads its label from the catalogue (`shareTab` is a getter).
  const shell =
    catalogue && ts.isObjectLiteralExpression(catalogue) && objectProp(catalogue, 'shell');
  const shareTitle = shell && stringProp(shell, 'share');
  if (!shareTitle) throw new Error('Cannot read the share label of the German message catalogue');
  out['canvas.share'] = { title: shareTitle };
  // The Download button of the share popover reads its label from the catalogue too.
  // The text comes from there, but the button must still exist: find it by its
  // label, which must be that catalogue key, so removing or relabelling the
  // button fails here instead of leaving a label for nothing. The icon is not
  // checked: it is the editor's choice and changes with it.
  const downloads = [];
  // The dist is compiled JSX: `_jsx(ShareTile, { label: t.shell.downloadTab, … })`
  // (an `IconButton` before @ggraphic/editor 0.1.0-alpha.14).
  walk(parse(editorFile('components/TopBar/ShareDropdown')), (node) => {
    if (!ts.isCallExpression(node) || node.arguments[0]?.getText() !== 'ShareTile') return;
    const props = node.arguments[1];
    if (!props || !ts.isObjectLiteralExpression(props)) return;
    const label = props.properties.find(
      (prop) => ts.isPropertyAssignment(prop) && prop.name.getText() === 'label'
    );
    if (
      label &&
      ts.isPropertyAssignment(label) &&
      label.initializer.getText() === 't.shell.downloadTab'
    )
      downloads.push(label);
  });
  if (downloads.length !== 1) {
    throw new Error(
      'Expected one Download ShareTile labelled t.shell.downloadTab in ShareDropdown'
    );
  }
  const downloadTitle = shell && stringProp(shell, 'downloadTab');
  if (!downloadTitle)
    throw new Error('Cannot read the download label of the German message catalogue');
  out['canvas.download'] = { title: downloadTitle };
  // Sort keys for stable, diff-friendly output.
  const sorted = {};
  for (const key of Object.keys(out).sort()) sorted[key] = out[key];
  return {
    json: JSON.stringify(sorted, null, 2) + '\n',
    count: Object.keys(sorted).length,
    warnings,
  };
}

const check = process.argv.includes('--check');
const { json, count, warnings } = generate();
for (const w of warnings) console.warn(`⚠️  ${w}`);

if (check) {
  let current = '';
  try {
    current = readFileSync(OUT_FILE, 'utf-8');
  } catch {
    // missing file → treat as stale
  }
  if (current !== json) {
    console.error(
      `✗ ui-labels.json is out of date (${count} labels expected).\n` +
        `  A UI catalog label changed in code but the manifest wasn't regenerated.\n` +
        `  Run: pnpm --filter @gruenerator/documentation labels:generate`
    );
    process.exit(1);
  }
  console.log(`✓ ui-labels.json is up to date (${count} labels).`);
} else {
  mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, json);
  console.log(`✓ Wrote ${count} labels → ${path.relative(REPO_ROOT, OUT_FILE)}`);
}
