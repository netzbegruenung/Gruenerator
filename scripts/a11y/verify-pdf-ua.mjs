#!/usr/bin/env node
/**
 * Validates every PDF in the given directories with veraPDF (PDF/UA-1) and exits 1 on a failure.
 *
 *   node scripts/a11y/verify-pdf-ua.mjs <dir>...      (veraPDF: $VERAPDF or `verapdf` on PATH)
 *
 * - A PDF whose failed rules are all in KNOWN_RULES passes; any other failed rule fails the run and
 *   is printed with its clause, test number and description.
 * - PDFs with `canary-` in the name are the opposite: they are written WITHOUT a title and must FAIL. A
 *   validator that passes them checks nothing (same trap as the axe lane that skipped 22 of 22).
 * - Fewer PDFs than MIN_PDFS also fails, so an empty fixture directory cannot turn the job green.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Known violations of current exports. Each entry needs a tracking issue; a rule not listed here
 * fails the job. Key: `<clause>-<testNumber>`. Empty on purpose: all current fixtures pass.
 *
 * Example: '7.2-34': 'https://github.com/Movm/ggraphic/issues/NNN — one-line reason',
 */
const KNOWN_RULES = {};

const MIN_PDFS = 20;
const verapdf = process.env.VERAPDF || 'verapdf';
const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error('usage: verify-pdf-ua.mjs <dir>...');
  process.exit(2);
}

const files = dirs.flatMap((dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.pdf'))
    .sort()
    .map((f) => path.join(dir, f))
);

const decode = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** The failed rules of one PDF as `{ key, clause, test, description, checks }`. */
function validate(file) {
  const run = spawnSync(verapdf, ['--flavour', 'ua1', '--format', 'xml', file], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (run.error) throw run.error;
  const xml = run.stdout;
  if (!/<validationReport[^>]*jobEndStatus="normal"/.test(xml)) {
    throw new Error(`veraPDF could not process ${file}: ${run.stderr || xml.slice(0, 300)}`);
  }
  return [
    ...xml.matchAll(
      /<rule [^>]*clause="([^"]+)" testNumber="(\d+)" status="failed" failedChecks="(\d+)"[^>]*>\s*<description>([^<]*)/g
    ),
  ].map(([, clause, test, checks, description]) => ({
    key: `${clause}-${test}`,
    clause,
    test,
    checks,
    description: decode(description),
  }));
}

let failures = 0;
for (const file of files) {
  const name = path.basename(file);
  const failed = validate(file);
  if (name.includes('canary-')) {
    if (failed.length === 0) {
      failures++;
      console.log(`FAIL ${name}: canary passed, but it must violate PDF/UA. The validator is blind.`);
    } else {
      console.log(`ok   ${name} (canary failed as intended: ${failed.map((r) => r.key).join(', ')})`);
    }
    continue;
  }
  const unknown = failed.filter((r) => !(r.key in KNOWN_RULES));
  for (const r of failed.filter((r) => r.key in KNOWN_RULES)) {
    console.log(`known ${name}: ${r.key} ${KNOWN_RULES[r.key]}`);
  }
  if (unknown.length === 0) {
    console.log(`ok   ${name}`);
    continue;
  }
  failures++;
  console.log(`FAIL ${name}`);
  for (const r of unknown) {
    console.log(
      `       ISO 14289-1 ${r.clause}, test ${r.test} (${r.checks}x): ${r.description}`
    );
    console.log(`::error title=PDF/UA ${name}::${r.clause}-${r.test}: ${r.description.slice(0, 200)}`);
  }
}

const real = files.filter((f) => !path.basename(f).includes('canary-')).length;
if (real < MIN_PDFS) {
  failures++;
  console.log(`FAIL only ${real} fixture PDFs found, expected at least ${MIN_PDFS}.`);
}
console.log(`\n${files.length} PDFs checked, ${failures} failure(s).`);
process.exit(failures === 0 ? 0 : 1);
