const accountEncoder = new TextEncoder();
const accountLifetime = 14 * 24 * 60 * 60;
const accountWindow = 10 * 60 * 1000;
const accountCreateOnly = () => new Headers({'If-None-Match':'*'});

function accountHex(bytes) {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function accountDigest(value) {
  return accountHex(await crypto.subtle.digest('SHA-256',accountEncoder.encode(value)));
}

function accountRandom(size) {
  return accountHex(crypto.getRandomValues(new Uint8Array(size)));
}

async function hashAccountPassword(password,salt) {
  // Use six rounds so each Web Crypto call fits the Workers iteration limit.
  let key = accountEncoder.encode(password);
  for (let round=0; round<6; round++) {
    const imported = await crypto.subtle.importKey('raw',key,'PBKDF2',false,['deriveBits']);
    key = await crypto.subtle.deriveBits({
      name:'PBKDF2', hash:'SHA-256', salt:accountEncoder.encode(salt + ':' + round), iterations:100000,
    },imported,256);
  }
  return accountHex(key);
}

function equalAccountHash(a,b) {
  let difference = a.length ^ b.length;
  for (let i=0;i<a.length;i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function accountObject(bucket,key) {
  const value = await bucket.get(key);
  return value ? await value.json() : null;
}

function accountCookie(role,token,maxAge) {
  return '__Host-radio-' + role + '=' + token + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + maxAge;
}

function requestAccountToken(request,role) {
  const prefix = '__Host-radio-' + role + '=';
  const token = request.headers.get('cookie')?.split(';').map(piece=>piece.trim())
    .find(piece=>piece.startsWith(prefix))?.slice(prefix.length);
  return /^[0-9a-f]{64}$/.test(token || '') ? token : null;
}

async function accountSessionKey(role,token) {
  return 'accounts/sessions/' + role + '/' + await accountDigest(token);
}

async function getRadioSession(request,bucket,role) {
  const token = requestAccountToken(request,role);
  if (!token) return null;
  const session = await accountObject(bucket,await accountSessionKey(role,token));
  if (!session || session.expires <= Date.now()) return null;
  if (role === 'owner') return session;
  const key = session.accountKey || await memberAccountKey(session.username);
  const account = await accountObject(bucket,key);
  if (!account || account.withdrawn || account.memberId !== session.memberId) return null;
  return {...session,accountKey:key,username:account.username,name:account.name};
}

async function startRadioSession(request,bucket,role,record) {
  const token = accountRandom(32);
  const old = requestAccountToken(request,role);
  const expires = Date.now()+accountLifetime*1000;
  const session = role === 'member'
    ? {accountKey:await memberAccountKey(record.username),memberId:record.memberId,expires}
    : {username:record.username,name:record.name,ownerId:record.ownerId,expires};
  await bucket.put(await accountSessionKey(role,token),JSON.stringify(session));
  const otherRole = role === 'owner' ? 'member' : 'owner';
  await Promise.all([endRadioSession(request,bucket,otherRole), old ? bucket.delete(await accountSessionKey(role,old)) : undefined]);
  return accountResponse({account:{username:record.username,name:record.name},role},200,
    [accountCookie(role,token,accountLifetime),accountCookie(otherRole,'',0)]);
}

async function endRadioSession(request,bucket,role) {
  const token = requestAccountToken(request,role);
  if (token) await bucket.delete(await accountSessionKey(role,token));
}

function accountResponse(data,status=200,cookies=[]) {
  const headers = new Headers({'Cache-Control':'private, no-store'});
  for (const cookie of cookies) headers.append('Set-Cookie',cookie);
  return Response.json(data,{status,headers});
}

async function allowAccountAttempt(request,bucket,role) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const key = 'accounts/limits/' + role + '/' + await accountDigest(ip);
  for (let retry=0; retry<4; retry++) {
    const previous = await bucket.get(key);
    const now = Date.now();
    const value = previous ? await previous.json() : null;
    const slot = value && value.until > now ? value : {until:now+accountWindow,count:0};
    if (slot.count >= (role==='owner'?12:35)) return false;
    slot.count++;
    const onlyIf = previous ? {etagMatches:previous.etag} : accountCreateOnly();
    if (await bucket.put(key,JSON.stringify(slot),{onlyIf})) return true;
  }
  return false;
}

function normalizeAccountIdentifier(value) {
  if (typeof value !== 'string' || value.length > 254) return '';
  const trimmed = value.trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return trimmed;
  const phone = trimmed.replace(/[\s()-]/g,'');
  if (/^010\d{8}$/.test(phone)) return '+82' + phone.slice(1);
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : '';
}

async function memberAccountKey(identifier) {
  return 'accounts/members/' + await accountDigest(identifier);
}

async function withdrawMember(request,bucket,password) {
  const session = await getRadioSession(request,bucket,'member');
  if (!session) return accountResponse({error:'다시 로그인한 뒤 탈퇴해 주세요.'},401);
  if (!await allowAccountAttempt(request,bucket,'member')) return accountResponse({error:'잠시 뒤 다시 시도해 주세요.'},429);
  const object = await bucket.get(session.accountKey);
  const record = object ? await object.json() : null;
  if (!record || record.withdrawn || record.memberId !== session.memberId) {
    return accountResponse({error:'이미 탈퇴했거나 세션이 만료되었습니다.'},409);
  }
  const verified = await hashAccountPassword(password,record.salt);
  if (!equalAccountHash(verified,record.hash)) return accountResponse({error:'비밀번호를 확인해 주세요.'},401);
  const removed = await bucket.put(session.accountKey,JSON.stringify({withdrawn:true}),{onlyIf:{etagMatches:object.etag}});
  if (!removed) return accountResponse({error:'계정 상태가 바뀌었습니다. 다시 로그인해 주세요.'},409);
  const token = requestAccountToken(request,'member');
  try { await bucket.delete(await accountSessionKey('member',token)); }
  catch { /* The removed account already invalidates every session. */ }
  return accountResponse({account:null,role:null,withdrawn:true},200,[accountCookie('member','',0)]);
}

// Outside ChatGPT Sites there is no platform sign-in: the first owner registers with a one-time
// setup code kept as the Worker secret OWNER_SETUP_CODE. It is useless once accounts/owner exists.
// ChatGPT Sites sets the oai-authenticated-* headers itself. Anywhere else a visitor can send them,
// so they are trusted only when the deployment says it runs behind that platform.
function platformUserId(request,env) {
  return env?.TRUST_PLATFORM_HEADERS === '1' ? request.headers.get('oai-authenticated-user-id') : null;
}

async function validOwnerSetupCode(env,code) {
  const expected = env?.OWNER_SETUP_CODE;
  if (typeof expected !== 'string' || expected.length < 16 || typeof code !== 'string' || code.length > 128) return false;
  const encoder = new TextEncoder();
  const [a,b] = await Promise.all([expected,code.trim()].map(value=>crypto.subtle.digest('SHA-256',encoder.encode(value))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i=0;i<x.length;i++) diff |= x[i]^y[i];
  return diff === 0;
}

async function radioAccountApi(request,env) {
  const bucket = env?.BUCKET;
  const url = new URL(request.url);
  const match = /^\/api\/account\/(?:(owner|member)\/)?(status|login|register|logout|withdraw)$/.exec(url.pathname);
  if (!match) return accountResponse({error:'요청한 항목이 없습니다.'},404);
  if (!bucket) return accountResponse({error:'계정 저장소에 연결하지 못했습니다.'},503);
  const [,legacyRole,action] = match;
  try {
    if (action === 'status' && request.method === 'GET') {
      const ownerSession = legacyRole !== 'member' ? await getRadioSession(request,bucket,'owner') : null;
      const session = ownerSession || (legacyRole !== 'owner' ? await getRadioSession(request,bucket,'member') : null);
      const platformId = platformUserId(request,env);
      const needsSetup = legacyRole !== 'member' && !await bucket.head('accounts/owner');
      const platformOwner = needsSetup && await canManageOn(request,platformId);
      const setupCodeRequired = needsSetup && !platformOwner && Boolean(env?.OWNER_SETUP_CODE);
      const canSetUpOwner = platformOwner || setupCodeRequired;
      return accountResponse({account:session ? {username:session.username,name:session.name} : null,
        role:session ? ownerSession ? 'owner' : 'member' : null,
        canRegister:legacyRole !== 'owner' || canSetUpOwner,needsSetup,canSetUpOwner,setupCodeRequired});
    }
    if (request.method !== 'POST' || action === 'status') return accountResponse({error:'요청한 항목이 없습니다.'},405);
    if (request.headers.get('origin') !== url.origin) return accountResponse({error:'앱 안에서 다시 시도해 주세요.'},403);
    if (action === 'logout') {
      const roles = ['owner','member'];
      await Promise.all(roles.map(role=>endRadioSession(request,bucket,role)));
      return accountResponse({account:null,role:null},200,roles.map(role=>accountCookie(role,'',0)));
    }

    if (!request.headers.get('content-type')?.startsWith('application/json') ||
        Number(request.headers.get('content-length')) > 4096) return accountResponse({error:'입력 내용을 확인해 주세요.'},400);
    const raw = await request.text();
    if (raw.length>4096) return accountResponse({error:'입력 내용을 확인해 주세요.'},400);
    let data;
    try { data = JSON.parse(raw); } catch { return accountResponse({error:'입력 내용을 확인해 주세요.'},400); }
    const username = normalizeAccountIdentifier(data?.username);
    const password = typeof data?.password==='string' ? data.password : '';
    if (action === 'withdraw') {
      if (legacyRole === 'owner' || await getRadioSession(request,bucket,'owner')) {
        return accountResponse({error:'회원 계정에서만 사용할 수 있습니다.'},403);
      }
      if (password.length<6 || password.length>128) return accountResponse({error:'비밀번호를 확인해 주세요.'},400);
      return await withdrawMember(request,bucket,password);
    }
    if (!username || password.length<6 || password.length>128) {
      return accountResponse({error:'이메일 또는 휴대전화 번호와 비밀번호(6~128자)를 확인해 주세요.'},400);
    }
    const role = legacyRole || (action === 'register' && data.ownerSetup === true ? 'owner' : 'member');
    const key = role === 'owner' ? 'accounts/owner' : await memberAccountKey(username);
    if (action === 'register') {
      const id = platformUserId(request,env);
      if (role === 'owner' && !await canManageOn(request,id) && !await validOwnerSetupCode(env,data.setupCode)) {
        return accountResponse({error:'원장 등록 코드를 확인해 주세요.'},403);
      }
      const name = typeof data.name==='string' ? data.name.trim() : '';
      if (!name || name.length>30) return accountResponse({error:'표시 이름을 1~30자로 입력해 주세요.'},400);
      if (!await allowAccountAttempt(request,bucket,role)) return accountResponse({error:'잠시 뒤 다시 시도해 주세요.'},429);
      const previous = await bucket.get(key);
      if (previous && (role==='owner' || !(await previous.json()).withdrawn)) {
        return accountResponse({error:'이미 만들어진 계정입니다. 로그인해 주세요.'},409);
      }
      const salt = accountRandom(16);
      const identity = role==='owner' ? {ownerId:id || crypto.randomUUID()} : {memberId:crypto.randomUUID()};
      const record = {username,name,salt,hash:await hashAccountPassword(password,salt),...identity};
      const onlyIf = previous ? {etagMatches:previous.etag} : accountCreateOnly();
      if (!await bucket.put(key,JSON.stringify(record),{onlyIf})) {
        return accountResponse({error:'이미 만들어진 계정입니다. 로그인해 주세요.'},409);
      }
      return await startRadioSession(request,bucket,role,record);
    }

    if (!legacyRole) {
      const owner = await accountObject(bucket,'accounts/owner');
      if (owner?.username === username && await allowAccountAttempt(request,bucket,'owner')) {
        const ownerHash = await hashAccountPassword(password,owner.salt);
        if (equalAccountHash(ownerHash,owner.hash)) return await startRadioSession(request,bucket,'owner',owner);
      }
    }
    if (!await allowAccountAttempt(request,bucket,role)) return accountResponse({error:'잠시 뒤 다시 시도해 주세요.'},429);
    const record = await accountObject(bucket,key);
    const hash = await hashAccountPassword(password,record?.salt || '00000000000000000000000000000000');
    if (!record || record.withdrawn || !equalAccountHash(hash,record.hash) || record.username !== username) {
      return accountResponse({error:'아이디 또는 비밀번호를 확인해 주세요.'},401);
    }
    return await startRadioSession(request,bucket,role,record);
  } catch (error) {
    console.warn('Radio account request failed',legacyRole || 'unified',action,error.name);
    return accountResponse({error:'계정 처리 중 문제가 발생했습니다. 다시 시도해 주세요.'},503);
  }
}
