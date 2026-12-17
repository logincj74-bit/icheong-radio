// 이청의 서재: 원장 글·사진. 읽기는 누구나, 쓰기·수정·삭제는 원장 계정만.
// R2: shelf/index.json = {categories, items:[{id,category,title,body,publishedAt,updatedAt,photo}]}, shelf/files/<key> = 사진 원본
const shelfFileKey = /^[0-9a-f-]{36}\.(?:jpe?g|png|webp|gif)$/i;
const shelfItemId = /^[A-Za-z0-9_-]{1,64}$/;
const shelfCategoryKeys = ['thoughts','photos','objects','column'];
const shelfImageTypes = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
const shelfJson = (data, status = 200) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});

async function shelfReadIndex(bucket) {
  const object = await bucket.get('shelf/index.json');
  if (!object) return {etag:null, data:{categories:[], items:[]}};
  const data = await object.json();
  return {etag:object.etag, data:{...data, items:Array.isArray(data.items) ? data.items : []}};
}
async function shelfWriteIndex(bucket, change) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const {etag, data} = await shelfReadIndex(bucket);
    const result = change(data);
    if (result.error) return result;
    const onlyIf = etag ? {etagMatches:etag} : accountCreateOnly();
    if (await bucket.put('shelf/index.json', JSON.stringify(data), {onlyIf, httpMetadata:{contentType:'application/json; charset=utf-8'}})) return result;
  }
  return {error:'다른 저장과 겹쳤습니다. 다시 시도해 주세요.', status:409};
}

