// How the game's files reach the browser: once, compressed, and never stale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { createAssets } from '../server/assets.js';

async function open(t) {
  const dir = await mkdtemp(join(tmpdir(), 'skirry-assets-'));
  await cp(fileURLToPath(new URL('../public', import.meta.url)), dir, { recursive: true });
  const start = async () => {
    const serve = createAssets(dir);
    const server = createServer((req, res) => serve(req, res, req.url.split('?')[0]));
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    t.after(() => server.close());
    return (path, headers = {}) => new Promise((done, fail) => {
      request({ port: server.address().port, host: '127.0.0.1', path, headers, agent: false }, (res) => {
        const parts = [];
        res.on('data', (part) => parts.push(part));
        res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
      }).on('error', fail).end();
    });
  };
  t.after(() => rm(dir, { recursive: true, force: true }));
  return { dir, start, get: await start() };
}

const FOR_GOOD = 'public, max-age=31536000, immutable';
const addresses = (page) => [...page.body.toString().matchAll(/(?:src|href)="(\/v\/[^"]+)"/g)].map((m) => m[1]);

test('a page lists all of its code at addresses that browsers can keep for good', async (t) => {
  const { get } = await open(t);
  for (const path of ['/', '/play.html']) {
    const page = await get(path);
    assert.equal(page.headers['cache-control'], 'no-cache');
    const listed = addresses(page);
    assert.ok(listed.some((address) => address.endsWith('/style.css')));
    for (const address of listed) {
      const file = await get(address);
      assert.equal(file.status, 200, address);
      assert.equal(file.headers['cache-control'], FOR_GOOD);
      // Whatever a listed module imports must be listed too.
      if (!address.endsWith('.js')) continue;
      for (const [, path] of file.body.toString().matchAll(/^(?:import|export)\b[^'"(]*['"](\.[^'"]+)['"]/gm)) {
        assert.ok(listed.includes(new URL(path, 'http://x' + address).pathname), `${path} from ${address}`);
      }
    }
    assert.equal(new Set(listed).size, listed.length, 'nothing is listed twice');
    assert.equal((await get(path, { 'if-none-match': page.headers.etag })).status, 304);
  }
});

test('a push gives players the new code, and never keeps it under an old address', async (t) => {
  const { dir, get, start } = await open(t);
  const before = addresses(await get('/')).find((address) => address.endsWith('/js/main.js'));
  await writeFile(join(dir, 'js', 'main.js'), 'export const pushed = true;\n');
  const early = await get(before);
  assert.equal(early.headers['cache-control'], 'no-cache', 'edited since the page was served');
  for (const ask of [get, await start()]) {
    const after = addresses(await ask('/')).find((address) => address.endsWith('/js/main.js'));
    assert.notEqual(after, before);
    const fresh = await ask(after);
    assert.match(fresh.body.toString(), /pushed/);
    assert.equal(fresh.headers['cache-control'], FOR_GOOD);
    const old = await ask(before);
    assert.match(old.body.toString(), /pushed/);
    assert.equal(old.headers['cache-control'], 'no-cache');
  }
});

test('a file added later, such as a .wasm, is served with its type and kept', async (t) => {
  const { dir, get } = await open(t);
  const before = addresses(await get('/'))[0].split('/')[2];
  await writeFile(join(dir, 'js', 'train', 'extra.wasm'), Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
  const version = addresses(await get('/'))[0].split('/')[2];
  assert.notEqual(version, before);
  const file = await get(`/v/${version}/js/train/extra.wasm`);
  assert.equal(file.headers['content-type'], 'application/wasm');
  assert.equal(file.headers['cache-control'], FOR_GOOD);
});

test('files are compressed for browsers that allow it, and stay inside public', async (t) => {
  const { get } = await open(t);
  const plain = await get('/js/sim/sim.js');
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(plain.headers['cache-control'], 'no-cache');
  const br = await get('/js/sim/sim.js', { 'accept-encoding': 'gzip, deflate, br' });
  assert.equal(br.headers['content-encoding'], 'br');
  assert.deepEqual(brotliDecompressSync(br.body), plain.body);
  const gz = await get('/js/sim/sim.js', { 'accept-encoding': 'gzip, br;q=0' });
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.deepEqual(gunzipSync(gz.body), plain.body);
  assert.equal((await get('/js/sim/sim.js', { 'if-none-match': plain.headers.etag })).status, 304);
  for (const path of ['/v/x/..%2f..%2fserver/server.js', '/..%2fserver/server.js']) assert.equal((await get(path)).status, 403);
  for (const path of ['/nope.js', '/js', '/js/%00']) assert.equal((await get(path)).status, 404);
  assert.equal((await get('/%zz')).status, 400);
});
