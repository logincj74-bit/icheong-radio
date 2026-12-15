const hlsOrigins = {
  'tbn/jeonbuk': 'http://radio2.tbn.or.kr:1935/jeonbuk/myStream/',
  'jtv/magicfm': 'http://61ff3340258d2.streamlock.net:1935/jtv_radio/myStream/',
};
const hlsFile = /^(?:playlist\.m3u8|chunklist_w-?\d+\.m3u8|media_w-?\d+_\d+\.aac)$/;

export async function relayHls(station, file, upstream = (url, options) => globalThis.fetch(url, options)) {
  if (!Object.hasOwn(hlsOrigins, station) || !hlsFile.test(file)) return new Response(null, {status: 404});
  try {
    const response = await upstream(new URL(file, hlsOrigins[station]), {
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok || !response.body) {
      throw new Error('HLS upstream status ' + response.status);
    }
    // Both broadcasts use relative playlist and segment names.
    return new Response(response.body, {headers: {
      'Content-Type': file.endsWith('.aac') ? 'audio/aac' : 'application/vnd.apple.mpegurl',
      'Cache-Control': 'no-store',
    }});
  } catch (error) {
    console.warn('HLS upstream failed', station, error.name, error.message);
    return new Response('Broadcast unavailable', {status: 502, headers: {'Cache-Control': 'no-store'}});
  }
}