async function shelfApi(request, env) {
  const bucket = env?.BUCKET;
  if (!bucket) return shelfJson({error:'서재 저장소에 연결하지 못했습니다.'}, 503);
  const url = new URL(request.url);
  const [, , , route, key] = url.pathname.split('/');
  if (['GET','HEAD'].includes(request.method)) {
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
    if (route === 'hero-settings' && !key) {
      const object = await bucket.get('site/hero-settings.json');
      return object ? new Response(object.body, {headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-cache'}}) : shelfJson({});
    }
    if (route === 'hero' && !key) {
      const object = await bucket.get('site/hero');
      if (!object) return new Response(null, {status:302, headers:{'Location':'/media/lounge.webp','Cache-Control':'no-cache'}});
      const headers = new Headers({'Content-Type':object.httpMetadata?.contentType || 'image/jpeg','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','ETag':object.httpEtag});
      if (request.headers.get('if-none-match') === object.httpEtag) return new Response(null, {status:304, headers});
      return new Response(request.method === 'HEAD' ? null : object.body, {headers});
    }
    return shelfJson({error:'요청한 항목이 없습니다.'}, 404);
  }
  if (!['POST','DELETE'].includes(request.method)) return shelfJson({error:'지원하지 않는 요청입니다.'}, 405);
  if (request.headers.get('origin') !== url.origin) return shelfJson({error:'앱 안에서 다시 시도해 주세요.'}, 403);
  if (!await getRadioSession(request, bucket, 'owner')) return shelfJson({error:'원장 계정으로 로그인해 주세요.'}, 403);

  if (route === 'photo' && request.method === 'POST' && !key) {
    const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const size = Number(request.headers.get('content-length'));
    if (!shelfImageTypes[type]) return shelfJson({error:'JPG·PNG·WEBP·GIF 사진만 올릴 수 있습니다.'}, 415);
    if (!size || size > 15 * 1024 * 1024) return shelfJson({error:'사진은 15MB 이하로 올려 주세요.'}, 413);
    const name = crypto.randomUUID() + '.' + shelfImageTypes[type];
    const body = await request.arrayBuffer();
    if (!body.byteLength || body.byteLength > 15 * 1024 * 1024) return shelfJson({error:'사진은 15MB 이하로 올려 주세요.'}, 413);
    await bucket.put('shelf/files/' + name, body, {httpMetadata:{contentType:type}});
    return shelfJson({photo:name});
  }

  if (route === 'hero' && !key && request.method === 'DELETE') {
    await bucket.delete(['site/hero','site/hero-settings.json']);
    return shelfJson({ok:true});
  }
  if (route === 'hero-settings' && !key && request.method === 'POST') {
    let input;
    try { input = JSON.parse(await request.text()); } catch { return shelfJson({error:'입력 내용을 확인해 주세요.'}, 400); }
    const num = (value,min,max) => Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : null;
    const settings = {x:num(input?.x,0,100), y:num(input?.y,0,100), zoom:num(input?.zoom,1,3), fit:input?.fit === 'contain' ? 'contain' : 'cover'};
    if ([settings.x,settings.y,settings.zoom].includes(null)) return shelfJson({error:'입력 내용을 확인해 주세요.'}, 400);
    await bucket.put('site/hero-settings.json', JSON.stringify(settings), {httpMetadata:{contentType:'application/json'}});
    return shelfJson(settings);
  }
  if (route === 'hero' && !key && request.method === 'POST') {
    const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!shelfImageTypes[type]) return shelfJson({error:'JPG·PNG·WEBP·GIF 사진만 올릴 수 있습니다.'}, 415);
    const body = await request.arrayBuffer();
    if (!body.byteLength || body.byteLength > 15 * 1024 * 1024) return shelfJson({error:'사진은 15MB 이하로 올려 주세요.'}, 413);
    await bucket.put('site/hero', body, {httpMetadata:{contentType:type}});
    await bucket.delete('site/hero-settings.json');
    return shelfJson({ok:true});
  }

  if (route === 'item' && request.method === 'DELETE' && shelfItemId.test(key || '')) {
    const result = await shelfWriteIndex(bucket, data => {
      const index = data.items.findIndex(item => item.id === key);
      if (index < 0) return {error:'글을 찾지 못했습니다.', status:404};
      data.items.splice(index, 1);
      return {ok:true};
    });
    return result.error ? shelfJson({error:result.error}, result.status) : shelfJson({ok:true});
  }

  if (route === 'item' && request.method === 'POST' && !key) {
    if (!request.headers.get('content-type')?.startsWith('application/json') || Number(request.headers.get('content-length')) > 200000) return shelfJson({error:'입력 내용을 확인해 주세요.'}, 400);
    let input;
    try { input = JSON.parse(await request.text()); } catch { return shelfJson({error:'입력 내용을 확인해 주세요.'}, 400); }
    const title = typeof input?.title === 'string' ? input.title.trim() : '';
    const body = typeof input?.body === 'string' ? input.body.replace(/\r\n/g, '\n').trim() : '';
    const category = shelfCategoryKeys.includes(input?.category) ? input.category : null;
    const photo = input?.photo === null || input?.photo === '' || input?.photo === undefined ? null : (shelfFileKey.test(input.photo) ? input.photo : false);
    if (!category || !title || title.length > 120 || body.length > 50000 || photo === false) return shelfJson({error:'분류, 제목(120자 이내), 본문을 확인해 주세요.'}, 400);
    if (!body && !photo) return shelfJson({error:'본문이나 사진 중 하나는 있어야 합니다.'}, 400);
    const id = input?.id === undefined || input?.id === null ? null : (shelfItemId.test(input.id) ? input.id : false);
    if (id === false) return shelfJson({error:'글을 찾지 못했습니다.'}, 400);
    const now = Date.now();
    const result = await shelfWriteIndex(bucket, data => {
      if (id) {
        const item = data.items.find(entry => entry.id === id);
        if (!item) return {error:'글을 찾지 못했습니다.', status:404};
        Object.assign(item, {category, title, body, photo, updatedAt:now});
        return {item};
      }
      const item = {id:crypto.randomUUID(), category, title, body, photo, publishedAt:now};
      data.items.push(item);
      return {item};
    });
    return result.error ? shelfJson({error:result.error}, result.status) : shelfJson({item:result.item});
  }
  return shelfJson({error:'요청한 항목이 없습니다.'}, 404);
}
