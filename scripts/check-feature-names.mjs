#!/usr/bin/env node
/**
 * A feature's display name lives in `packages/contracts/src/copy/<feature>.ts`.
 * This fails when it is typed anywhere else, so that a rename stays a change to
 * that one module. See docs/CLAUDE-naming.md.
 *
 * Reads string literals, templates and JSX text. Comments, ids and paths
 * (lowercase), tests, generated files and the legal notices are not checked.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import ts from 'typescript';

const FEATURES = [
  {
    module: 'packages/contracts/src/copy/schedulePoll.ts',
    constant: 'SCHEDULE_POLL_COPY',
    allowed: [
      {
        file: 'apps/api/routes/chat/agents/nuudelTools.ts',
        reason: '„Terminumfrage“ is the generic word for a nuudel date poll',
      },
      {
        file: 'apps/web/src/features/settings/tabs/NuudelTab.tsx',
        reason: 'example chat prompt for a nuudel poll',
      },
    ],
  },
];

const SKIP =
  /\.(vitest|test)\.|\/(tests?|__tests__|__fixtures__|migrations|evals)\/|\.generated\.|\.d\.ts$|\/Datenschutz\.tsx$/;

const parse = (file) =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

/** `export const NAME = { … } as const` → its string and string-array members. */
function readCopy({ module, constant }) {
  const values = new Map();
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === constant) {
      const object = ts.isAsExpression(node.initializer)
        ? node.initializer.expression
        : node.initializer;
      for (const p of object.properties) {
        const value = ts.isAsExpression(p.initializer) ? p.initializer.expression : p.initializer;
        if (ts.isStringLiteral(value)) values.set(p.name.getText(), value.text);
        if (ts.isArrayLiteralExpression(value)) {
          values.set(
            p.name.getText(),
            value.elements.map((e) => e.text)
          );
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(module));
  const [name, plural, searchWords] = ['name', 'plural', 'searchWords'].map((k) => values.get(k));
  if (!name || !plural || !searchWords) {
    throw new Error(`${module}: ${constant} needs name, plural and searchWords as literals`);
  }
  const former = searchWords.map((w) => w[0].toUpperCase() + w.slice(1));
  return [...new Set([name, plural, ...former])];
}

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .split('\n')
  .filter((f) => /^(apps|packages|services)\/.*\.tsx?$/.test(f) && !SKIP.test(f));

const failures = [];

for (const feature of FEATURES) {
  const names = readCopy(feature);
  const used = new Set();
  for (const file of files) {
    if (file === feature.module) continue;
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue; // tracked but deleted in the working tree
    }
    if (![feature.constant, ...names].some((n) => text.includes(n))) continue;
    const source = parse(file);
    const visit = (node) => {
      const isText =
        ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node);
      if (isText && names.some((n) => node.text.includes(n))) {
        if (feature.allowed.some((a) => a.file === file)) used.add(file);
        else {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart());
          failures.push(`${file}:${line + 1} types the name; use ${feature.constant}`);
        }
      }
      // A placeholder in quotes is printed as typed: `'(${COPY.name})'`.
      if (ts.isStringLiteral(node) && node.text.includes(`\${${feature.constant}`)) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        failures.push(`${file}:${line + 1} has a placeholder in quotes; use a template`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  for (const { file } of feature.allowed) {
    if (!used.has(file)) failures.push(`${file}: allowlisted but no longer matches, remove it`);
  }
}

if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('✓ feature names are only typed in their copy module');
