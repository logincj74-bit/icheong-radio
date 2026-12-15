const channels = {
  sfm: 'minisw.imbc.com',
  mfm: 'minimw.imbc.com',
  chm: 'minicw.imbc.com',
};

export async function resolveMbc(channel, upstream = (url, options) => globalThis.fetch(url, options)) {
  if (!Object.hasOwn(channels, channel)) {
    return new Response('Unknown channel', {status: 404});
  }

  try {
    const endpoint = new URL('https://sminiplay.imbc.com/aacplay.ashx');
    endpoint.search = new URLSearchParams({agent: 'webapp', channel});
    const response = await upstream(endpoint, {
      redirect: 'manual',
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) {
      console.warn('MBC upstream HTTP failure', channel, response.status);
      throw new Error('MBC on-air response unavailable');
    }
    const source = new URL((await response.text()).trim());
    if (source.origin !== 'https://' + channels[channel] ||
        source.username || source.password ||
        !source.pathname.endsWith('/playlist.m3u8') ||
        !source.searchParams.has('_lsu_sa_')) {
      throw new Error('Invalid MBC playlist');
    }
    return new Response(source.href, {
      headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'},
    });
  } catch (error) {
    console.warn('MBC resolver failed', channel, error.name, error instanceof TypeError ? error.message.replace(/https?:\/\/\S+/g, '[url]') : '');
    return new Response('MBC on-air unavailable', {
      status: 502,
      headers: {'Cache-Control': 'no-store'},
    });
  }
}
