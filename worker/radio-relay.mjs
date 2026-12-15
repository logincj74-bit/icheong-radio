function radioMediaResponse(response) {
  const headers = new Headers({'Cache-Control':'no-store'});
  for (const name of ['content-type','content-length','content-range','accept-ranges']) {
    const value = response.headers.get(name);
    if (value) headers.set(name,value);
  }
  return new Response(response.body,{status:response.status,headers});
}

export async function relayRadioMedia(request, stationId, upstream = globalThis.fetch) {
  const preset = radioRelayStations[stationId];
  if (!Object.hasOwn(radioRelayStations,stationId) || !preset?.stream || preset.hls) {
    return new Response(null,{status:404});
  }
  // The caller selects a catalog station, never a destination or request headers.
  const headers = new Headers({'Accept':'audio/*, application/octet-stream'});
  const range = request.headers.get('range');
  if (range && /^bytes=\d+-\d*$/.test(range)) headers.set('Range',range);
  const controller = new AbortController();
  const deadline = setTimeout(()=>controller.abort(),10000);
  try {
    let url = new URL(preset.stream);
    const stationOrigin = url.origin;
    for (let hop = 0; hop <= 4; hop++) {
      if (url.protocol !== 'https:' || (url.port && url.origin !== stationOrigin) || url.username || url.password ||
          !radioRelayHosts.has(url.hostname) && !url.hostname.endsWith('.streamtheworld.com')) break;
      const response = await upstream(url,{headers,redirect:'manual',signal:controller.signal});
      if (response.ok && response.body && /^(?:audio\/|application\/(?:octet-stream|ogg))/i.test(response.headers.get('content-type') || '')) {
        // Keep the timeout off the stream body so continuous broadcasts stay connected.
        return radioMediaResponse(response);
      }
      const destination = response.headers.get('location');
      if (response.body) await response.body.cancel();
      if (!destination || response.status < 300 || response.status >= 400) break;
      url = new URL(destination,url);
    }
  } catch { /* The player can retry the broadcaster's direct stream. */ }
  finally { clearTimeout(deadline); }
  return new Response('Broadcast unavailable',{status:502,headers:{'Cache-Control':'no-store'}});
}

const radioRelayHosts = new Set([
  ...Object.values(radioRelayStations).filter(station=>station.stream && !station.hls).map(station=>new URL(station.stream).hostname),
  // Redirect destinations used by the catalog's official broadcasters.
  'wqxr-ice.streamguys1.com', 'kcrw.streamguys1.com', 'kcrw.streamguys.com',
]);

const mbcRadioIds = {'mbc-standard':'sfm',mbc:'mfm','mbc-allthat':'chm'};
const radioHlsResource = /\.(?:m3u8|aac|mp3|adts|m4a|m4s|mp4|ts|cmfa|cmfv)(?:\/)?$/i;

export async function relayRadioHls(request, stationId, upstream = globalThis.fetch) {
  if (!Object.hasOwn(radioRelayStations,stationId) && !Object.hasOwn(mbcRadioIds,stationId)) return new Response(null,{status:404});
  const known = radioRelayStations[stationId];
  if (known && !known.hls) return new Response(null,{status:404});
  const mbc = Object.hasOwn(mbcRadioIds,stationId) ? mbcRadioIds[stationId] : undefined;
  const part = new URL(request.url).searchParams.get('part');
  const route = '/api/radio-hls/' + stationId;
  try {
    let base = known?.stream ? new URL(known.stream) : new URL('https://' + channels[mbc] + '/');
    const pathRoot = base.pathname.slice(0,base.pathname.lastIndexOf('/') + 1);
    if (!part && mbc) {
      const result = await resolveMbc(mbc,upstream);
      if (!result.ok) return result;
      base = new URL((await result.text()).trim());
    }
    const allowed = url => url.origin === base.origin && !url.username && !url.password &&
      url.pathname.startsWith(pathRoot) && radioHlsResource.test(url.pathname) && url.href.length <= 4096;
    const source = part ? new URL(part) : base;
    if (!allowed(source)) return new Response(null,{status:400});
    const headers = new Headers();
    const range = request.headers.get('range');
    if (range && /^bytes=\d+-\d+$/.test(range)) headers.set('Range',range);
    const signal = AbortSignal.timeout(9500);
    let url = source;
    for (let hop = 0; hop <= 3; hop++) {
      const response = await upstream(url,{headers,signal,redirect:'manual'});
      if (response.ok && response.body) {
        if (!url.pathname.endsWith('.m3u8')) {
          if (!/^(?:audio\/|video\/(?:mp2t|mp4)|application\/(?:octet-stream|mp4))/i.test(response.headers.get('content-type') || '')) {
            await response.body.cancel();
            break;
          }
          return radioMediaResponse(response);
        }
        const manifest = await response.text();
        if (!manifest.startsWith('#EXTM3U')) break;
        const reference = uri => {
          const target = new URL(uri,url);
          return allowed(target) ? route + '?part=' + encodeURIComponent(target.href) : target.href;
        };
        const output = manifest.split(/\r?\n/).map(line=>line.startsWith('#')
          ? line.replace(/URI="([^"]+)"/g,(_,uri)=>'URI="' + reference(uri) + '"')
          : line.trim() ? reference(line.trim()) : line).join('\n');
        return new Response(output,{headers:{'Content-Type':'application/vnd.apple.mpegurl','Cache-Control':'no-store'}});
      }
      const destination = response.headers.get('location');
      if (response.body) await response.body.cancel();
      if (!destination || response.status < 300 || response.status >= 400) break;
      url = new URL(destination,url);
      if (!allowed(url)) break;
    }
  } catch { /* A failed relay must not interrupt native streaming. */ }
  return new Response('Broadcast unavailable',{status:502,headers:{'Cache-Control':'no-store'}});
}
