// Run: node --test .claude/hooks/protect-files.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const hook = fileURLToPath(new URL('./protect-files.mjs', import.meta.url));
const run = (input) => spawnSync(process.execPath, [hook], { input, encoding: 'utf8' });
const edit = (file_path) => run(JSON.stringify({ tool_name: 'Edit', tool_input: { file_path } }));

test('protected files are blocked with exit 2 and a reason', () => {
  for (const f of ['.env', '/repo/.env', 'C:\\repo\\.env.staging', 'C:\\repo\\.ENV', '.env.', '.env::$DATA',
    '/repo/package-lock.json', 'starters/x/package-lock.json', '/repo/.git/config']) {
    const r = edit(f);
    assert.equal(r.status, 2, f);
    assert.match(r.stderr, /^Blocked: /, f);
  }
});

test('ordinary files are allowed', () => {
  for (const f of ['.env.example', 'C:\\repo\\server\\env.ts', '/repo/package.json', '/repo/.github/workflows/ci.yml', '.gitignore', '../repo/src/App.tsx']) {
    assert.equal(edit(f).status, 0, f);
  }
});

test('input the guard cannot read is blocked, not allowed', () => {
  for (const input of ['', 'not json', '{}', '{"tool_input":{}}', '{"tool_input":{"file_path":5}}']) {
    assert.equal(run(input).status, 2, input);
  }
});
