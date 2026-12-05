// Every VITE_* setting the game reads must reach the production build in CI.
// A dropped env line builds fine and silently turns a feature off on the live
// site (it happened once to GoatCounter play counts), so check it here.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';

async function sources(dir) {
  const files = [];
  for (const entry of await readdir(dir, {withFileTypes: true})) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await sources(path));
    else if (/\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) files.push(path);
  }
  return files;
}

export function buildStepEnv(workflow) {
  const lines = workflow.split('\n');
  const start = lines.findIndex(line => /^\s*- name: Build production game\s*$/.test(line));
  if (start < 0) throw Error('CI has no "Build production game" step');
  const indent = lines[start].indexOf('-');
  const names = new Set();
  for (const line of lines.slice(start + 1)) {
    if (/^\s*-\s/.test(line) && line.indexOf('-') <= indent) break;
    const key = /^\s+([A-Z][A-Z0-9_]*):/.exec(line)?.[1];
    if (key) names.add(key);
  }
  return names;
}

test('the production build in CI receives every VITE_ setting the game reads', async () => {
  const used = new Set();
  for (const file of await sources('src')) {
    for (const [, name] of (await readFile(file, 'utf8')).matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)) used.add(name);
  }
  assert.ok(used.has('VITE_GOATCOUNTER_CODE') && used.has('VITE_COOP_URL'), 'scan found the known settings');
  const env = buildStepEnv(await readFile('.github/workflows/ci.yml', 'utf8'));
  for (const name of used) assert.ok(env.has(name), `${name} is read by the game but not passed to "Build production game" in ci.yml`);
});

// The build-only preview workflow (preview.yml) feeds PR previews. A preview
// must never count plays or reach the live co-op server, so it sets every
// setting, explicitly empty.
export function buildStepValues(workflow) {
  const lines = workflow.split('\n');
  const start = lines.findIndex(line => /^\s*- name: Build production game\s*$/.test(line));
  if (start < 0) throw Error('Workflow has no "Build production game" step');
  const indent = lines[start].indexOf('-');
  const values = new Map();
  for (const line of lines.slice(start + 1)) {
    if (/^\s*-\s/.test(line) && line.indexOf('-') <= indent) break;
    const match = /^\s+([A-Z][A-Z0-9_]*):\s*(.*)$/.exec(line);
    if (match) values.set(match[1], match[2].trim());
  }
  return values;
}

// The labelled PR render build (render-pr.yml) plays the game in a browser, so
// the same rule holds there.
for (const workflow of ['preview.yml', 'render-pr.yml']) {
  test(`the ${workflow} PR build sets every VITE_ setting the game reads, empty`, async () => {
    const used = new Set();
    for (const file of await sources('src')) {
      for (const [, name] of (await readFile(file, 'utf8')).matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)) used.add(name);
    }
    const values = buildStepValues(await readFile(`.github/workflows/${workflow}`, 'utf8'));
    for (const name of used) assert.equal(values.get(name), '""', `${name} must be set to "" in ${workflow}'s "Build production game" step`);
  });
}

test('the step parser stops at the next step', () => {
  const env = buildStepEnv('    steps:\n      - name: Build production game\n        env:\n          A_B: x\n        run: npm run build\n\n      - name: Next\n        env:\n          OTHER: y\n');
  assert.deepEqual([...env], ['A_B']);
});
