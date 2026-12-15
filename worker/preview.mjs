import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {extname, resolve, sep} from 'node:path';
import {Readable} from 'node:stream';
import {resolveMbc} from './mbc.mjs';

const root = resolve(import.meta.dirname, '../dist');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webmanifest': 'application/manifest+json',
};

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const channel = /^\/api\/mbc\/(sfm|mfm|chm)$/.exec(url.pathname);
  if (channel && request.method === 'GET') {
    const result = await resolveMbc(channel[1]);
    response.writeHead(result.status, Object.fromEntries(result.headers));
    Readable.fromWeb(result.body).pipe(response);
    return;
  }

  const filename = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  try {
    if (!filename.startsWith(root + sep)) throw new Error('Invalid path');
    if (!(await stat(filename)).isFile()) throw new Error('Invalid file');
    response.writeHead(200, {'Content-Type': mime[extname(filename)] || 'application/octet-stream'});
    createReadStream(filename).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
}).listen(4174, '127.0.0.1');
