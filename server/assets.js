// Serves everything in public/ so that a browser downloads each file once.
//
// Pages point at their code through /v/<version>/, where the version is a hash
// of every public file. Code under the current version never changes, so
// browsers keep it for good. A push changes the version, and with it every
// address on the page, so players get the new code on their next visit.
// Everything else is checked by ETag and only sent again if it changed.

import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const SQUEEZED = new Set(['.png', '.woff2']); // already compressed

const hash = (body) => createHash('sha256').update(body).digest('base64url').slice(0, 16);
const brotli = promisify(brotliCompress);
const ENCODERS = {
  // Quality 5 is close to the smallest size and quick enough for a small server.
  br: (body) => brotli(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5, [constants.BROTLI_PARAM_SIZE_HINT]: body.length } }),
  gzip: promisify(gzip),
};

function encodingFor(req) {
  const accepted = String(req.headers['accept-encoding'] ?? '').split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => !/;\s*q=0(\.0*)?$/.test(part))
    .map((part) => part.split(';')[0].trim());
  return ['br', 'gzip'].find((encoding) => accepted.includes(encoding));
}

export function createAssets(publicDir) {
  const root = resolve(publicDir);
  const files = new Map(); // path -> { stamp, body, hash, encoded }
  const pages = new Map(); // path -> the page as sent, for one version
  let release = null; // the version in use, and the hash of every file in it

  // Files are kept in memory, and read again if they change on disk.
  async function load(file) {
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return null;
    const stamp = `${info.mtimeMs}-${info.size}`;
    const known = files.get(file);
    if (known?.stamp === stamp) return known;
    const body = await readFile(file);
    const asset = { stamp, body, hash: hash(body), encoded: {} };
    files.set(file, asset);
    return asset;
  }

  async function scan() {
    const entries = await readdir(root, { recursive: true, withFileTypes: true });
    const paths = entries.filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => join(e.parentPath, e.name)).sort();
    const hashes = new Map(await Promise.all(paths.map(async (path) => [path, (await load(path))?.hash])));
    const version = hash(paths.map((path) => `${relative(root, path)} ${hashes.get(path)}`).join('\n'));
    release = { version, hashes };
    return release;
  }

  // Every module that the given ones import, nearest first, without `import()`.
  async function importsOf(entries) {
    const found = new Set(entries);
    for (const file of found) {
      const source = (await load(file))?.body.toString('utf8') ?? '';
      for (const [, path] of source.matchAll(/^\s*(?:import(?!\s*\()|export)[^'"]*?['"](\.{1,2}\/[^'"]+)['"]/gm)) {
        const module = resolve(dirname(file), path);
        if (await load(module)) found.add(module);
      }
    }
    return [...found];
  }

  // Points a page at the current version, and lists all of its modules up front
  // so they download together instead of one layer of imports at a time.
  async function buildPage(file, page, version) {
    const base = `/v/${version}/`;
    const address = (path) => base + relative(root, path).split(sep).join('/');
    const local = (path) => resolve(dirname(file), path);
    const entries = [];
    let html = page.body.toString('utf8').replace(/<(?:script|link)\b[^>]*>/g, (tag) =>
      tag.replace(/\b(src|href)="(?![a-z]+:|\/|#)([^"]+)"/i, (whole, name, path) => {
        if (/type="module"|rel="modulepreload"/.test(tag)) entries.push(local(path));
        return `${name}="${address(local(path))}"`;
      }));
    // The page's own script runs first, so what it needs comes first.
    const scripts = entries.reverse();
    const modules = await importsOf(scripts);
    const links = modules.filter((path) => !scripts.includes(path))
      .map((path) => `  <link rel="modulepreload" href="${address(path)}">\n`).join('');
    html = html.replace('</head>', () => links + '</head>');
    const body = Buffer.from(html);
    return { version, body, hash: hash(body), encoded: {} };
  }

  async function loadPage(file) {
    const page = await load(file);
    if (!page) return null;
    const { version } = await scan();
    if (pages.get(file)?.version !== version) pages.set(file, await buildPage(file, page, version));
    return pages.get(file);
  }

  return async function serve(req, res, pathname) {
    let path;
    try { path = decodeURIComponent(pathname); } catch { return res.writeHead(400).end('Bad request'); }
    const versioned = path.match(/^\/v\/([\w-]+)(\/.*)$/);
    if (versioned) path = versioned[2];
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep)) return res.writeHead(403).end('Forbidden');
    const isPage = extname(file) === '.html';
    const asset = path.includes('\0') ? null : await (isPage ? loadPage(file) : load(file));
    if (!asset) return res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');

    // A page left open across a push still asks for its old version. It gets
    // the current file, which must not be kept under the old address.
    const { version, hashes } = release ?? await scan();
    const forGood = versioned && !isPage && versioned[1] === version && hashes.get(file) === asset.hash;
    const etag = `W/"${asset.hash}"`;
    const headers = {
      'cache-control': forGood ? 'public, max-age=31536000, immutable' : 'no-cache',
      etag,
      vary: 'accept-encoding',
    };
    const known = String(req.headers['if-none-match'] ?? '').split(',').map((tag) => tag.trim());
    if (known.includes(etag)) return res.writeHead(304, headers).end();

    const encoding = SQUEEZED.has(extname(file)) ? undefined : encodingFor(req);
    const body = encoding ? await (asset.encoded[encoding] ??= ENCODERS[encoding](asset.body)) : asset.body;
    if (encoding) headers['content-encoding'] = encoding;
    headers['content-type'] = MIME[extname(file)] || 'application/octet-stream';
    headers['content-length'] = body.length;
    res.writeHead(200, headers).end(body);
  };
}
