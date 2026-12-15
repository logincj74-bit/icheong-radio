const builtInTitles = {
  opening:'청라 RADIO 오프닝', 'first-note':'하루를 다시 시작하는 법', studio:'청라 RADIO를 엽니다',
  'library-note':'다시 펼치고 싶은 한 문장', 'cheongla-info':'청라 안내',
};
const postId = /^(?:[0-9a-f-]{36}|opening|first-note|studio|library-note|cheongla-info)$/;
const objectId = /^[0-9a-f-]{36}$/;
const postTypes = ['글', '사진', '영상', '오디오'];
const onCornerIds = new Set(['opening', 'first-note', 'studio']);

function postCorner({id, type, series, cornerId}) {
  if (Object.hasOwn(builtInTitles,id)) return null;
  if (type === '오디오') return 'opening';
  if (type === '영상') return 'studio';
  if (onCornerIds.has(cornerId)) return cornerId;
  if (series === '이청 Radio' || series === '청라 RADIO') return 'opening';
  if (series === '오늘의 이청' || series === '오늘의 청라') return 'studio';
  return 'first-note';
}
const photoTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const mediaTypes = {
  영상: ['video/mp4', 'video/quicktime', 'video/webm'],
  오디오: ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm', 'audio/x-m4a'],
};
const MB = 1024 * 1024;

function postJson(data, status = 200) {
  return Response.json(data, {status, headers: {'Cache-Control': 'private, no-store'}});
}

// Older records stored only their last edit time. Restore episode 2 between episodes 3 and 1.
const legacyPublicationOrder = {
  '326c4d37-bcce-4aa0-834b-d28021ac2d38': 1795074781349,
};

function postPublicationTime(post) {
  if (Object.hasOwn(builtInTitles, post.id)) return 0;
  return post.publishedAt ?? legacyPublicationOrder[post.id] ?? post.updated ?? 0;
}

