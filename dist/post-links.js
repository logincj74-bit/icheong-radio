export function webPostUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url;
  } catch { /* Invalid URL. */ }
  return null;
}

export function postLinks(body) {
  const links = [];
  for (const match of body.matchAll(/https?:\/\/[^\s<>"'“”‘’]+/giu)) {
    let text = match[0].replace(/[.,!?;:…。，、！？]+$/u, '');
    while (text.endsWith(')') && text.split(')').length > text.split('(').length) text = text.slice(0, -1);
    const url = text.length <= 2048 && webPostUrl(text);
    if (url) links.push({text, url, index:match.index});
  }
  return links;
}

export function youtubePostThumbnail(url) {
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/');
  const id = host === 'youtu.be' ? parts[1] :
    ['youtube.com','www.youtube.com','m.youtube.com'].includes(host)
      ? (url.pathname === '/watch' ? url.searchParams.get('v') : ['shorts','live'].includes(parts[1]) ? parts[2] : null)
      : null;
  return /^[a-z0-9_-]{11}$/i.test(id || '') ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : '';
}
