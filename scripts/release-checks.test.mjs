// Run with: node --test scripts/release-checks.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findReleaseProblem } from './release-checks.mjs';

const ready = { branch: 'main', status: '', behind: 0 };

test('a clean main branch may be released', () => {
  assert.equal(findReleaseProblem(ready), null);
});

test('other branches, open changes and missing commits stop the release', () => {
  assert.match(findReleaseProblem({ ...ready, branch: 'faz-9' }), /faz-9/);
  assert.match(findReleaseProblem({ ...ready, status: '?? secret.txt' }), /secret\.txt/);
  assert.match(findReleaseProblem({ ...ready, behind: 2 }), /2 commit/);
});
