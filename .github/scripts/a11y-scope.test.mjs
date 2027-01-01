import assert from 'node:assert/strict';
import { test } from 'node:test';

import { scope } from './a11y-scope.mjs';

const web = 'apps/web/src/features/chat/ChatPage.tsx';
const api = 'apps/api/routes/chat/messagesController.ts';
const since = (files, status = 'ahead') => ({ status, files });

test('every package that ends up in the bundle triggers the lane', () => {
  for (const pkg of ['docs', 'shared', 'sheets', 'presentations', 'canvas-editor', 'contracts'])
    assert.equal(scope([`packages/${pkg}/src/index.ts`], null).frontend, true, pkg);
});

test('files that are never rendered do not', () => {
  const files = [
    api,
    'packages/chat/src/lib/a.vitest.ts',
    'packages/chat/src/lib/__tests__/helper.ts',
    'apps/web/CLAUDE-testing.md',
    'packages/eslint-config/a11y.js',
    'pnpm-lock.yaml',
  ];
  assert.equal(scope(files, null).frontend, false);
});

test('agents and recipes are Markdown and do', () => {
  assert.equal(scope(['packages/shared/agents/skills/antrag.md'], null).frontend, true);
});

test('the specs and fixtures of the lane itself do', () => {
  for (const file of ['a11y.spec.ts', 'a11yRoutes.ts', 'fixtures/apiFixtures.ts'])
    assert.equal(scope([`apps/web/tests/e2e/${file}`], null).frontend, true, file);
});

test('without a green run the whole pull request counts', () => {
  assert.equal(scope([web, api], null).frontend, true);
});

test('nothing relevant since the last green run skips the lane', () => {
  assert.equal(scope([web, api], since([api])).frontend, false);
  assert.equal(scope([web], since([], 'identical')).frontend, false);
});

test('a relevant change since the last green run does not', () => {
  assert.equal(scope([web, api], since([api, web])).frontend, true);
});

test('rewritten history and a cut-off file list run the lane', () => {
  assert.equal(scope([web], since([], 'diverged')).frontend, true);
  assert.equal(scope([web], since(Array(300).fill(api))).frontend, true);
  assert.deepEqual(scope(Array(3000).fill(api), null), { frontend: true, pdf: true });
});

test('the pdf lane follows its own paths, the workflow triggers both', () => {
  assert.deepEqual(scope(['pnpm-lock.yaml'], null), { frontend: false, pdf: true });
  assert.deepEqual(scope(['apps/api/services/pdf/a.ts'], null), { frontend: false, pdf: true });
  assert.deepEqual(scope(['.github/workflows/a11y.yml'], null), { frontend: true, pdf: true });
});
