#!/usr/bin/env node
/**
 * Turns a finished desktop frontend build (`apps/web/build`, made with
 * TAURI_ENV_PLATFORM=desktop) into the signed package installed desktop apps
 * load without a new app version. The app side is apps/desktop/src-tauri/src/ota.rs.
 *
 *   node scripts/pack-desktop-ota.mjs <out dir>
 *
 * Needs TAURI_SIGNING_PRIVATE_KEY (and _PASSWORD). In CI that is the secret
 * DESKTOP_OTA_SIGNING_KEY, whose public half is PUBLIC_KEY in ota.rs.
 * Writes <out dir>/api-<n>/latest.json and the package next to it. `n` is
 * `nativeApi` in compat.json: apps built with another number do not see it.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(WEB, 'build');
const ORIGIN = process.env.DESKTOP_OTA_ORIGIN ?? 'https://gruenerator.eu';

/**
 * Tauri allows the inline scripts and styles of the embedded index.html by hash,
 * so changed ones would be blocked. It also swaps these tokens for a fresh nonce
 * on every page load (`replace_csp_nonce` in the tauri crate).
 */
export function withNonces(html) {
  return html
    .replace(/<script(?=[\s>])(?![^>]*\snonce=)/gi, '<script nonce="__TAURI_SCRIPT_NONCE__"')
    .replace(/<style(?=[\s>])(?![^>]*\snonce=)/gi, '<style nonce="__TAURI_STYLE_NONCE__"');
}

function sign(file) {
  execFileSync('pnpm', ['tauri', 'signer', 'sign', file], {
    cwd: path.resolve(WEB, '../desktop'),
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}

/**
 * The app checks this list at every start and each file against it before serving it:
 * the signature of the archive only covers the download, and latest.json is not signed.
 */
export function writeFileList(dir, channel, sequence) {
  const list = path.join(dir, 'ota-files.json');
  rmSync(list, { force: true });
  rmSync(`${list}.sig`, { force: true });
  const files = {};
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const name = path.relative(dir, file).split(path.sep).join('/');
    // Python stays in the app: it is most of the size and only changes with a new
    // runtime, which counts as a native change (compat.json).
    if (name.startsWith('pyodide/')) continue;
    files[name] = createHash('sha256').update(readFileSync(file)).digest('base64');
  }
  writeFileSync(list, JSON.stringify({ channel, sequence, files }));
  sign(list);
}

function pack(outDir) {
  const { nativeApi } = JSON.parse(readFileSync(path.join(WEB, 'desktop-ota/compat.json'), 'utf8'));
  // Commit time: grows with every deploy, and an app release built from the same
  // commit carries the same number (desktop-release.yml).
  const sequence = Number(execFileSync('git', ['log', '-1', '--format=%ct'], { cwd: WEB }));
  const channel = `api-${nativeApi}`;
  const dir = path.join(path.resolve(outDir), channel);
  const file = path.join(dir, `${sequence}.tar.gz`);
  mkdirSync(dir, { recursive: true });

  const index = path.join(BUILD, 'index.html');
  writeFileSync(index, withNonces(readFileSync(index, 'utf8')));
  writeFileList(BUILD, channel, sequence);
  execFileSync('tar', ['--exclude=./pyodide', '-czf', file, '-C', BUILD, '.'], {
    env: { ...process.env, COPYFILE_DISABLE: '1' },
    stdio: 'inherit',
  });

  sign(file);
  const signature = readFileSync(`${file}.sig`, 'utf8').trim();
  rmSync(`${file}.sig`);

  const date = new Date(sequence * 1000).toISOString();
  const manifest = {
    version: date,
    sequence,
    url: `${ORIGIN}/desktop-ota/${channel}/${sequence}.tar.gz`,
    signature,
    // Which apps fit is decided by the channel, not by their version.
    min_binary_version: '0.0.0',
    pub_date: date,
    bundle_size: statSync(file).size,
  };
  writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(manifest));
  console.log(`${file}: ${(manifest.bundle_size / 1e6).toFixed(1)} MB`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('usage: pack.mjs <out dir>');
  pack(process.argv[2]);
}
