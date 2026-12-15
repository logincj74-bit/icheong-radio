// Native HLS does not expose PCM through Safari's media-element audio graph.
export function sampleNativeHls(source, audio, relay) {
  const controller = new AbortController();
  const decoded = new Map();
  const read = (url, range) => fetch(url,{
    signal:controller.signal, cache:'no-store', headers:range ? {Range:range} : undefined
  }).then(response=>{
    if (!response.ok || (range && response.status !== 206)) throw new Error('Audio segment unavailable');
    return response;
  });
  let playlist = source;
  let segments = [];
  let clockOffset;
  let timer;
  let initialization;
  let stopped = false;
  let unavailable = false;
  let retries = 0;
  let offline;

  async function loadSegment(segment) {
    if (decoded.has(segment.key)) return;
    const bytes = new Uint8Array(await (await read(segment.url,segment.range)).arrayBuffer());
    let media = bytes;
    if (segment.init) {
      if (initialization?.key !== segment.init.key) {
        const data = await (await read(segment.init.url,segment.init.range)).arrayBuffer();
        initialization = {key:segment.init.key,bytes:new Uint8Array(data)};
      }
      media = new Uint8Array(initialization.bytes.length + bytes.length);
      media.set(initialization.bytes);
      media.set(bytes,initialization.bytes.length);
    } else if (bytes[0] === 0x47 && bytes[188] === 0x47) {
      media = extractAac(bytes);
    } else if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      let start = 10 + bytes.subarray(6,10).reduce((total,value)=>(total << 7) | value,0);
      if (bytes[3] === 4 && bytes[5] & 0x10) start += 10;
      media = bytes.slice(start);
    }
    if (!media.length) throw new Error('Audio track unavailable');
    const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    offline ??= new Context(2,1,24000);
    const buffer = await offline.decodeAudioData(media.buffer);
    const width = Math.round(buffer.sampleRate / 20);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(Math.min(1,buffer.numberOfChannels - 1));
    const windows = [];
    // Keep only the broadcast's measured levels, not the decoded audio.
    for (let start = 0; start < left.length; start += width) {
      const end = Math.min(left.length,start + width);
      let sumL = 0;
      let sumR = 0;
      for (let index = start; index < end; index++) {
        sumL += left[index] ** 2;
        sumR += right[index] ** 2;
      }
      windows.push([10 * Math.log10(sumL / (end-start)),10 * Math.log10(sumR / (end-start))]);
    }
    decoded.set(segment.key,windows);
  }

  function position() {
    if (!segments.length) return null;
    const edge = segments.at(-1).start + segments.at(-1).seconds;
    const mediaEdge = audio.seekable.length ? audio.seekable.end(audio.seekable.length - 1) : NaN;
    const exact = edge - (mediaEdge - audio.currentTime);
    let time = exact;
    if (!Number.isFinite(exact) || exact < segments[0].start || exact >= edge) {
      time = audio.currentTime + clockOffset;
      if (!Number.isFinite(time) || time < segments[0].start || time >= edge) {
        const nearby = segments[Math.max(0,segments.length-3)];
        clockOffset = nearby.start - audio.currentTime;
        time = nearby.start;
      }
    }
    const index = segments.findIndex(segment=>time < segment.start + segment.seconds);
    return index < 0 ? null : {index,segment:segments[index],offset:time-segments[index].start};
  }

  function updateSegments(next) {
    const overlap = next.findIndex(segment=>segments.some(previous=>previous.key === segment.key));
    let start = 0;
    if (overlap >= 0) {
      start = segments.find(segment=>segment.key === next[overlap].key).start;
      for (let index = 0; index < overlap; index++) start -= next[index].seconds;
    } else clockOffset = undefined;
    for (const segment of next) {
      segment.start = start;
      start += segment.seconds;
    }
    segments = next;
  }

  async function refresh() {
    if (stopped) return;
    let interval = 2500;
    try {
      let response = await read(playlist);
      let manifest = parseLevelPlaylist(await response.text(),response.url || playlist);
      for (let depth = 0; manifest.variant && depth < 3; depth++) {
        playlist = manifest.variant;
        response = await read(playlist);
        manifest = parseLevelPlaylist(await response.text(),response.url || playlist);
      }
      if (!manifest.segments.length) throw new Error('Empty audio manifest');
      updateSegments(manifest.segments);
      const needed = position()?.index ?? Math.max(0,segments.length - 3);
      for (const segment of segments.slice(needed,needed + 2)) await loadSegment(segment);
      const activeKeys = new Set(segments.map(segment=>segment.key));
      for (const key of decoded.keys()) if (!activeKeys.has(key)) decoded.delete(key);
      retries = 0;
      unavailable = false;
      interval = Math.min(3000, Math.max(700, manifest.target * 500));
    } catch {
      if (relay) {
        playlist = relay;
        relay = undefined;
      }
      unavailable = ++retries >= 2;
      interval = Math.min(15000,retries * 1500);
    }
    if (!stopped) timer = setTimeout(refresh,interval);
  }

  void refresh();
  return {
    read() {
      const current = position();
      const windows = decoded.get(current?.segment.key);
      if (!windows?.length) return null;
      return windows[Math.min(windows.length-1, Math.max(0,Math.floor(current.offset * 20)))];
    },
    get unavailable() { return unavailable; },
    stop() {
      stopped = true;
      controller.abort();
      clearTimeout(timer);
      decoded.clear();
    }
  };
}

