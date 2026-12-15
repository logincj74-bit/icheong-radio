export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    const weather = /^\/api\/weather\/([a-z]+)$/.exec(pathname);
    if (weather && request.method === 'GET') return cityWeather(weather[1]);
    if (pathname.startsWith('/api/account/')) return radioAccountApi(request,env);
    if (pathname.startsWith('/api/on/')) return onApi(request, env);
    if (pathname.startsWith('/api/shelf/')) return shelfApi(request, env);
    const radio = /^\/api\/radio-media\/([a-z0-9-]+)$/.exec(pathname);
    if (radio && request.method === 'GET') return relayRadioMedia(request,radio[1]);
    const radioHls = /^\/api\/radio-hls\/([a-z0-9-]+)$/.exec(pathname);
    if (radioHls && request.method === 'GET') return relayRadioHls(request,radioHls[1]);
    const channel = /^\/api\/mbc\/(sfm|mfm|chm)$/.exec(pathname);
    if (channel && request.method === 'GET') return resolveMbc(channel[1]);
    const hls = /^\/api\/(tbn\/jeonbuk|jtv\/magicfm)\/([^/]+)$/.exec(pathname);
    if (hls && request.method === 'GET') return relayHls(hls[1], hls[2]);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, {status: 405});
    }
    const asset = pathname === '/' || pathname === '/admin' ? '/index.html' : pathname;
    if (!Object.hasOwn(assets, asset)) return new Response(null, {status: 404});
    const [type, encoded] = assets[asset];
    const bytes = Uint8Array.from(atob(encoded), value => value.charCodeAt(0));
    const headers = new Headers({
      'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache',
    });
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(bytes.length - 1, Number(range[2])) : bytes.length - 1;
      if (start > end || start >= bytes.length) {
        headers.set('Content-Range', 'bytes */' + bytes.length);
        return new Response(null, {status: 416, headers});
      }
      headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes.length);
      headers.set('Content-Length', String(end - start + 1));
      return new Response(request.method === 'HEAD' ? null : bytes.subarray(start, end + 1), {status: 206, headers});
    }
    headers.set('Content-Length', String(bytes.length));
    return new Response(request.method === 'HEAD' ? null : bytes, {headers});
  },
};
