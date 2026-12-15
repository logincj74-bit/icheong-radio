function isPublicPreviewUrl(url) {
  const host = url.hostname.replace(/\.$/, '');
  return url.protocol === 'https:' && !url.port && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) &&
    !/\.(?:localhost|local|internal|intranet|home|corp|lan|onion|test|invalid|example)$/i.test(host);
}

// Fetch page metadata only as part of an authenticated post save.
async function loadPostLinkPreview(link) {
  const preview = {url:link.href, image:youtubePostThumbnail(link) || undefined};
  const signal = AbortSignal.timeout(2500);
  let target = new URL(link);
  try {
    for (let hop = 0; hop < 4; hop++) {
      if (!isPublicPreviewUrl(target)) break;
      const response = await fetch(target, {redirect:'manual',signal,headers:{Accept:'text/html'}});
      if ([301,302,303,307,308].includes(response.status)) {
        const location = response.headers.get('Location');
        response.body?.cancel().catch(()=>{});
        target = location && webPostUrl(location, target);
        if (!target) break;
        continue;
      }
      if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html') || !response.body) {
        response.body?.cancel().catch(()=>{});
        break;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let head = '';
      try {
        while (head.length < 128000 && !/<\/head\s*>/i.test(head)) {
          const {done,value} = await reader.read();
          if (done) break;
          head += decoder.decode(value.subarray(0,128000-head.length),{stream:true});
        }
      } finally {
        reader.cancel().catch(()=>{});
      }

      const tags = {};
      let pageTitle = '';
      const parser = new HTMLRewriter()
        .on('meta', {element(element) {
          const name = (element.getAttribute('property') || element.getAttribute('name') || '').toLowerCase();
          if (['og:title','og:image','og:image:secure_url','twitter:title','twitter:image'].includes(name)) {
            tags[name] ||= element.getAttribute('content');
          }
        }})
        .on('title', {text(chunk) { pageTitle += chunk.text; }});
      await parser.transform(new Response(head)).text();
      const title = (tags['og:title'] || tags['twitter:title'] || pageTitle).replace(/\s+/g,' ').trim().slice(0,180);
      const image = webPostUrl(tags['og:image:secure_url'] || tags['og:image'] || tags['twitter:image'] || '', target);
      if (title) preview.title = title;
      if (image && isPublicPreviewUrl(image) && image.href !== target.href && image.href.length <= 2048) preview.image = image.href;
      break;
    }
  } catch { /* The link still works if its site does not provide a preview. */ }
  return preview;
}