async function listPosts(bucket, prefix) {
  const items = [];
  let cursor;
  do {
    const page = await bucket.list({prefix: prefix + 'posts/', cursor, limit: 50});
    const posts = await Promise.all(page.objects.map(async ({key}) => {
      const object = await bucket.get(key);
      return object?.json();
    }));
    items.push(...posts.filter(Boolean));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return items;
}

function readUpload(form, key, types, limit) {
  const file = form.get(key);
  if (!file || typeof file === 'string' || !file.size) return null;
  if (!types.includes(file.type)) throw new Error('지원하는 파일 형식을 선택해 주세요.');
  if (file.size > limit * MB) throw new Error('파일 크기는 ' + limit + 'MB 이하여야 합니다.');
  return file;
}

async function saveOnPost(request, bucket, prefix, id, creating) {
  const length = Number(request.headers.get('content-length'));
  if (length > 39 * MB) return postJson({error:'첨부 파일 용량이 너무 큽니다.'}, 413);
  let form, photo, media;
  try {
    form = await request.formData();
    photo = readUpload(form, 'photo', photoTypes, 8);
    media = readUpload(form, 'media', [...mediaTypes.영상, ...mediaTypes.오디오], 30);
  } catch (error) {
    return postJson({error: error instanceof TypeError ? '첨부 파일을 읽지 못했습니다.' : error.message}, 400);
  }
  const field = key => String(form.get(key) ?? '').trim();
  const type = field('type');
  const title = field('title');
  const series = field('series') || '오늘의 이청';
  const description = field('description');
  const body = field('body');
  const requestedCorner = field('cornerId');
  if (!postTypes.includes(type) || !title || title.length > 100 || series.length > 40 || description.length > 160 || body.length > 20000 ||
      (requestedCorner && !onCornerIds.has(requestedCorner))) {
    return postJson({error:'제목과 분류를 확인해 주세요.'}, 400);
  }

  const postKey = prefix + 'posts/' + id;
  const previous = await bucket.get(postKey);
  const old = previous ? await previous.json() : null;
  if (old?.trashedAt || old?.purged || (!old && !Object.hasOwn(builtInTitles,id) && !creating) || field('revision') !== (old?.type ? old.revision : '')) {
    return postJson({error:'다른 화면에서 수정되었어요. 글을 다시 열어 주세요.'}, 409);
  }
  const cornerId = postCorner({id, type, series, cornerId: creating ? requestedCorner : old && postCorner(old)});
  const keepPhoto = old?.photo;
  const keepMedia = old?.type === type ? old.media : null;
  const builtIn = ((id === 'studio' && type === '영상') || (id === 'opening' && type === '오디오'));
  if ((type === '사진' && !photo && !keepPhoto) ||
      (mediaTypes[type] && ((!media && !keepMedia && !builtIn) || (media && !mediaTypes[type].includes(media.type))))) {
    return postJson({error:'분류에 맞는 파일을 첨부해 주세요.'}, 400);
  }
  if (type === '글' && !body) return postJson({error:'본문을 입력해 주세요.'}, 400);

  const firstLink = postLinks(body)[0]?.url;
  const linkPreviewHidden = firstLink?.href === field('hideLinkPreview') ? firstLink.href : undefined;
  const linkPreview = firstLink && !linkPreviewHidden && (old?.linkPreview?.url === firstLink.href && old.linkPreview.image
    ? old.linkPreview : await loadPostLinkPreview(firstLink));

  const added = [];
  async function upload(file) {
    const key = crypto.randomUUID();
    added.push(prefix + 'files/' + key);
    await bucket.put(added.at(-1), file, {httpMetadata:{contentType:file.type}});
    return key;
  }
  try {
    const now = Date.now();
    const item = {
      id, type, title, series, cornerId, description, body, linkPreview, linkPreviewHidden,
      publishedAt: creating ? now : postPublicationTime(old ?? {id}),
      updated: now, revision: crypto.randomUUID(),
      photo: photo ? await upload(photo) : keepPhoto || null,
      media: mediaTypes[type] ? (media ? await upload(media) : keepMedia || null) : null,
    };
    const onlyIf = previous ? {etagMatches:previous.etag} : accountCreateOnly();
    if (!await bucket.put(postKey, JSON.stringify(item), {onlyIf})) {
      await Promise.allSettled(added.map(key => bucket.delete(key)));
      return postJson({error:'다른 화면에서 수정되었어요. 글을 다시 열어 주세요.'}, 409);
    }
    const replaced = [old?.photo, old?.media].filter(key => key && key !== item.photo && key !== item.media);
    await Promise.allSettled(replaced.map(key => bucket.delete(prefix + 'files/' + key)));
    return postJson(item);
  } catch (error) {
    await Promise.allSettled(added.map(key => bucket.delete(key)));
    throw error;
  }
}

async function changePostStatus(request,bucket,prefix,id) {
  const form = await request.formData();
  const action = form.get('action');
  if (!['trash','restore','purge'].includes(action)) return postJson({error:'요청한 작업이 없습니다.'},400);
  const key = prefix + 'posts/' + id;
  const previous = await bucket.get(key);
  const old = previous ? await previous.json() : null;
  const builtIn = Object.hasOwn(builtInTitles,id);
  if (!old && !builtIn) return postJson({error:'글을 찾을 수 없습니다.'},404);
  if ((action==='trash' && (old?.trashedAt || old?.purged)) ||
      (action==='restore' && (!old?.trashedAt || old.purged)) ||
      (action==='purge' && !old?.trashedAt && !old?.purged)) {
    return postJson({error:'글 상태가 바뀌었습니다. 목록을 다시 열어 주세요.'},409);
  }
  const now = Date.now();
  let next;
  if (action==='purge') {
    next = {id,purged:true,updated:now,pendingFiles:old.pendingFiles || [old.photo,old.media].filter(Boolean)};
  } else if (action==='trash') {
    next = {...old,id,title:old?.title || builtInTitles[id],publishedAt:postPublicationTime(old ?? {id}),trashedAt:now,updated:now,revision:crypto.randomUUID()};
  } else {
    next = {...old,publishedAt:postPublicationTime(old),trashedAt:null,updated:now,revision:crypto.randomUUID()};
  }
  const onlyIf = previous ? {etagMatches:previous.etag} : accountCreateOnly();
  const saved = await bucket.put(key,JSON.stringify(next),{onlyIf});
  if (!saved) return postJson({error:'다른 화면에서 수정되었어요. 목록을 다시 열어 주세요.'},409);
  if (action==='purge' && next.pendingFiles.length) {
    await bucket.delete(next.pendingFiles.map(file => prefix + 'files/' + file));
    await bucket.put(key,JSON.stringify({id,purged:true,updated:now}),{onlyIf:{etagMatches:saved.etag}});
  }
  return postJson({id});
}

async function readOnMedia(request, bucket, key) {
  const info = await bucket.head(key);
  if (!info) return new Response(null, {status:404});
  const headers = new Headers({
    'Content-Type':info.httpMetadata.contentType, 'X-Content-Type-Options':'nosniff',
    'Cache-Control':'private, no-store', 'Accept-Ranges':'bytes', 'Content-Length':String(info.size),
  });
  if (request.method === 'HEAD') return new Response(null, {headers});
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range || (!range[1] && !range[2])) {
    const object = await bucket.get(key);
    return object ? new Response(object.body, {headers}) : new Response(null, {status:404});
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(info.size - 1, Number(range[2])) : info.size - 1;
  if (start > end || start >= info.size) return new Response(null, {status:416, headers:{'Content-Range':'bytes */' + info.size}});
  const length = end - start + 1;
  const object = await bucket.get(key, {range:{offset:start,length}});
  if (!object) return new Response(null, {status:404});
  headers.set('Content-Range', `bytes ${start}-${end}/${info.size}`);
  headers.set('Content-Length', String(length));
  return new Response(object.body, {status:206,headers});
}

const ownerEmailDigest = 'a595f1416b1c3d53584e52c738b9b734ac58871c39d991dd99a39b4f620b3afa';
const ownerPrefixKey = 'on/published-owner';

async function canManageOn(request, user) {
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  if (!user || !email) return false;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
  const digest = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
  return digest === ownerEmailDigest;
}

async function onApi(request, env) {
  const url = new URL(request.url);
  const bucket = env?.BUCKET;
  if (!bucket) return postJson({error:'글 저장소에 연결하지 못했습니다.'},503);
  const [, , , route, id, tail] = url.pathname.split('/');
  try {
    const wantOwner = request.method === 'POST' || url.searchParams.get('mode') === 'owner';
    const session = wantOwner ? await getRadioSession(request,bucket,'owner') : null;
    const ownerPrefix = session?.ownerId ? 'on/' + encodeURIComponent(session.ownerId) + '/' : null;
    if (route === 'link-preview' && !id && request.method === 'POST') {
      if (!ownerPrefix || request.headers.get('origin') !== url.origin) return postJson({error:'미리보기를 열 수 없습니다.'},403);
      const {link} = await request.json();
      const parsed = typeof link === 'string' && link.length <= 2048 && webPostUrl(link);
      if (!parsed) return postJson({error:'웹 주소를 확인해 주세요.'},400);
      return postJson(await loadPostLinkPreview(parsed));
    }
    let registered = await bucket.get(ownerPrefixKey);
    if (ownerPrefix && !registered) {
      await bucket.put(ownerPrefixKey,ownerPrefix,{onlyIf:accountCreateOnly()});
      registered = await bucket.get(ownerPrefixKey);
    }
    const publishedPrefix = registered ? await registered.text() : null;
    const prefix = ownerPrefix || publishedPrefix;
    const canEdit = Boolean(ownerPrefix);
    if (route === 'posts' && request.method === 'GET' && !id) {
      const all = prefix ? await listPosts(bucket,prefix) : [];
      const hidden = all.filter(item=>item.trashedAt || item.purged);
      return postJson({items:all.filter(item=>item.type && !item.trashedAt && !item.purged)
        .map(item=>({...item,cornerId:postCorner(item),publishedAt:postPublicationTime(item)}))
        .sort((a,b)=>b.publishedAt-a.publishedAt || a.id.localeCompare(b.id)),
        hiddenIds:hidden.map(item=>item.id), trash:canEdit ? hidden.filter(item=>item.trashedAt || item.pendingFiles?.length)
          .sort((a,b)=>(b.trashedAt ?? b.updated)-(a.trashedAt ?? a.updated))
          .map(({id,title,trashedAt,purged})=>({id,title,trashedAt,purged})) : [], canEdit});
    }
    if (route === 'posts' && request.method === 'POST' && (!id || postId.test(id))) {
      if (!canEdit) return postJson({error:'원장 계정으로 로그인해야 수정할 수 있습니다.'},403);
      if (request.headers.get('origin') !== url.origin) return postJson({error:'앱 안에서 다시 시도해 주세요.'},403);
      if (tail === 'status' && id) return await changePostStatus(request,bucket,prefix,id);
      if (!tail) return await saveOnPost(request,bucket,prefix,id || crypto.randomUUID(),!id);
    }
    if (prefix && route === 'media' && ['GET','HEAD'].includes(request.method) && postId.test(id || '') && objectId.test(tail || '')) {
      const object = await bucket.get(prefix + 'posts/' + id);
      const item = object ? await object.json() : null;
      if (item && !item.trashedAt && !item.purged && [item.photo,item.media].includes(tail)) {
        return await readOnMedia(request,bucket,prefix + 'files/' + tail);
      }
    }
    return postJson({error:'요청한 항목이 없습니다.'},404);
  } catch (error) {
    console.warn('ON storage error', route, error.name, error.message);
    return postJson({error:'글을 저장하거나 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'},503);
  }
}
