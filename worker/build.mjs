import {readFile, readdir, mkdir, writeFile} from 'node:fs/promises';

const base = new URL('../dist/', import.meta.url);
const types = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', webmanifest: 'application/manifest+json',
  png: 'image/png', webp: 'image/webp', mp3: 'audio/mpeg', mp4: 'video/mp4',
};
const assets = {};
for (const file of (await readdir(base, {recursive: true})).sort()) {
  const type = types[file.split('.').at(-1)];
  if (!type || file.startsWith('server/') || file.startsWith('.openai/')) continue;
  assets['/' + file] = [type, (await readFile(new URL(file, base))).toString('base64')];
}
const {stations} = await import('../dist/catalog.js');
const radioRelayStations = Object.fromEntries(stations
  .filter(station => station.stream?.startsWith('https://'))
  .map(({id,stream,hls}) => [id,{stream,hls}]));
const radioRelay = await readFile(new URL('radio-relay.mjs', import.meta.url), 'utf8');
const weather = await readFile(new URL('seoul-weather.mjs', import.meta.url), 'utf8');
const resolver = await readFile(new URL('mbc.mjs', import.meta.url), 'utf8');
const hlsRelay = await readFile(new URL('hls-relay.mjs', import.meta.url), 'utf8');
const postLinkHelpers = (await readFile(new URL('../dist/post-links.js', import.meta.url), 'utf8')).replace(/^export /gm, '');
const postLinkPreview = await readFile(new URL('post-link-preview.mjs', import.meta.url), 'utf8');
const posts = await readFile(new URL('posts.mjs', import.meta.url), 'utf8');
const accounts = await readFile(new URL('accounts.mjs', import.meta.url),'utf8');
const shelf = await readFile(new URL('shelf.mjs', import.meta.url),'utf8');
const server = await readFile(new URL('site.mjs', import.meta.url), 'utf8');
await mkdir(new URL('server/', base), {recursive: true});
await writeFile(new URL('server/index.js', base), 'const assets = ' + JSON.stringify(assets) + ';\n' + 'const radioRelayStations = ' + JSON.stringify(radioRelayStations) + ';\n' + radioRelay + '\n' + weather + '\n' + resolver + '\n' + hlsRelay + '\n' + postLinkHelpers + '\n' + postLinkPreview + '\n' + posts + '\n' + accounts + '\n' + shelf + '\n' + server);
