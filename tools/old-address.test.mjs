import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {forwardURL, forwardPage, writeOldAddress} from './old-address.mjs';

const site = 'https://bellummagnum.com/';
const at = href => new URL(href);

test('old links forward to the same page, query and hash on the new address', () => {
  assert.equal(forwardURL(at('https://codymorterud.com/sector-control/'), site), 'https://bellummagnum.com/');
  assert.equal(forwardURL(at('https://codymorterud.com/sector-control'), site), 'https://bellummagnum.com/');
  assert.equal(forwardURL(at('https://codymorterud.com/sector-control/?coop=abc&map=verdun#x'), site), 'https://bellummagnum.com/?coop=abc&map=verdun#x');
  assert.equal(forwardURL(at('https://codymorterud.com/sector-control/armory/'), site), 'https://bellummagnum.com/armory/');
  assert.equal(forwardURL(at('https://codymorterud.com/sector-control/index.html?ref=x'), site), 'https://bellummagnum.com/index.html?ref=x');
  // Never another host, whatever the path holds.
  assert.equal(forwardURL(at('https://codymorterud.com/sector-control//evil.example/'), site), 'https://bellummagnum.com/evil.example/');
  assert.equal(forwardURL(at('https://codymorterud.com/elsewhere'), site), 'https://bellummagnum.com/');
});

test('the page forwards in the browser and carries the marker the pipeline looks for', async () => {
  const page = forwardPage(site, 'Bellum Magnum');
  assert.match(page, /bellum-magnum-forward/);
  assert.match(page, /noindex/);
  const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  let target;
  const location = Object.assign(at('https://codymorterud.com/sector-control/?coop=room1'), {replace: url => { target = url; }});
  vm.runInNewContext(script, {location, URL});
  assert.equal(target, 'https://bellummagnum.com/?coop=room1');
  const dir = await mkdtemp(join(tmpdir(), 'old-address-'));
  await writeOldAddress(dir);
  for (const file of ['index.html', 'armory/index.html', '404.html']) assert.match(await readFile(join(dir, file), 'utf8'), /bellum-magnum-forward/);
});
