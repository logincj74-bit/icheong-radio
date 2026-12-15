// 이청의 서재: 청라앱 '청재의 서재'에서 옮겨 온 원장 글 (읽기 전용).
// R2: shelf/index.json = {categories, items:[{id,category,title,body,publishedAt,photo}]}, shelf/files/<key> = 사진 원본
const shelfFileKey = /^[0-9a-f-]{36}\.(?:jpe?g|png|webp|gif)$/i;
const shelfJson = (data, status = 200) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});

async function shelfApi(request, env) {
  if (!['GET','HEAD'].includes(request.method)) return shelfJson({error:'지원하지 않는 요청입니다.'}, 405);
  const bucket = env?.BUCKET;
  if (!bucket) return shelfJson({error:'서재 저장소에 연결하지 못했습니다.'}, 503);
  const [, , , route, key] = new URL(request.url).pathname.split('/');
  if (route === 'index' && !key) {
    const object = await bucket.get('shelf/index.json');
    return object ? new Response(object.body, {headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-cache'}}) : shelfJson({categories:[], items:[]});
  }
  if (route === 'file' && shelfFileKey.test(key || '')) {
    const object = await bucket.get('shelf/files/' + key);
    if (!object) return new Response(null, {status:404});
    const headers = new Headers({'Content-Type':object.httpMetadata?.contentType || 'image/jpeg','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff','ETag':object.httpEtag});
    return new Response(request.method === 'HEAD' ? null : object.body, {headers});
  }
  return shelfJson({error:'요청한 항목이 없습니다.'}, 404);
}