export function parseLevelPlaylist(body, base) {
  const segments = [];
  const variants = [];
  let target = 4;
  let seconds, variant, range, init;
  let previousEnd = 0;
  let sequence = 0;
  const resource = (uri, bounds) => {
    const url = new URL(uri,base).href;
    const match = /^(\d+)(?:@(\d+))?$/.exec(bounds || '');
    const start = match?.[2] === undefined ? previousEnd : Number(match[2]);
    const limit = match ? start + Number(match[1]) : 0;
    if (match) previousEnd = limit;
    const bytes = match ? `bytes=${start}-${limit-1}` : undefined;
    return {url,range:bytes,key:`${url}|${bytes || ''}`};
  };
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#EXT-X-MEDIA:') && /(?:[:,])TYPE=AUDIO(?:,|$)/.test(line)) {
      const uri = /(?:[:,])URI="([^"]+)"/.exec(line)?.[1];
      if (uri) variants.push({url:new URL(uri,base).href,priority:/DEFAULT=YES/.test(line) ? -2 : -1});
    } else if (line.startsWith('#EXT-X-STREAM-INF:')) {
      variant = Number(/(?:[:,])BANDWIDTH=(\d+)/.exec(line)?.[1] || 0);
    } else if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      target = Number(line.split(':')[1]) || target;
    } else if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      sequence = Number(line.split(':')[1]) || 0;
    } else if (line.startsWith('#EXTINF:')) {
      seconds = Number(line.slice(8).split(',')[0]);
    } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
      range = line.slice(17);
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const uri = /(?:[:,])URI="([^"]+)"/.exec(line)?.[1];
      if (uri) init = resource(uri,/(?:[:,])BYTERANGE="([^"]+)"/.exec(line)?.[1]);
    } else if (line && !line.startsWith('#')) {
      if (seconds > 0) {
        const segment = resource(line,range);
        segments.push({...segment,key:`${sequence++}|${segment.key}`,seconds,init});
      } else if (variant !== undefined) {
        variants.push({url:new URL(line,base).href,priority:variant});
      }
      seconds = variant = range = undefined;
    }
  }
  variants.sort((left,right)=>left.priority-right.priority);
  return {segments,target,variant:segments.length ? undefined : variants[0]?.url};
}

export function extractAac(ts) {
  const output = new Uint8Array(ts.length);
  let length = 0;
  let audioPid = -1;
  let remaining = 0;
  for (let packet = 0; packet + 188 <= ts.length; packet += 188) {
    if (ts[packet] !== 0x47 || !(ts[packet+3] & 0x10)) continue;
    const pid = ((ts[packet+1] & 31) << 8) | ts[packet+2];
    const end = packet+188;
    let start = packet+4;
    if (ts[packet+3] & 32) start += ts[start]+1;
    if (start >= end) continue;
    const unit = ts[packet+1] & 64;
    if (unit) {
      const pes = start+9 <= end && ts[start] === 0 && ts[start+1] === 0 && ts[start+2] === 1;
      const streamId = ts[start+3];
      if (audioPid < 0 && pes && (streamId & 0xe0) === 0xc0) audioPid = pid;
      if (pid !== audioPid || !pes) continue;
      const header = ts[start+8];
      remaining = ((ts[start+4] << 8) | ts[start+5]) - 3 - header;
      start += 9 + header;
    }
    if (pid !== audioPid || remaining <= 0 || start >= end) continue;
    const count = Math.min(end-start,remaining);
    output.set(ts.subarray(start,start+count),length);
    length += count;
    remaining -= count;
  }
  return output.slice(0,length);
}
