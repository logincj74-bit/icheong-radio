import { postLinks, webPostUrl, youtubePostThumbnail } from './post-links.js?v=2';
const editorLinkStates = new WeakMap();
import {homeWeather,updateHomeWeather,openHomeForecast} from './home-weather.js?v=54';
import { sampleNativeHls } from './hls-levels.js?v=46';
import { createStereoMeter } from './stereo-meter.js?v=46';
import { stations, content as initialContent } from './catalog.js?v=69';

const $ = selector => document.querySelector(selector);
const screen = $('#screen');
const directAudio = $('#audio');
const meteredAudio = $('#audio-metered');
const stereoMeter = createStereoMeter(meteredAudio);
let audio = directAudio;
let nativeHlsSource;
let nativeLevels;
const player = $('#player');
const paths = {
  home:'<path d="m3 10 9-7 9 7v10H3zM9 20v-6h6v6"/>',
  radio:'<circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 0 0 0 7m7 0a5 5 0 0 0 0-7M5.7 5.7a9 9 0 0 0 0 12.6m12.6 0a9 9 0 0 0 0-12.6"/>',
  on:'<path d="M3 14v-2a9 9 0 0 1 18 0v2M3 14a2 2 0 0 1 2-2h2v8H5a2 2 0 0 1-2-2zm18 0a2 2 0 0 0-2-2h-2v8h2a2 2 0 0 0 2-2z"/>',
  library:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M9 5V3h6v2m-3 4v8m-4-4h8"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3 4 0 .7 3 2.6 1.5 2.9-.8 2 3.4-2.2 2.2v2.8l2.2 2.2-2 3.4-2.9-.8-2.6 1.5-.7 2.6h-4l-.7-2.6-2.6-1.5-2.9.8-2-3.4L4 15.1v-2.8l-2.2-2.2 2-3.4 2.9.8L9.3 6z" transform="translate(1 0) scale(.91)"/>',
  play:'<path d="m8 5 12 7-12 7z" fill="currentColor"/>',
  pause:'<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  star:'<path d="m12 3 2.6 5.5 6 .8-4.4 4.3 1 6-5.2-2.9L6.8 20l1-6.4-4.4-4.3 6-.8z"/>',
  timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  book:'<path d="M12 6C8 3 4 4 2 5v14c4-2 8-1 10 1 2-2 6-3 10-1V5c-2-1-6-2-10 1v14"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external:'<path d="M13 4h7v7m0-7-9 9m8 0v7H4V5h7"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  power:'<path d="M12 2v9m5.7-5.2a8 8 0 1 1-11.4 0"/>',
  mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6"/>',
  previous:'<path d="m15 5-7 7 7 7"/>',
  next:'<path d="m9 5 7 7-7 7"/>'
};
const icon = key => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${paths[key]}</svg>`;
const routes = {home:'홈',radio:'라디오',on:'이청 ON',library:'보관함',settings:'설정'};
const navRoutes = {home:'홈',radio:'라디오',on:'이청 ON',shelf:'서재',settings:'설정'};
const keys = ['즐겨찾기','최근 청취','저장한 콘텐츠'];
const types = ['전체','오디오','영상','글','사진'];
const seriesNames = {'청라 RADIO':'이청 Radio','청재의 서재':'이청의 서재','오늘의 청라':'오늘의 이청','청재의 생각':'이청의 목소리'};
const seriesName = series => seriesNames[series] || series;
const shelfCategories = {thoughts:'이청지단상(以聽之斷想)', photos:'사진에게 말을 걸다', objects:'사물로 읽는 사람', column:'칼럼'};
let shelfData = null;
let shelfLoading = null;
const content = [...initialContent];
const setupOwner = new URLSearchParams(location.search).get('setup') === '1';
if (location.pathname === '/admin') {
  history.replaceState(history.state,'','/' + location.search + (location.hash || (setupOwner ? '#settings' : '')));
}
let canEditOn = false;
let heroVersion = Date.now();
const heroDefault = {x:50,y:34,zoom:1,fit:'cover'};
let heroSettings = {...heroDefault};
let heroDraft = null;
function heroStyle(value) {
  return `object-fit:${value.fit};object-position:${value.x}% ${value.y}%;transform:scale(${value.zoom});transform-origin:${value.x}% ${value.y}%`;
}
async function loadHeroSettings() {
  try {
    const result = await (await fetch('/api/shelf/hero-settings',{cache:'no-cache'})).json();
    heroSettings = {...heroDefault,...(result && typeof result === 'object' && !result.error ? result : {})};
    if (currentRoute === 'home' && !heroDraft) render();
  } catch {}
}
function heroAdjustPanel() {
  const value = heroDraft;
  const range = (name,label,min,max,step) => `<label class="hero-range">${label}<input type="range" data-hero-range="${name}" min="${min}" max="${max}" step="${step}" value="${value[name]}"></label>`;
  return `<div class="setting hero-adjust"><h2>사진 위치 조정</h2>
    <div class="filters"><button class="chip" type="button" data-action="hero-fit" data-id="cover" aria-pressed="${value.fit==='cover'}">꽉 채우기</button><button class="chip" type="button" data-action="hero-fit" data-id="contain" aria-pressed="${value.fit==='contain'}">전체 보기 (잘리지 않게)</button></div>
    ${range('x','좌우 위치',0,100,1)}${range('y','위아래 위치',0,100,1)}${range('zoom','확대',1,3,0.05)}
    <div class="on-actions"><button class="primary" type="button" data-action="hero-adjust-save">저장</button><button class="secondary" type="button" data-action="hero-adjust-cancel">취소</button></div></div>`;
}
let recording = null;
let capturedFile = null;
let captureUrl = '';
const captureLimit = 30 * 1024 * 1024;
let onPostsRequest = 0;
let onTrash = [];
let hiddenOnPosts = new Set();
let accountStatus;
let accountFailed = false;
let showingWithdrawal = false;
let accountAction = setupOwner ? 'register' : 'login';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
const filters = ['전체','국내','전주·지역','공동체','해외','음악','교육','뉴스·시사','즐겨찾기'];
const options = [15,30,45,60];
const storageKey = 'cheongla-radio.preferences.v1';
const stationMap = new Map(stations.map(item => [item.id,item]));
const fmStations = stations.filter(item=>item.frequency && (item.stream || item.streamApi)).sort((a,b)=>a.frequency-b.frequency);
let tunedStation = stationMap.get('kbs');
const radioClock = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const contentMap = new Map(content.map(item => [item.id,item]));
const playMap = new Map([...stations,...content.filter(item => item.type === '오디오')].map(item => [item.id,item]));

function readPreferences() {
  try { return JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
  catch { return {}; }
}
const prefs = readPreferences();
const keepKnown = (items, map) => Array.isArray(items) ? [...new Set(items.filter(id => map.has(id)))] : [];
const favorites = new Set(keepKnown(prefs.favorites,stationMap));
const saved = new Set(Array.isArray(prefs.saved) ? prefs.saved.filter(id=>typeof id==='string') : []);
let listeningHistory = Array.isArray(prefs.history) ? prefs.history.filter(id=>typeof id==='string').slice(0,30) : [];
let continuous = prefs.continuous === true;
let timerEnd = 0;
let installEvent;
let installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let noticeTimeout;
let active;
let hls;
let hlsModule;
let generation = 0;
let playback = '대기 중';
let region = '전체';
let search = '';
let kind = '전체';
let shelf = keys[0];
let stageVideo;
let currentRoute = 'home';

function persist() {
  try { localStorage.setItem(storageKey,JSON.stringify({favorites:[...favorites],saved:[...saved],history:listeningHistory,continuous})); }
  catch { notify('이 브라우저에서는 보관함을 저장할 수 없습니다.'); }
}
function notify(message) {
  clearTimeout(noticeTimeout);
  $('#status').textContent = message;
  noticeTimeout = setTimeout(() => { $('#status').textContent = ''; },4200);
}
function chip(group,label,value,selected) {
  return `<button class="chip" data-action="${group}" data-id="${value}" aria-pressed="${selected}">${label}</button>`;
}
function playerButton(item) {
  if (!item.stream && !item.streamApi && !item.src) {
    const label = escapeHtml(item.externalLabel || '공식 플레이어');
    return `<a class="icon-button" href="${item.site}" target="_blank" rel="noopener noreferrer" title="${label}" aria-label="${item.name} ${label}">${icon('external')}</a>`;
  }
  const playing = item === active && (!audio.paused || playback === '연결 중');
  return `<button class="icon-button" data-action="play" data-id="${item.id}" aria-label="${escapeHtml(item.name || item.title)} ${playing ? '일시정지' : '재생'}">${icon(playing?'pause':'play')}</button>`;
}
function favoriteButton(item) {
  const has = favorites.has(item.id);
  return `<button class="icon-button favorite" data-action="favorite" data-id="${item.id}" aria-label="${item.name} 즐겨찾기" aria-pressed="${has}">${icon('star')}</button>`;
}
function stationRow(item) {
  return `<div class="row"><span class="station-mark">${item.mark || 'ON'}</span><div class="grow"><strong>${escapeHtml(item.name || item.title)}</strong><span class="meta">${escapeHtml(item.detail || item.description)}</span></div>${playerButton(item)}${item.name ? favoriteButton(item) : ''}</div>`;
}
function stationPreset(item) {
  const canPlay = item.stream || item.streamApi;
  const isActive = active === item;
  const isPlaying = isActive && (!audio.paused || playback === '연결 중');
  const label = canPlay ? (isPlaying ? '일시정지' : '재생') : (item.externalLabel || '공식 방송') + ' 열기';
  const body = `<strong>${item.name}</strong><span class="preset-meta">${item.frequency ? `${item.area} ${item.frequency.toFixed(1)} MHz` : item.detail}</span>
    <span class="preset-mode">${icon(canPlay ? (isPlaying ? 'pause' : 'play') : 'external')} ${canPlay ? (isActive ? playback : '앱에서 듣기') : escapeHtml(item.externalLabel || '공식 방송')}</span>`;
  const control = canPlay ?
    `<button class="preset-main" data-action="play" data-id="${item.id}" aria-label="${item.name} ${label}">${body}</button>` :
    `<a class="preset-main" href="${item.site}" target="_blank" rel="noopener noreferrer" aria-label="${item.name} ${label}">${body}</a>`;
  return `<div class="preset ${isActive?'preset-active':''}">${control}${favoriteButton(item)}</div>`;
}
function radioDial() {
  const station = active?.name ? active : tunedStation;
  const frequency = station.frequency;
  const state = active === station ? playback : '대기 중';
  const mode = state === '실시간 방송' ? 'playing' : state === '연결 중' ? 'tuning' : state === '재생 불가' ? 'failed' : 'idle';
  const powerOn = mode === 'playing' || mode === 'tuning';
  const channels = ['L', 'R'];
  const lamps = Array.from({length:12},(_,index)=>`<i style="--lamp:${index}"></i>`).join('');
  return `<section class="radio-console" aria-label="라디오 튜너" data-mode="${mode}">
    <header class="console-header"><span>이청 <b>Radio</b></span><time data-radio-clock aria-label="한국 시간">${radioClock.format(new Date())}</time></header>
    <div class="radio-dial">
      <div class="dial-title"><div><span class="dial-band">${frequency ? escapeHtml(station.area || 'FM') : '인터넷 라디오'}</span>
        <strong>${escapeHtml(station.name)}</strong></div>
        ${frequency ? `<div class="dial-frequency">${frequency.toFixed(1)} <small>MHz</small></div>` : ''}
      </div>
      <div class="dial-scale" aria-hidden="true">
        ${frequency ? `<i class="dial-needle" style="--dial-pos:${Math.max(0,Math.min(100,(frequency-88)*5))}%"></i>` : ''}
        <div class="dial-marks"></div><div class="dial-labels">${[88,92,96,100,104,108].map(number=>`<span>${number}</span>`).join('')}</div>
      </div>
    </div>
    <div class="console-controls">
      <button type="button" class="console-switch console-power" data-action="dial-power" aria-label="${powerOn?'라디오 끄기':'라디오 켜기'}" aria-pressed="${powerOn}"><span class="console-key"><i aria-hidden="true"></i>${icon('power')}</span><span>전원</span></button>
      ${canEditOn ? `<a class="console-switch console-record" href="#on/new/audio/opening" aria-label="이청 ON 원고 녹음"><span class="console-key"><i aria-hidden="true"></i>${icon('mic')}</span><span>녹음</span></a>` : ''}
      <div class="console-levels" aria-hidden="true">
        ${channels.map(channel=>`<div class="console-meter" data-channel="${channel}">
          <div class="console-meter-arc"></div><span>${channel}</span><i></i>
        </div>`).join('')}
      </div>
      <div class="console-indicator" aria-hidden="true">
        ${channels.map(channel=>`<div class="console-led-row" data-channel="${channel}"><span>${channel}</span><div class="console-leds">${lamps}</div></div>`).join('')}
      </div>
    </div>
    <div class="console-footer">
      <span class="console-state" role="status"><i aria-hidden="true"></i>${state}</span>
      ${mode === 'playing' && audio !== meteredAudio ? '<small class="console-level-status" hidden></small>' : ''}
      <div class="console-seek" role="group" aria-label="FM 주파수 이동">
        <button type="button" data-action="dial-step" data-id="-1" aria-label="이전 FM 방송">${icon('previous')}</button>
        <button type="button" data-action="dial-step" data-id="1" aria-label="다음 FM 방송">${icon('next')}</button>
      </div>
    </div>
  </section>`;
}
function stationList() {
  const query = search.trim().toLocaleLowerCase('ko');
  const matches = stations.filter(item => (region === '전체' || item.region === region ||
    (region === '국내' && item.region !== '해외') || item.genre === region || (region === '즐겨찾기' && favorites.has(item.id))) &&
    [item.name,item.mark,item.detail,item.region,item.frequency,item.area].join(' ').toLocaleLowerCase('ko').includes(query));
  const groups = [['국내 방송',['국내','전주·지역']],['공동체 라디오',['공동체']],['해외 방송',['해외']]];
  return groups.map(([title,group])=>{
    const items = matches.filter(item=>group.includes(item.region));
    if (!items.length) return '';
    return `<section class="preset-group"><h2>${title}</h2><div class="preset-grid">${items.map(stationPreset).join('')}</div></section>`;
  }).join('') || '<p class="empty">조건에 맞는 방송이 없습니다.</p>';
}
function swipeDelete(body,id,action,label) {
  return `<div class="swipe-row"><div class="swipe-body">${body}</div>
    <button class="swipe-action" type="button" data-action="${action}" data-id="${id}" aria-label="${label}" title="${label}">${icon('trash')}</button></div>`;
}
function contentCard(item,removeAction) {
  const body = `<article class="card"><a class="card-link" href="#on/${item.id}"><div class="cover ${item.cover}">${item.photo ? `<img src="${item.photo}" alt="" loading="lazy">` : item.cover==='type'?icon('book'):''}</div><div class="card-body"><p class="meta">${escapeHtml(item.series)} · ${item.type}</p><h3>${escapeHtml(item.title)}</h3><p class="meta">${escapeHtml(item.description)}</p></div></a></article>`;
  if (removeAction === 'remove-saved') return swipeDelete(body,item.id,removeAction,'보관함에서 제거');
  if (!canEditOn) return body;
  const tools = `<div class="on-actions shelf-card-actions"><label class="pick"><input type="checkbox" data-pick="${item.id}"> 선택</label>${item.id === 'library-note' ? '' : `<a class="secondary" href="#on/edit/${item.id}">수정·사진</a>`}<button class="secondary" type="button" data-action="post-trash" data-id="${item.id}">휴지통</button></div>`;
  return swipeDelete(body.replace(/<\/article>$/,tools + '</article>'),item.id,'post-trash','휴지통으로 이동');
}
function section(title,href,body) {
  return `<section class="section"><div class="section-head"><h2>${title}</h2><a href="${href}">전체 보기 ${icon('arrow')}</a></div>${body}</section>`;
}
function page(title,description,body,extra='') {
  return `<section class="page ${extra}"><h1>${title}</h1>${description ? `<p class="intro">${description}</p>` : ''}${body}</section>`;
}
function home() {
  const featured = initialContent.slice(0,3).map(item => contentMap.get(item.id)).filter(Boolean);
  return `<div class="lounge-home">
  ${homeWeather()}
  <section class="lounge-hero" aria-labelledby="home-title">
    <div class="lounge-copy">
      <img class="lounge-logo" src="./media/icheong-radio-mark.png?v=1" width="512" height="512" alt="이청 로고">
      <h1 id="home-title">듣는 즐거움,<br>생각하는 시간.</h1>
      <p class="lounge-tagline">라디오, 그리고 청라의 이야기.</p>
      <a class="primary lounge-listen" href="#radio">${icon('play')} 라디오 듣기</a>
    </div>
    <div class="lounge-photo-frame"><img class="lounge-photo" src="/api/shelf/hero?v=${heroVersion}" width="860" height="821" alt="이청 Radio 대표 사진" style="${heroStyle(heroDraft || heroSettings)}"></div>
  </section>
  ${shelfOwner() ? (heroDraft ? heroAdjustPanel() : `<div class="on-actions hero-actions"><label class="secondary">대표 사진 바꾸기<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-hero-file hidden></label><button class="secondary" type="button" data-action="hero-adjust">사진 위치 조정</button><button class="secondary" type="button" data-action="hero-reset">기본 사진으로</button></div>`) : ''}
  ${installed ? '' : '<button type="button" class="lounge-install" data-action="install">홈 화면에 설치</button>'}
  <div class="quick"><a href="#on">${icon('on')} 이청 ON</a><a href="#shelf">${icon('book')} 이청의 서재</a><a href="#on/cheongla-info">${icon('book')} 청라 안내</a><a href="#library">${icon('star')} 즐겨찾기</a></div>
  ${featured.length ? section('이청 ON에서 만나세요','#on',`<div class="grid">${featured.map(item=>contentCard(item)).join('')}</div>`) : ''}
  </div>`;
}
function radio() {
  return page('라디오','국내외 방송을 찾아 듣고 자주 듣는 방송을 즐겨찾기에 담아 보세요.',
    `<div id="radio-dial">${radioDial()}</div><input class="search" id="search" type="search" placeholder="방송 이름, 지역, 주파수 검색" aria-label="방송 이름, 지역, 주파수 검색">
    <div class="filters">${filters.map(value=>chip('region',value,value,region===value)).join('')}</div>
    <div id="stations" class="list" data-play-list>${stationList()}</div>`);
}
const onComposer = {
  article: {type:'글', label:'새 글 작성'},
  photo: {type:'사진', label:'사진 올리기'},
  video: {type:'영상', label:'영상 올리기'},
  audio: {type:'오디오', label:'오디오 올리기'},
};
const onSections = {
  opening: {series:'이청 Radio', types:['audio']},
  'first-note': {series:'이청의 목소리', types:['audio']},
  studio: {series:'오늘의 이청', types:['video']},
};
function onChildren(id) {
  return content.filter(item => item.cornerId === id);
}
function onChildList(id) {
  if (!Object.hasOwn(onSections,id)) return '';
  const children = onChildren(id);
  return children.length ? `<section class="section"><h2>이 코너의 게시물</h2><div class="grid">${children.map(post=>contentCard(post)).join('')}</div></section>` : '';
}
function onCreateActions(id) {
  if (!canEditOn || !Object.hasOwn(onSections,id)) return '';
  return `<div class="on-actions" role="group" aria-label="이청 ON 게시물 작성">
    ${onSections[id].types.map(key=>`<a class="primary" href="#on/new/${key}/${id}">${onComposer[key].label}</a>`).join('')}
    </div>`;
}
function on() {
  const pinnedIds = [...Object.keys(onSections),'cheongla-info'];
  const items = [
    ...pinnedIds.map(id=>contentMap.get(id)).filter(Boolean),
    ...content.filter(item=>item.id !== 'library-note' && !pinnedIds.includes(item.id) && !contentMap.has(item.cornerId)),
  ].filter(item => kind === '전체' || item.type === kind || onChildren(item.id).some(post=>post.type === kind));
  return page(canEditOn ? '이청 ON 관리' : '이청 ON',canEditOn && accountStatus?.account ? escapeHtml(accountStatus.account.name) + '님의 관리 화면' : '청라가 전하는 교육과 삶의 이야기.',
    `${canEditOn ? `<div class="on-actions bulk-bar"><label class="pick"><input type="checkbox" data-pick-all> 모두 선택</label><button class="secondary" type="button" data-action="bulk-trash">선택 항목 휴지통으로</button><a class="secondary" href="#on/trash">휴지통 열기</a></div>` : ''}
    <div class="filters">${types.map(value=>chip('kind',value,value,kind===value)).join('')}</div>
    ${items.length ? `<div class="grid">${items.map(item=>contentCard(item)).join('')}</div>` : '<p class="empty">아직 올라온 콘텐츠가 없습니다.</p>'}`);
}
function academyContacts() {
  const hours = '상담 가능 시간: 오전 8시~오후 11시';
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const message = '안녕하세요. 청라학원에 대해 문의드립니다.\n\n학생 이름: \n학생 학년: \n문의 내용: ';
  const contacts = [
    {href:'tel:01086642052',title:'학원 상담 전화하기',detail:'010-8664-2052',icon:'☎️',hours},
    {href:'sms:01086642052'+(isIOS?'&':'?')+'body='+encodeURIComponent(message),title:'학원 상담 문자 보내기',detail:'010-8664-2052',icon:'문자',hours,note:'학생 이름·학년과 문의 내용을 적어주세요.'},
    {href:'https://www.instagram.com/cheongla_edu/',title:'청라 공식 인스타그램',detail:'@cheongla_edu',image:'instagram-logo.png'},
    {href:'https://blog.naver.com/cheongla2020',title:'청라 공식 블로그',detail:'cheongla2020',image:'naver-blog-logo.png'},
  ];
  return `<section class="academy-contacts" aria-labelledby="academy-channel-title">
    <h2 id="academy-channel-title">청라 문의 · 공식 채널</h2>
    <div class="academy-contact-list">${contacts.map(contact=>`
      <a class="academy-contact" href="${escapeHtml(contact.href)}"${contact.image?' target="_blank" rel="noopener noreferrer"':''}>
        ${contact.image ? `<img src="./media/${contact.image}" alt="" width="36" height="36">` : `<span class="academy-contact-icon" aria-hidden="true">${contact.icon}</span>`}
        <span><strong>${contact.title}</strong><span class="academy-contact-detail">${contact.detail}</span>
          ${contact.hours?`<small>${contact.hours}</small>`:''}${contact.note?`<small>${contact.note}</small>`:''}
        </span>
      </a>`).join('')}</div>
    </section>`;
}
function linkedPostBody(body = '') {
  let html = '';
  let offset = 0;
  for (const {text,url,index} of postLinks(body)) {
    html += escapeHtml(body.slice(offset,index));
    html += `<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`;
    offset = index + text.length;
  }
  return html + escapeHtml(body.slice(offset));
}

function postPreviewCard(url, preview, editing = false) {
  if (!url) return '';
  const details = preview?.url === url.href ? preview : {};
  const image = webPostUrl(details.image || youtubePostThumbnail(url));
  return `<div class="post-link-card"><a class="post-link-preview" href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">
    ${image?.protocol === 'https:' ? `<img src="${escapeHtml(image.href)}" alt="" loading="${editing ? 'eager' : 'lazy'}" referrerpolicy="no-referrer">` : ''}
    <span><strong>${escapeHtml(details.title || url.hostname)}</strong><small>${escapeHtml(url.hostname)} · 링크 열기</small></span>
  </a>${editing ? '<button class="post-link-remove" type="button" data-remove-link-preview aria-label="링크 미리보기 제거">×</button>' : ''}</div>`;
}

function detail(item) {
  const isSaved = saved.has(item.id);
  const isGuide = item.id === 'cheongla-info';
  const actions = `<div class="on-actions"><button class="secondary" type="button" data-action="share" data-id="${item.id}">공유하기</button>
    ${canEditOn ? `<a class="secondary" href="#on/edit/${item.id}">수정하기</a><button class="secondary" type="button" data-action="post-trash" data-id="${item.id}">휴지통으로 이동</button>` : ''}</div>`;
  const corner = contentMap.get(item.cornerId);
  return page(escapeHtml(item.title),escapeHtml([item.series,item.description].filter(Boolean).join(' · ')),`<div class="section-head"><a href="#on${corner ? '/' + corner.id : ''}">← ${corner ? escapeHtml(corner.title) : '이청 ON'}</a><button class="secondary" data-action="save" data-id="${item.id}" aria-pressed="${isSaved}">${icon('star')} ${isSaved?'저장됨':'보관함에 저장'}</button></div>
    ${isGuide ? academyContacts() : actions}
    ${onCreateActions(item.id)}
    ${item.photo && item.type!=='영상' ? `<img class="on-photo" src="${item.photo}" alt="${escapeHtml(item.title)}">` : ''}
    ${item.type==='오디오' ? `<div class="list" data-play-list>${stationRow(item)}</div>` : ''}
    ${item.type==='영상' ? `<video id="video" controls playsinline preload="metadata" poster="${item.photo || './media/studio.webp'}" src="${item.src}"></video>` : ''}
    <p class="article">${linkedPostBody(item.body)}</p>
    ${item.linkPreviewHidden ? '' : postPreviewCard(postLinks(item.body || '')[0]?.url,item.linkPreview)}
    ${item.link ? `<a class="primary" href="${item.link}" target="_blank" rel="noopener noreferrer">${icon('external')} ${item.linkText}</a>` : ''}
    ${isGuide ? `<div class="academy-guide-actions">${actions}</div>` : ''}
    <div id="on-child-list">${onChildList(item.id)}</div>`,'detail');
}
function loadShelf() {
  shelfLoading ||= fetch('/api/shelf/index',{cache:'no-cache'}).then(response=>response.ok ? response.json() : Promise.reject())
    .then(data=>{ shelfData = data; }).catch(()=>{ shelfData = {items:[], failed:true}; })
    .finally(()=>{ shelfLoading = null; if (currentRoute === 'shelf') render(); });
}
const shelfDate = time => new Date(time).toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric'});
function shelfCard(item) {
  return `<article class="card"><a class="card-link" href="#shelf/${item.id}"><div class="cover ${item.photo ? '' : 'type'}">${item.photo ? `<img src="/api/shelf/file/${item.photo}" alt="" loading="lazy">` : icon('book')}</div><div class="card-body"><p class="meta">${escapeHtml(shelfCategories[item.category] || '')}</p><h3>${escapeHtml(item.title)}</h3><p class="meta">${shelfDate(item.publishedAt)}</p></div></a></article>`;
}
function shelfOwner() { return accountStatus?.role === 'owner'; }
function shelfItemsOf(key) { return shelfData.items.filter(item=>item.category===key).sort((a,b)=>b.publishedAt-a.publishedAt); }
function shelfPage() {
  if (!shelfData) { loadShelf(); return page('이청의 서재','원장의 글과 사진, 칼럼을 만나보세요.','<p class="empty">서재를 여는 중입니다…</p>'); }
  if (shelfData.failed) return page('이청의 서재','','<p class="empty">서재를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>');
  const menus = Object.entries(shelfCategories).map(([key,title])=>{
    const items = shelfItemsOf(key);
    const cover = items.find(item=>item.photo);
    return `<article class="card"><a class="card-link" href="#shelf/c/${key}"><div class="cover ${cover ? '' : 'type'}">${cover ? `<img src="/api/shelf/file/${cover.photo}" alt="" loading="lazy">` : icon('book')}</div><div class="card-body"><h3>${escapeHtml(title)}</h3><p class="meta">글 ${items.length}편${items[0] ? ' · 최근 ' + shelfDate(items[0].publishedAt) : ''}</p></div></a></article>`;
  }).join('');
  return page('이청의 서재','원장의 글과 사진, 칼럼을 만나보세요. 메뉴를 눌러 들어가세요.',`<div class="grid">${menus}</div>`,'shelf');
}
function shelfCategoryPage(key) {
  if (!shelfData) { loadShelf(); return page('이청의 서재','','<p class="empty">서재를 여는 중입니다…</p>'); }
  if (shelfData.failed) return page('이청의 서재','','<p class="empty">서재를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>');
  if (!Object.hasOwn(shelfCategories,key)) return page('메뉴를 찾을 수 없습니다.','','<a class="secondary" href="#shelf">이청의 서재</a>');
  const items = shelfItemsOf(key);
  const cards = items.map(item=>shelfOwner()
    ? shelfCard(item).replace('</article>',`<div class="on-actions shelf-card-actions"><a class="secondary" href="#shelf/edit/${item.id}">수정</a><button class="secondary" type="button" data-action="shelf-delete" data-id="${item.id}">삭제</button></div></article>`)
    : shelfCard(item)).join('');
  return page(escapeHtml(shelfCategories[key]),`이청의 서재 · 글 ${items.length}편`,
    `<div class="section-head"><a href="#shelf">← 이청의 서재</a></div>
    ${shelfOwner() ? `<div class="on-actions"><a class="primary" href="#shelf/new/${key}">새 글 쓰기</a></div>` : ''}
    ${cards ? `<div class="grid">${cards}</div>` : '<p class="empty">아직 이 메뉴에 글이 없습니다.</p>'}`,'shelf');
}
function shelfDetail(id) {
  if (!shelfData) { loadShelf(); return page('이청의 서재','','<p class="empty">글을 여는 중입니다…</p>'); }
  const item = shelfData.items.find(entry=>entry.id===id);
  if (!item) return page('글을 볼 수 없습니다.','','<a class="secondary" href="#shelf">이청의 서재</a>');
  return page(escapeHtml(item.title),escapeHtml(`${shelfCategories[item.category] || ''} · ${shelfDate(item.publishedAt)}`),
    `<div class="section-head"><a href="#shelf/c/${item.category}">← ${escapeHtml(shelfCategories[item.category] || '이청의 서재')}</a></div>
    ${item.photo ? `<img class="on-photo" src="/api/shelf/file/${item.photo}" alt="${escapeHtml(item.title)}">` : ''}
    <p class="article">${linkedPostBody(item.body)}</p>
    ${accountStatus?.role === 'owner' ? `<div class="on-actions"><a class="secondary" href="#shelf/edit/${item.id}">수정</a><button class="secondary" type="button" data-action="shelf-delete" data-id="${item.id}">삭제</button></div>` : ''}`,'detail');
}
function shelfEditor(id,presetKey) {
  if (accountStatus?.role !== 'owner') return page('이청의 서재','','<p class="empty">원장 계정으로 로그인해야 글을 쓸 수 있습니다.</p><a class="secondary" href="#settings">설정에서 로그인</a>');
  if (!shelfData) { loadShelf(); return page('이청의 서재','','<p class="empty">서재를 여는 중입니다…</p>'); }
  const item = id ? shelfData.items.find(entry=>entry.id===id) : null;
  if (id && !item) return page('글을 볼 수 없습니다.','','<a class="secondary" href="#shelf">이청의 서재</a>');
  return page(item ? '서재 글 수정' : '서재 새 글','원장만 쓰고 고칠 수 있습니다.',
    `<form class="on-editor" data-shelf-form${item ? ` data-id="${item.id}"` : ''}>
      <label>분류<select name="category">${Object.entries(shelfCategories).map(([key,title])=>`<option value="${key}"${(item?.category || presetKey)===key?' selected':''}>${escapeHtml(title)}</option>`).join('')}</select></label>
      <label>제목<input name="title" maxlength="120" required value="${escapeHtml(item?.title || '')}"></label>
      ${item?.photo ? `<img class="on-photo" src="/api/shelf/file/${item.photo}" alt=""><label><input type="checkbox" name="removePhoto"> 사진 빼기</label>` : ''}
      <label>사진 (선택) <span class="meta">JPG, PNG, WebP, GIF · 15MB 이하</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif"></label>
      <label>본문<textarea name="body" rows="14" maxlength="50000">${escapeHtml(item?.body || '')}</textarea></label>
      <p class="on-editor-status" role="status"></p>
      <div class="on-actions"><button class="primary" type="submit">${item ? '수정 저장' : '올리기'}</button><a class="secondary" href="${item ? '#shelf/' + item.id : presetKey ? '#shelf/c/' + presetKey : '#shelf'}">취소</a></div>
    </form>`,'detail');
}
async function shelfRequest(path,options) {
  const response = await fetch(path,{credentials:'same-origin',...options});
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || '저장하지 못했습니다.');
  return data;
}
screen.addEventListener('submit',async event=>{
  const form = event.target.closest('[data-shelf-form]');
  if (!form) return;
  event.preventDefault();
  const status = form.querySelector('[role=status]');
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  try {
    const id = form.dataset.id || null;
    const old = id ? shelfData?.items.find(entry=>entry.id===id) : null;
    let photo = form.removePhoto?.checked ? null : old?.photo || null;
    const file = form.photo.files[0];
    if (file) {
      status.textContent = '사진을 올리는 중입니다…';
      photo = (await shelfRequest('/api/shelf/photo',{method:'POST',headers:{'Content-Type':file.type},body:file})).photo;
    }
    status.textContent = '저장하는 중입니다…';
    const result = await shelfRequest('/api/shelf/item',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id,category:form.category.value,title:form.title.value,body:form.body.value,photo})});
    shelfData = null;
    location.hash = '#shelf/' + result.item.id;
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
  }
});
screen.addEventListener('click',async event=>{
  const button = event.target.closest('[data-action="shelf-delete"]');
  if (!button || !confirm('이 글을 서재에서 삭제할까요?')) return;
  button.disabled = true;
  try {
    const category = shelfData?.items.find(entry=>entry.id===button.dataset.id)?.category;
    await shelfRequest('/api/shelf/item/' + encodeURIComponent(button.dataset.id),{method:'DELETE'});
    shelfData = null;
    if (location.hash === '#shelf/c/' + category) render(); else location.hash = category ? '#shelf/c/' + category : '#shelf';
  } catch (error) {
    notify(error.message);
    button.disabled = false;
  }
});
function libraryStations() {
  const isFavorite = shelf === keys[0];
  const items = isFavorite ? [...favorites].map(id=>stationMap.get(id)) : listeningHistory.map(id=>playMap.get(id)).filter(Boolean);
  return items.map(item=>swipeDelete(stationRow(item),item.id,
    isFavorite ? 'remove-favorite' : 'remove-history',isFavorite ? '즐겨찾기에서 제거' : '청취 기록 삭제')).join('');
}
function library() {
  const group = shelf === keys[2]
    ? content.filter(item=>item.id!=='library-note' && saved.has(item.id)).map(item=>contentCard(item,'remove-saved')).join('')
    : libraryStations();
  return page('보관함','즐겨찾는 방송과 다시 볼 콘텐츠를 모아 두세요.',
    `<div class="filters">${keys.map(value=>chip('shelf',value,value,shelf===value)).join('')}</div>
    <div class="${shelf===keys[2]?'grid':'list'}" ${shelf===keys[2]?'':'data-play-list'}>${group || '<p class="empty">아직 이곳에 담긴 항목이 없습니다.</p>'}</div>`);
}
function settings() {
  return page('설정','청취와 앱 설치에 관한 설정을 관리하세요.',
    `<div class="setting"><h2>홈 화면에 설치</h2>
    ${installed ? '<p class="meta">이 기기에서 설치된 앱을 사용 중입니다. 다른 기기에도 아래 방법으로 설치할 수 있습니다.</p>' : ''}
    <p class="meta"><strong>아이폰·아이패드</strong> Safari에서 이청 Radio를 연 뒤 공유 → 홈 화면에 추가 → 추가를 누르세요. ‘웹 앱으로 열기’가 보이면 켜 주세요.</p>
    <p class="meta"><strong>갤럭시·안드로이드 휴대폰 및 태블릿</strong> Chrome에서 열고 메뉴(⋮) → 홈 화면에 추가 → 설치를 누르세요. 메뉴에 ‘앱 설치’가 바로 보이면 선택하세요.</p>
    ${!installed && installEvent?'<button class="primary" data-action="install">앱 설치</button>':''}</div>
    <div class="setting"><h2>${icon('timer')} 취침 타이머</h2><p class="meta" data-timer>꺼짐</p>
    <div class="filters">${options.map(minutes=>chip('timer',minutes+'분',minutes,false)).join('')}${chip('timer','끄기',0,false)}</div></div>
    <div class="setting"><h2>차량 블루투스</h2>
    <p class="meta">휴대폰 설정 → Bluetooth에서 차량을 연결하고, 차량 오디오에서 <strong>블루투스 오디오</strong>를 선택한 뒤 이청 Radio를 재생하세요.</p>
    <p class="meta">이미 차량이 연결되어 있다면 이청 Radio에서 방송을 재생하세요. 소리가 휴대폰에서 나면 제어 센터 또는 미디어 출력에서 차량을 선택하세요.</p></div>
    <div class="setting"><h2>오디오 재생</h2><label><input id="continuous" type="checkbox" ${continuous?'checked':''}> 이청 ON 오디오 연속 재생</label></div>
    ${accountPanel()}
    <div class="setting"><h2>앱 정보</h2><p class="meta">이청 Radio 1.0 · 즐겨찾기와 청취 기록은 이 브라우저에 저장됩니다.</p><a href="#library">보관함 ${icon('arrow')}</a> · <a href="#on/cheongla-info">청라 안내 ${icon('arrow')}</a></div>`);
}
function readRoute() {
  const [route,id,editId,sectionId] = location.hash.slice(1).split('/');
  return [Object.hasOwn(routes,route) || route === 'shelf' ? route : 'home',id,editId,sectionId];
}
function render(resetScroll=false) {
  const [route,id,editId,sectionId] = readRoute();
  currentRoute = route;
  document.documentElement.dataset.route = route;
  $('meta[name="theme-color"]').content = route === 'home' ? '#f8f6f0' : '#102a21';
  $('#nav').hidden = false;
  const item = route === 'on' && contentMap.get(id);
  if (stageVideo && item?.id === stageVideo.dataset.id && !resetScroll) {
    const saveButton = screen.querySelector('[data-action=save]');
    saveButton.setAttribute('aria-pressed', saved.has(id));
    saveButton.innerHTML = `${icon('star')} ${saved.has(id)?'저장됨':'보관함에 저장'}`;
    const list = $('#on-child-list');
    list.innerHTML = onChildList(id);
    return;
  }
  const section = Object.hasOwn(onSections,sectionId) ? onSections[sectionId] : null;
  const composer = id === 'new' && section?.types.includes(editId) ? onComposer[editId] : null;
  const editing = canEditOn && route === 'on' && (composer || (id === 'edit' && editId !== 'library-note' && contentMap.has(editId)));
  releaseCapture();
  if (route==='on' && id==='trash' && canEditOn) screen.innerHTML = renderOnTrash();
  else if (route==='on' && (hiddenOnPosts.has(id) || id === 'library-note')) screen.innerHTML = page('글을 볼 수 없습니다.','', '<a class="secondary" href="#on">이청 ON 목록</a>');
  else screen.innerHTML = editing
    ? onEditor(id === 'edit' ? contentMap.get(editId) : undefined,composer,section,sectionId)
    : item ? detail(item) : route === 'shelf' ? (id === 'new' ? shelfEditor(null,editId) : id === 'edit' ? shelfEditor(editId) : id === 'c' ? shelfCategoryPage(editId) : id ? shelfDetail(id) : shelfPage()) : {home,radio,on,library,settings}[route]();
  if (editing) updateEditorLinkPreview($('#on-editor'));
  $('#nav').innerHTML = Object.entries(navRoutes).map(([key,title])=>`<a href="#${key}" ${route===key?'aria-current="page"':''}>${icon(key === 'shelf' ? 'book' : key)}${title}</a>`).join('');
  const box = $('#search');
  if (box) box.value = search;
  stageVideo = $('#video');
  if (stageVideo) {
    stageVideo.dataset.id = id;
    stageVideo.addEventListener('play',()=>stopAudio());
    stageVideo.addEventListener('error',()=>notify('영상을 불러오지 못했습니다.'));
  }
  if (resetScroll) window.scrollTo(0,0);
  updateTimer();
}
function refreshPlayLists() {
  if (currentRoute === 'radio') {
    $('#radio-dial').innerHTML = radioDial();
    $('#stations').innerHTML = stationList();
  }
  if (currentRoute === 'library' && shelf !== keys[2]) {
    screen.querySelector('[data-play-list]').innerHTML = libraryStations() || '<p class="empty">아직 이곳에 담긴 항목이 없습니다.</p>';
  }
  const [route,id] = readRoute();
  if (route === 'on' && contentMap.get(id)?.type === '오디오') screen.querySelector('[data-play-list]').innerHTML = stationRow(contentMap.get(id));
}
function refreshPlayer() {
  player.hidden = !active;
  if (!active) { player.replaceChildren(); return; }
  const isPlaying = !audio.paused || playback === '연결 중';
  player.innerHTML = `<div class="grow"><strong>${escapeHtml(active.name || active.title)}</strong><span class="meta">${playback}<span data-player-timer></span></span></div>
  ${playback === '재생 불가' && active.site ? `<a class="icon-button" href="${active.site}" target="_blank" rel="noopener noreferrer" aria-label="공식 플레이어 열기">${icon('external')}</a>` : ''}
  <a class="icon-button" href="#settings" aria-label="취침 타이머">${icon('timer')}</a>
  <button class="icon-button" data-action="play" data-id="${active.id}" aria-label="${isPlaying?'일시정지':'재생'}">${icon(isPlaying?'pause':'play')}</button>
  <button class="icon-button" data-action="close" aria-label="플레이어 닫기">${icon('close')}</button>`;
  updateTimer();
}
function setPlayback(value) {
  playback = value;
  if (navigator.mediaSession && 'playbackState' in navigator.mediaSession) {
    navigator.mediaSession.playbackState = !active || ['재생 불가','재생 종료'].includes(value)
      ? 'none' : audio.paused ? 'paused' : 'playing';
  }
  refreshPlayer();
  refreshPlayLists();
  if (value === '실시간 방송' && audio === meteredAudio) stereoMeter.start();
  else if (value === '실시간 방송' && nativeHlsSource) {
    nativeLevels ??= sampleNativeHls(nativeHlsSource,audio,radioHlsRelay(active));
    stereoMeter.start(nativeLevels);
  } else {
    stopRadioLevels();
    const status = screen.querySelector('.console-level-status');
    if (value === '실시간 방송' && status) {
      status.textContent = '레벨 신호 연결 불가';
      status.hidden = false;
    }
  }
}
function stopRadioLevels() {
  nativeLevels?.stop();
  nativeLevels = undefined;
  stereoMeter.stop();
}
function clearSource() {
  if (hls) { hls.destroy(); hls = undefined; }
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  audio = directAudio;
  nativeHlsSource = undefined;
  stopRadioLevels();
}
function stopAudio() {
  generation++;
  active = undefined;
  clearSource();
  setPlayback('대기 중');
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
}
function fail(item,token) {
  if (token !== generation || active !== item || playback === '재생 불가') return;
  clearSource();
  setPlayback('재생 불가');
  notify(item.site?'방송 연결이 어렵습니다. 공식 플레이어에서 들어 보세요.':'오디오를 불러오지 못했습니다.');
}
function loadHls() {
  hlsModule ??= import('https://cdn.jsdelivr.net/npm/hls.js@1.6.15/dist/hls.mjs')
    .then(module=>module.default).catch(error=>{ hlsModule=undefined; throw error; });
  return hlsModule;
}
function radioHlsRelay(item) {
  return item?.hls && (item.stream?.startsWith('https://') || item.streamApi?.startsWith('./api/mbc/'))
    ? new URL('./api/radio-hls/' + item.id,location.href).href : undefined;
}
async function playItem(item) {
  if (!item) return;
  if (item.name) tunedStation = item;
  if (active === item && (playback === '연결 중' || !audio.paused)) {
    if (playback === '연결 중') {
      generation++;
      clearSource();
    } else audio.pause();
    setPlayback('일시정지');
    return;
  }
  const token = ++generation;
  stageVideo?.pause();
  let resume = active === item && (audio.currentSrc || hls) && !['재생 불가','재생 종료'].includes(playback);
  active = item;
  if (!resume) clearSource();
  setPlayback('연결 중');
  const tuneTimeout = item.id === 'jeonju-fm' ? 14000 : 7500;
  const connectionTimeout = setTimeout(()=>{
    if (playback === '연결 중') fail(item,token);
  },item.id === 'jeonju-fm' ? 34000 : 18000);
  try {
    const nativeHls = item.hls && Boolean(directAudio.canPlayType('application/vnd.apple.mpegurl'));
    // On Apple devices keep native HLS audio independent of Web Audio.
    const preferNativeHls = nativeHls && /Apple/.test(navigator.vendor);
    const meterReady = item.name && !preferNativeHls && (audio === meteredAudio || !resume)
      ? stereoMeter.enable() : Promise.resolve(false);
    if (resume && audio === meteredAudio) {
      const canResumeMeter = await meterReady;
      if (token !== generation || playback === '재생 불가') return;
      if (!canResumeMeter) {
        clearSource();
        resume = false;
      }
    }
    if (!resume) {
      let source = item.stream || item.src;
      if (item.streamApi) {
        const response = await fetch(item.streamApi, {cache:'no-store', signal:AbortSignal.timeout(11000)});
        if (!response.ok) throw new Error('Radio on-air unavailable');
        if (item.streamApiText) source = (await response.text()).trim();
        else {
          const data = await response.json();
          source = data.channel_item?.find(entry=>entry.media_type === 'radio')?.service_url;
        }
        if (!source || new URL(source).protocol !== 'https:') throw new Error('Radio audio URL unavailable');
        if (token !== generation || playback === '재생 불가') return;
      }
      if (preferNativeHls) {
        nativeHlsSource = source;
        await startRadioSource(source,false,false,token);
      } else {
        const canMeter = await meterReady;
        if (token !== generation || playback === '재생 불가') return;
        const relay = item.hls ? radioHlsRelay(item) : item.name && item.stream?.startsWith('https://')
          ? './api/radio-media/' + item.id : undefined;
        const sources = relay ? [source,relay] : [source];
        if (canMeter) {
          for (const candidate of sources) {
            try {
              await startRadioSource(candidate,item.hls,true,token,tuneTimeout);
              break;
            } catch {
              if (token !== generation || playback === '재생 불가') return;
              clearSource();
            }
          }
        }
        if (audio === directAudio) {
          if (nativeHls) nativeHlsSource = source;
          await startRadioSource(source,item.hls && !nativeHls,false,token);
        }
      }
    } else await audio.play();
    if (token !== generation || playback === '재생 불가') return;
    setPlayback(item.name ? '실시간 방송' : '오디오 재생 중');
    listeningHistory = [item.id,...listeningHistory.filter(id=>id!==item.id)].slice(0,30);
    persist();
    refreshPlayLists();
    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({title:item.name||item.title, artist:item.series||'이청 Radio', artwork:[{src:new URL('./media/icheong-radio-512.png?v=3',location.href).href,sizes:'512x512',type:'image/png'}]});
    }
  } catch { fail(item,token); }
  finally { clearTimeout(connectionTimeout); }
}
async function startRadioSource(source, useHls, useMeter, token, tuneTimeout) {
  const element = useMeter ? meteredAudio : directAudio;
  let Hls;
  if (useHls) {
    Hls = await loadHls();
    if (!Hls.isSupported()) throw new Error('HLS unsupported');
  }
  if (token !== generation || playback === '재생 불가') return;
  audio = element;
  let instance;
  let starting = true;
  let timeout;
  let rejectPlayback;
  const failed = new Promise((_,reject)=>{ rejectPlayback = reject; });
  const onError = () => {
    if (starting) rejectPlayback(new Error('Radio stream unavailable'));
    else if (audio === element && hls === instance) fail(active,generation);
  };

  element.addEventListener('error',onError,{once:true});
  try {
    if (Hls) {
      instance = hls = new Hls();
      hls.on(Hls.Events.ERROR,(_,data)=>{ if (data.fatal) onError(); });
      hls.loadSource(source);
      hls.attachMedia(element);
    } else element.src = source;
    if (useMeter) timeout = setTimeout(onError,tuneTimeout);
    await Promise.race([element.play(),failed]);
  } finally {
    starting = false;
    clearTimeout(timeout);
    element.removeEventListener('error',onError);
  }
}
function updateTimer() {
  updateHomeWeather();
  const clock = screen.querySelector('[data-radio-clock]');
  if (clock) clock.textContent = radioClock.format(new Date());
  if (timerEnd && timerEnd <= Date.now()) {
    timerEnd = 0;
    if (active) {
      generation++;
      if (playback === '연결 중') clearSource(); else audio.pause();
      setPlayback('일시정지');
    }
    stageVideo?.pause();
    notify('취침 타이머가 재생을 멈췄습니다.');
  }
  const seconds = Math.max(0,Math.ceil((timerEnd-Date.now())/1000));
  const count = `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
  const label = screen.querySelector('[data-timer]');
  if (label) label.textContent = seconds ? `남은 시간 ${count}` : '꺼짐';
  const mini = player.querySelector('[data-player-timer]');
  if (mini) mini.textContent = seconds ? ` · 타이머 ${count}` : '';
}
const toggle = (set,id) => set.has(id) ? set.delete(id) : set.add(id);
document.addEventListener('click',async event=>{
  const jump = event.target.closest('[data-shelf-jump]');
  if (jump) { event.preventDefault(); document.getElementById('shelf-' + jump.dataset.shelfJump)?.scrollIntoView({behavior:'smooth',block:'start'}); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action,id} = button.dataset;
  switch(action) {
    case 'weather': openHomeForecast(); break;
    case 'play': await playItem(playMap.get(id)); break;
    case 'dial-power':
      if (active?.name && (playback === '연결 중' || !audio.paused)) stopAudio();
      else await playItem(tunedStation);
      screen.querySelector('[data-action=dial-power]')?.focus({preventScroll:true});
      break;
    case 'dial-step': {
      const forward = id === '1';
      const frequency = tunedStation.frequency;
      const next = forward ? fmStations.find(station=>station.frequency > frequency) :
        fmStations.findLast(station=>station.frequency < frequency);
      await playItem(next || (forward ? fmStations[0] : fmStations.at(-1)));
      screen.querySelector(`[data-action=dial-step][data-id="${id}"]`)?.focus({preventScroll:true});
      break;
    }
    case 'account-mode': accountAction = id; render(); break;
    case 'account-retry': await loadAccount(); break;
    case 'password-visibility': togglePasswordVisibility(button); break;
    case 'account-logout': await logoutRadioAccount(button); break;
    case 'account-withdraw': showingWithdrawal = true; render(); break;
    case 'account-withdraw-cancel': showingWithdrawal = false; render(); break;
    case 'post-trash': await updateOnPostStatus(button,id,'trash'); break;
    case 'post-restore': await updateOnPostStatus(button,id,'restore'); break;
    case 'post-purge': await updateOnPostStatus(button,id,'purge'); break;
    case 'bulk-trash': await bulkOnStatus(button,'trash'); break;
    case 'bulk-restore': await bulkOnStatus(button,'restore'); break;
    case 'bulk-purge': await bulkOnStatus(button,'purge'); break;
    case 'bulk-empty': await bulkOnStatus(button,'purge',true); break;
    case 'hero-reset': await heroUpdate(null); break;
    case 'hero-adjust': heroDraft = {...heroSettings}; render(); break;
    case 'hero-adjust-cancel': heroDraft = null; render(); break;
    case 'hero-fit': heroDraft.fit = id; render(); break;
    case 'hero-adjust-save': await heroSaveSettings(button); break;
    case 'remove-favorite':
      favorites.delete(id); persist(); render(); notify('즐겨찾기에서 제거했습니다.'); break;
    case 'remove-saved':
      saved.delete(id); persist(); render(); notify('보관함에서 제거했습니다.'); break;
    case 'remove-history':
      listeningHistory = listeningHistory.filter(item=>item!==id); persist(); render(); notify('청취 기록을 삭제했습니다.'); break;
    case 'share-app': await shareLink('이청 Radio',new URL('./',location.href).href,'앱'); break;
    case 'share': await shareOnPost(id); break;
    case 'close': stopAudio(); break;
    case 'favorite':
      toggle(favorites,id); persist();
      refreshPlayLists();
      screen.querySelector(`[data-action=favorite][data-id="${id}"]`)?.focus({preventScroll:true});
      notify(favorites.has(id)?'즐겨찾기에 담았습니다.':'즐겨찾기에서 제거했습니다.');
      break;
    case 'save':
      toggle(saved,id); persist(); render();
      screen.querySelector('[data-action=save]')?.focus({preventScroll:true});
      notify(saved.has(id)?'보관함에 저장했습니다.':'보관함에서 제거했습니다.');
      break;
    case 'region': region=id; render(); break;
    case 'kind': kind=id; render(); break;
    case 'shelf': shelf=id; render(); break;
    case 'timer': {
      const minutes = Number(id);
      timerEnd = minutes ? Date.now()+minutes*60000 : 0;
      updateTimer();
      notify(minutes?`${minutes}분 뒤 재생을 멈춥니다.`:'취침 타이머를 껐습니다.');
      break;
    }
    case 'install':
      if (installEvent) {
        const prompt = installEvent;
        installEvent = undefined;
        try { await prompt.prompt(); }
        catch { location.hash = 'settings'; }
        finally { render(); }
      } else location.hash = 'settings';
      break;
  }
  if (['region','kind','shelf'].includes(action)) {
    [...screen.querySelectorAll(`[data-action="${action}"]`)].find(control=>control.dataset.id===id)?.focus({preventScroll:true});
  }
});
screen.addEventListener('input',event=>{
  if (event.target.matches('#radio-password, #radio-confirmation')) {
    const form = event.target.form;
    if (form.dataset.accountAction==='register') updatePasswordMatch(form);
    return;
  }
  if (event.target.id !== 'search') return;
  search = event.target.value;
  $('#stations').innerHTML = stationList();
});
screen.addEventListener('change',event=>{
  if (event.target.id !== 'continuous') return;
  continuous = event.target.checked;
  persist();
});
for (const element of [directAudio,meteredAudio]) {
  element.addEventListener('error',()=>{
    if (audio === element && active && playback !== '연결 중' && element.getAttribute('src')) fail(active,generation);
  });
  element.addEventListener('playing',()=>{
    if (audio === element && active && playback !== '연결 중') setPlayback(active.name ? '실시간 방송' : '오디오 재생 중');
  });
  element.addEventListener('waiting',()=>{
    if (audio === element) stopRadioLevels();
  });
  element.addEventListener('pause',()=>{
    if (audio === element && active && element.paused && playback !== '연결 중' && playback !== '재생 불가') setPlayback('일시정지');
  });
  element.addEventListener('ended',()=>{
    if (audio !== element) return;
    const tracks = content.filter(item=>item.type==='오디오');
    const next = tracks[tracks.indexOf(active)+1];
    if (continuous && tracks.includes(active) && next) playItem(next);
    else if (active) setPlayback('재생 종료');
  });
}
registerMediaControls();

function registerMediaControls() {
  const session = navigator.mediaSession;
  if (!session?.setActionHandler) return;
  const actions = {
    play: () => { if (active && audio.paused && playback !== '연결 중') playItem(active); },
    pause: () => { if (active && !audio.paused) audio.pause(); },
    stop: () => { if (active) stopAudio(); },
  };
  for (const [action,handler] of Object.entries(actions)) {
    try { session.setActionHandler(action,handler); }
    catch { /* Some browsers only support a subset of media actions. */ }
  }
}
let routePosition = history.state?.radioPosition ?? 0;
let lastRoutePosition = routePosition;
try { lastRoutePosition = Math.max(routePosition, Number(sessionStorage.getItem('radioLastRoute')) || 0); } catch {}
let swipeStart;

function rememberPosition(position) {
  routePosition = position;
  lastRoutePosition = position;
  try { history.replaceState({ ...history.state, radioPosition: position }, ''); } catch {}
  try { sessionStorage.setItem('radioLastRoute', String(position)); } catch {}
}

if (!Number.isInteger(history.state?.radioPosition)) rememberPosition(0);
try { history.scrollRestoration = 'manual'; } catch {}

const radioTools = document.createElement('nav');
radioTools.className = 'radio-tools';
radioTools.setAttribute('aria-label','화면 이동');
radioTools.innerHTML = '<button type="button" data-radio-back>← 뒤로</button><button type="button" data-radio-forward>앞으로 →</button><a href="https://icheong.com/" aria-label="이청닷컴 홈페이지로 가기">이청닷컴</a><a href="#home">라디오 홈</a>';
document.body.prepend(radioTools);
const radioBack = radioTools.querySelector('[data-radio-back]');
const radioForward = radioTools.querySelector('[data-radio-forward]');
function syncRadioTools() {
  radioBack.disabled = !(routePosition > 0);
  radioForward.disabled = !(routePosition < lastRoutePosition);
}
radioBack.addEventListener('click',()=>{ if (routePosition > 0) history.back(); });
radioForward.addEventListener('click',()=>{ if (routePosition < lastRoutePosition) history.forward(); });

window.addEventListener('hashchange',()=>{
  if (Number.isInteger(history.state?.radioPosition)) routePosition = history.state.radioPosition;
  else rememberPosition(routePosition + 1);
  syncRadioTools();
  render(true);
});
window.addEventListener('pageshow',syncRadioTools);
syncRadioTools();

$('.brand').addEventListener('click',event=>{
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (readRoute()[0] !== 'home') {
    try {
      history.pushState(null, '', '#home');
      rememberPosition(routePosition + 1);
    } catch {
      location.hash = 'home';
    }
  }
  window.scrollTo(0,0);
  location.reload();
});

screen.addEventListener('touchstart',event=>{
  swipeStart = undefined;
  if (event.touches.length !== 1 || event.target.closest('input, textarea, select, video, dialog, .swipe-row, [contenteditable]')) return;
  const touch = event.touches[0];
  // Leave the screen edges to the operating system's navigation gestures.
  if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
  swipeStart = { x:touch.clientX, y:touch.clientY };
},{passive:true});

screen.addEventListener('touchcancel',()=>{ swipeStart = undefined; },{passive:true});
screen.addEventListener('touchend',event=>{
  const start = swipeStart;
  swipeStart = undefined;
  if (!start || event.touches.length || event.changedTouches.length !== 1) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - start.x;
  const dy = touch.clientY - start.y;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
  // Same as 이청 Edu·Trip: finger left = previous screen, finger right = next screen.
  if (dx < 0 && routePosition > 0) history.back();
  if (dx > 0 && routePosition < lastRoutePosition) history.forward();
},{passive:true});

let deleteSwipe;
let openSwipeRow;
let suppressSwipeClick = false;
screen.addEventListener('dragstart',event=>{
  if (event.target.closest('.swipe-row')) event.preventDefault();
});
function revealSwipeRow(row,open) {
  if (openSwipeRow && openSwipeRow !== row) openSwipeRow.classList.remove('swipe-open');
  row.classList.toggle('swipe-open',open);
  openSwipeRow = open ? row : null;
}
screen.addEventListener('pointerdown',event=>{
  if (!event.isPrimary || event.button !== 0) return;
  suppressSwipeClick = false;
  const row = event.target.closest('.swipe-row');
  if (openSwipeRow && openSwipeRow !== row) revealSwipeRow(openSwipeRow,false);
  if (!row || event.target.closest('.swipe-action') || event.clientX < 24 || event.clientX > window.innerWidth - 24) return;
  deleteSwipe = {row,id:event.pointerId,x:event.clientX,y:event.clientY,dragging:false};
});
screen.addEventListener('pointermove',event=>{
  const swipe = deleteSwipe;
  if (!swipe || swipe.id !== event.pointerId) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  if (!swipe.dragging) {
    if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { deleteSwipe = undefined; return; }
    if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx > 0 && openSwipeRow !== swipe.row) { deleteSwipe = undefined; return; }
    swipe.dragging = true;
    swipe.row.setPointerCapture(event.pointerId);
    swipe.row.classList.add('swipe-dragging');
    swipe.width = swipe.row.querySelector('.swipe-action').offsetWidth;
    swipe.start = openSwipeRow === swipe.row ? -swipe.width : 0;
    if (openSwipeRow && openSwipeRow !== swipe.row) revealSwipeRow(openSwipeRow,false);
  }
  swipe.row.style.setProperty('--swipe-offset',Math.min(0,Math.max(-swipe.width,swipe.start+dx))+'px');
});
function finishDeleteSwipe(event) {
  const swipe = deleteSwipe;
  if (!swipe || swipe.id !== event.pointerId) return;
  deleteSwipe = undefined;
  if (!swipe.dragging) return;
  const wasOpen = openSwipeRow === swipe.row;
  const dx = event.clientX - swipe.x;
  const open = event.type === 'pointercancel' ? wasOpen : wasOpen ? dx < 24 : dx < -28;
  swipe.row.classList.remove('swipe-dragging');
  swipe.row.style.removeProperty('--swipe-offset');
  revealSwipeRow(swipe.row,open);
  suppressSwipeClick = event.type !== 'pointercancel';
}
screen.addEventListener('pointerup',finishDeleteSwipe);
screen.addEventListener('pointercancel',finishDeleteSwipe);
screen.addEventListener('click',event=>{
  if (!event.detail) return;
  const row = event.target.closest('.swipe-row');
  const close = !suppressSwipeClick && row && row === openSwipeRow && event.target.closest('.swipe-body');
  if (!suppressSwipeClick && !close) return;
  suppressSwipeClick = false;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (close) revealSwipeRow(row,false);
},{capture:true});
screen.addEventListener('keydown',event=>{
  if (event.key !== 'Escape' || !openSwipeRow) return;
  revealSwipeRow(openSwipeRow,false);
});

window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installEvent=event;
  if (currentRoute==='settings') render();
});
window.addEventListener('appinstalled',()=>{
  installEvent = undefined;
  installed = true;
  if (currentRoute === 'home' || currentRoute === 'settings') render();
});
document.addEventListener('visibilitychange',updateTimer);
setInterval(updateTimer,1000);
render();
loadOnPosts();
loadAccount();
loadHeroSettings();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});

function applyOnPost(post) {
  const original = initialContent.find(item=>item.id===post.id);
  const mediaBase = '/api/on/media/' + post.id + '/';
  const media = post.media ? mediaBase + post.media : original?.type===post.type ? original.src : undefined;
  const item = {
    ...original, ...post, ...(post.series ? {series:seriesName(post.series)} : {}), src:media, cover:original?.cover || 'type',
    photo:post.photo ? mediaBase + post.photo : undefined,
  };
  contentMap.set(item.id,item);
  if (item.type==='오디오') playMap.set(item.id,item);
  else playMap.delete(item.id);
  const oldIndex = content.findIndex(entry=>entry.id===item.id);
  if (oldIndex >= 0) content.splice(oldIndex,1);
  content.push(item);
}

function sortOnPosts() {
  content.sort((a,b)=>(b.publishedAt ?? 0)-(a.publishedAt ?? 0) || a.id.localeCompare(b.id));
}

async function loadOnPosts() {
  const request = ++onPostsRequest;
  try {
    const response = await fetch('/api/on/posts?mode=owner', {cache:'no-store'});
    if (!response.ok) throw new Error();
    const {items,canEdit,hiddenIds=[],trash=[]} = await response.json();
    if (request !== onPostsRequest) return false;
    hiddenOnPosts = new Set(hiddenIds);
    onTrash = trash;
    contentMap.clear();
    for (const id of playMap.keys()) if (!stationMap.has(id)) playMap.delete(id);
    content.splice(0,content.length,...initialContent.filter(item=>!hiddenOnPosts.has(item.id)));
    for (const item of content) {
      contentMap.set(item.id,item);
      if (item.type==='오디오') playMap.set(item.id,item);
    }
    items.forEach(applyOnPost);
    sortOnPosts();
    const accessChanged = canEditOn !== (canEdit === true);
    canEditOn = canEdit === true;
    const [,onRoute] = readRoute();
    const editorOpen = currentRoute === 'on' && ['new','edit'].includes(onRoute) && $('#on-editor');
    if ((!editorOpen && ['home','on','library'].includes(currentRoute)) || (currentRoute === 'settings' && accessChanged)) render(accessChanged);
    if (currentRoute === 'radio' && accessChanged) $('#radio-dial').innerHTML = radioDial();
    return true;
  } catch {
    if (request === onPostsRequest && accountStatus?.role === 'owner') notify('이청 ON을 불러오지 못했습니다. 앱을 다시 열어 주세요.');
    return false;
  }
}

function onEditor(item, composer, section, sectionId) {
  const type = item?.type || composer?.type || '글';
  const needsMedia = type === '영상' || type === '오디오';
  const mediaAccept = type === '영상' ? 'video/mp4,video/quicktime,video/webm' : 'audio/*,.m4a';
  return page(item ? '콘텐츠 수정' : composer?.label || '새 글·미디어 올리기','',`
    <form class="on-editor" id="on-editor" data-item="${item?.id || ''}">
      <input type="hidden" name="revision" value="${item?.revision || ''}">
      ${section ? `<input type="hidden" name="cornerId" value="${sectionId}">` : ''}
      ${composer ? `<input type="hidden" name="type" value="${type}">` : `<label>분류<select name="type">${types.slice(1).map(option=>`<option${option===type?' selected':''}>${option}</option>`).join('')}</select></label>`}
      <label>제목<input name="title" maxlength="100" required value="${escapeHtml(item?.title)}"></label>
      <label>코너 이름<input name="series" maxlength="40" placeholder="오늘의 이청" value="${escapeHtml(section?.series || item?.series)}"${section ? ' readonly' : ''}></label>
      <label>짧은 소개<input name="description" maxlength="160" value="${escapeHtml(item?.description)}"></label>
      ${!composer || needsMedia ? `<label>${composer ? type + ' 파일 선택' : '동영상 또는 오디오'} <span class="meta">30MB 이하</span>
        <input type="file" name="media" accept="${composer ? mediaAccept : 'video/mp4,video/quicktime,video/webm,audio/*,.m4a'}"></label>` : ''}
      ${composer && needsMedia ? `<div class="capture-panel" data-capture-type="${type}">
        <div class="on-actions">
          ${type === '영상' ? '<button class="secondary" type="button" data-capture="camera">영상 촬영</button>' :
          `<button class="record-control" type="button" data-capture="record" aria-label="녹음 시작"><span aria-hidden="true"></span></button>`}
          <button class="secondary" type="button" data-capture="clear" hidden>첨부 취소</button>
        </div>
        ${type === '오디오' ? `<dialog class="record-sheet" aria-labelledby="record-heading">
          <h2 id="record-heading">녹음 중</h2>
          <p class="record-time" data-record-time>00:00.00</p>
          <canvas class="record-wave" width="480" height="80" aria-hidden="true"></canvas>
          <button class="record-control record-stop" type="button" data-capture="stop" aria-label="녹음 끝내기"><span aria-hidden="true"></span></button>
        </dialog>` : ''}
        <input type="file" id="on-capture-file" accept="${type === '영상' ? 'video/*' : 'audio/*'}" capture="${type === '영상' ? 'environment' : 'user'}" hidden>
        <p class="meta" data-capture-status role="status"></p>
        <${type === '영상' ? 'video' : 'audio'} data-capture-preview controls playsinline hidden></${type === '영상' ? 'video' : 'audio'}>
        </div>` : ''}
      <label>${composer ? type === '사진' ? '사진 파일' : '사진 또는 표지 (선택)' : '사진 또는 표지'} <span class="meta">JPG, PNG, WebP, GIF · 8MB 이하</span>
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif"${composer && type === '사진' ? ' required' : ''}></label>
      <label>${composer && type !== '글' ? '함께 올릴 글 (선택)' : '본문'}<textarea name="body" rows="8" maxlength="20000"${composer && type === '글' ? ' required' : ''}>${escapeHtml(item?.body)}</textarea></label>
      <input type="hidden" name="hideLinkPreview" value="${escapeHtml(item?.linkPreviewHidden)}">
      <div id="on-link-preview"></div>
      ${item ? '<p class="meta">새 파일을 고르지 않으면 같은 분류의 기존 첨부 파일을 사용합니다.</p>' : ''}
      <p class="on-editor-status" role="status"></p>
      <div class="on-actions"><button class="primary" type="submit">${item?'수정 저장':'올리기'}</button><a class="secondary" href="#on${item?'/'+item.id:sectionId?'/'+sectionId:''}">취소</a></div>
    </form>`);
}

function releaseCapture() {
  const activeRecording = recording;
  recording = null;
  activeRecording?.cleanup?.();
  if (activeRecording?.recorder?.state === 'recording') activeRecording.recorder.stop();
  activeRecording?.stream?.getTracks().forEach(track => track.stop());
  if (captureUrl) URL.revokeObjectURL(captureUrl);
  captureUrl = '';
  capturedFile = null;
}

function setCaptureFile(panel,file,recorded=false) {
  const status = panel.querySelector('[data-capture-status]');
  if (file && (!file.size || file.size > captureLimit)) {
    status.textContent = file.size ? '첨부하려면 30MB 이하로 줄여 주세요.' : '파일이 비어 있습니다. 다시 시도해 주세요.';
    return false;
  }
  if (captureUrl) URL.revokeObjectURL(captureUrl);
  capturedFile = recorded ? file : null;
  captureUrl = file ? URL.createObjectURL(file) : '';
  const preview = panel.querySelector('[data-capture-preview]');
  preview.pause();
  if (file) preview.src = captureUrl;
  else preview.removeAttribute('src');
  preview.hidden = !file;
  panel.querySelector('[data-capture=clear]').hidden = !file;
  status.textContent = file ? '첨부했습니다. 여기서 재생해 볼 수 있습니다.' : '';
  return true;
}

async function recordOnAudio(panel) {
  if (recording) return;
  const fallback = panel.querySelector('#on-capture-file');
  const formats = { 'audio/mp4':'m4a', 'audio/webm;codecs=opus':'webm', 'audio/ogg;codecs=opus':'ogg' };
  const mime = Object.keys(formats).find(type=>globalThis.MediaRecorder?.isTypeSupported?.(type));
  if (!navigator.mediaDevices?.getUserMedia || !mime) {
    fallback.click();
    return;
  }
  const status = panel.querySelector('[data-capture-status]');
  const start = panel.querySelector('[data-capture=record]');
  const stop = panel.querySelector('[data-capture=stop]');
  const sheet = panel.querySelector('.record-sheet');
  const submit = panel.closest('form').querySelector('button[type=submit]');
  const capture = {};
  let soundContext;
  let animation;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context) {
      soundContext = new Context();
      soundContext.resume().catch(()=>{});
    }
  } catch { /* Recording works independently of the waveform. */ }
  const onCancel = event => { event.preventDefault(); stop.click(); };
  capture.cleanup = () => {
    cancelAnimationFrame(animation);
    sheet.removeEventListener('cancel',onCancel);
    if (sheet.open) sheet.close();
    if (soundContext && soundContext.state !== 'closed') soundContext.close().catch(()=>{});
  };
  recording = capture;
  start.disabled = submit.disabled = true;
  status.textContent = '마이크 권한을 확인하고 있습니다.';
  const finish = () => {
    capture.stream?.getTracks().forEach(track=>track.stop());
    if (recording !== capture) return false;
    capture.cleanup();
    recording = null;
    start.disabled = submit.disabled = false;
    start.focus({preventScroll:true});
    return true;
  };
  try {
    capture.stream = await navigator.mediaDevices.getUserMedia({audio:true});
    if (recording !== capture || !panel.isConnected) { finish(); return; }
    const recorder = new MediaRecorder(capture.stream,{mimeType:mime});
    capture.recorder = recorder;
    const chunks = [];
    let size = 0;
    recorder.addEventListener('dataavailable',event=>{
      if (event.data.size) chunks.push(event.data);
      size += event.data.size;
      if (size >= captureLimit && recorder.state === 'recording') recorder.stop();
    });
    recorder.addEventListener('stop',()=>{
      if (!finish()) return;
      const file = new File(chunks,'cheongla-recording.'+formats[mime],{type:mime.split(';')[0]});
      if (setCaptureFile(panel,file,true)) panel.closest('form').elements.media.value = '';
    });
    recorder.addEventListener('error',()=>{
      if (finish()) status.textContent = '녹음을 마치지 못했습니다. 다시 녹음하거나 파일을 선택해 주세요.';
    });
    stopAudio();
    recorder.start(1000);
    const started = performance.now();
    sheet.addEventListener('cancel',onCancel);
    sheet.showModal();
    stop.focus();
    const time = sheet.querySelector('[data-record-time]');
    const waveform = sheet.querySelector('canvas');
    const drawing = waveform.getContext('2d');
    let analyser;
    if (soundContext) {
      try {
        analyser = soundContext.createAnalyser();
        soundContext.createMediaStreamSource(capture.stream).connect(analyser);
      } catch { analyser = undefined; }
    }
    const samples = new Uint8Array(analyser?.fftSize || 0);
    function draw() {
      const elapsed = Math.floor((performance.now()-started)/10);
      const pad = value => String(value).padStart(2,'0');
      time.textContent = `${pad(Math.floor(elapsed/6000))}:${pad(Math.floor(elapsed/100)%60)}.${pad(elapsed%100)}`;
      if (drawing) {
        analyser?.getByteTimeDomainData(samples);
        drawing.clearRect(0,0,waveform.width,waveform.height);
        drawing.fillStyle = '#d33243';
        for (let i=0;i<60;i++) {
          const level = samples.length ? Math.abs(samples[Math.floor(i*samples.length/60)]-128) : 0;
          const height = Math.min(74,2+level);
          drawing.fillRect(i*8,(waveform.height-height)/2,2,height);
        }
      }
      animation = requestAnimationFrame(draw);
    }
    draw();
    status.textContent = '녹음 중입니다.';
  } catch {
    if (capture.recorder?.state === 'recording') capture.recorder.stop();
    if (finish()) status.textContent = '마이크를 사용할 수 없습니다. 권한을 확인하거나 파일을 선택해 주세요.';
  }
}

screen.addEventListener('click',event=>{
  const button = event.target.closest('[data-capture]');
  if (!button) return;
  const panel = button.closest('[data-capture-type]');
  switch (button.dataset.capture) {
    case 'camera': panel.querySelector('#on-capture-file').click(); break;
    case 'record': recordOnAudio(panel); break;
    case 'stop': if (recording?.recorder?.state === 'recording') recording.recorder.stop(); break;
    case 'clear':
      panel.closest('form').elements.media.value = '';
      panel.querySelector('#on-capture-file').value = '';
      setCaptureFile(panel,null);
      break;
  }
});

screen.addEventListener('change',event=>{
  const form = event.target.form;
  const panel = form?.querySelector('[data-capture-type]');
  if (!panel) return;
  if (event.target.id === 'on-capture-file') {
    const file = event.target.files[0];
    if (file && setCaptureFile(panel,file,true)) form.elements.media.value = '';
    event.target.value = '';
  } else if (event.target === form.elements.media) {
    const file = event.target.files[0];
    if (file && !setCaptureFile(panel,file)) event.target.value = '';
  }
});
window.addEventListener('pagehide',()=> {
  if (recording?.recorder?.state === 'recording') recording.recorder.stop();
});

screen.addEventListener('error',event=>{
  if (event.target.matches?.('.post-link-preview img')) event.target.hidden = true;
},true);

function updateEditorLinkPreview(form) {
  const url = postLinks(form.elements.body.value)[0]?.url;
  const hidden = form.elements.hideLinkPreview;
  const preview = form.querySelector('#on-link-preview');
  const previous = editorLinkStates.get(form);
  if (previous && previous.url === url?.href && previous.hidden === hidden.value) return;
  if (hidden.value && hidden.value !== url?.href) hidden.value = '';
  if (previous) clearTimeout(previous.timer);
  const state = {url:url?.href,hidden:hidden.value};
  editorLinkStates.set(form,state);
  const stored = contentMap.get(form.dataset.item)?.linkPreview;
  preview.innerHTML = hidden.value ? '' : postPreviewCard(url,stored,true);
  if (!url || hidden.value || (stored?.url === url.href && stored.image)) return;
  state.timer = setTimeout(async ()=>{
    if (!form.isConnected || editorLinkStates.get(form) !== state) return;
    try {
      const response = await fetch('/api/on/link-preview',{
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({link:url.href}),
      });
      if (!response.ok) return;
      const metadata = await response.json();
      if (!form.isConnected || editorLinkStates.get(form) !== state) return;
      const image = metadata.image || youtubePostThumbnail(url);
      if (image && preview.querySelector('img')?.src === image) {
        if (metadata.title) preview.querySelector('strong').textContent = metadata.title;
      } else preview.innerHTML = postPreviewCard(url,metadata,true);
    } catch { /* The linked address and any available thumbnail remain usable. */ }
  },350);
}

screen.addEventListener('input',event=>{
  if (event.target.name === 'body' && event.target.form?.id === 'on-editor') updateEditorLinkPreview(event.target.form);
});

screen.addEventListener('click',event=>{
  const button = event.target.closest('[data-remove-link-preview]');
  const form = button?.form;
  const state = form && editorLinkStates.get(form);
  if (!state?.url) return;
  form.elements.hideLinkPreview.value = state.url;
  updateEditorLinkPreview(form);
  form.elements.body.focus();
});

screen.addEventListener('submit',async event=>{
  const form = event.target;
  if (form.id === 'radio-withdrawal') {
    event.preventDefault();
    await withdrawRadioAccount(form);
    return;
  }
  if (form.id === 'radio-account') {
    event.preventDefault();
    await saveRadioAccount(form);
    return;
  }
  if (form.id !== 'on-editor') return;
  event.preventDefault();
  const status = form.querySelector('.on-editor-status');
  const button = form.querySelector('button[type=submit]');
  if (button.disabled || recording) return;
  const id = form.dataset.item;
  const data = new FormData(form);
  if (capturedFile) data.set('media',capturedFile);
  if (form.querySelector('[data-capture-type]') && !data.get('media')?.size) {
    status.textContent = '먼저 촬영하거나 녹음한 파일을 첨부해 주세요.';
    return;
  }
  button.disabled = true;
  status.textContent = '저장하고 있습니다…';
  try {
    const response = await fetch('/api/on/posts' + (id?'/'+id:''), {
      method:'POST', body:data,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    onPostsRequest++;
    applyOnPost(result);
    sortOnPosts();
    kind = '전체';
    if (form.isConnected) location.hash = 'on/' + result.id;
    notify(id?'수정한 내용을 저장했습니다.':'이청 ON에 올렸습니다.');
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? '저장하지 못했습니다. 앱을 다시 열어 주세요.' :
      error.message === 'Failed to fetch' || error.message === 'Load failed' ? '연결을 확인한 뒤 다시 시도해 주세요.' : error.message;
  } finally {
    button.disabled = false;
  }
});

async function shareOnPost(id) {
  const item = contentMap.get(id);
  if (item) await shareLink(item.title,new URL('./#on/' + item.id,location.href).href,'글');
}

async function shareLink(title,url,label) {
  if (navigator.share) {
    try {
      await navigator.share({title,url});
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    notify(label + ' 링크를 복사했습니다.');
  } catch {
    window.prompt(label + ' 링크를 복사해 주세요.',url);
  }
}


function passwordField(name,label,autocomplete,description='') {
  const id = 'radio-' + name;
  return `<div class="password-field"><label for="${id}">${label}</label><div class="password-control">
    <input id="${id}" name="${name}" type="password" minlength="6" maxlength="128" autocomplete="${autocomplete}"${description ? ` aria-describedby="${description}"` : ''} required>
    <button type="button" class="secondary" data-action="password-visibility" aria-controls="${id}" aria-label="${label} 보기">보기</button>
    </div></div>`;
}

function togglePasswordVisibility(button) {
  const input = document.getElementById(button.getAttribute('aria-controls'));
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  const label = input.labels[0].textContent;
  button.textContent = show ? '숨기기' : '보기';
  button.setAttribute('aria-label', label + ' ' + button.textContent);
}

function updatePasswordMatch(form) {
  const {password,confirmation} = form.elements;
  const feedback = form.querySelector('#radio-password-match');
  const hasConfirmation = confirmation.value.length > 0;
  const matches = password.value === confirmation.value;
  confirmation.setAttribute('aria-invalid', String(hasConfirmation && !matches));
  feedback.dataset.match = hasConfirmation ? matches ? 'yes' : 'no' : '';
  feedback.textContent = hasConfirmation ? matches ? '비밀번호가 일치합니다.' : '비밀번호가 일치하지 않습니다.' : '';
  return matches;
}

function accountPanel() {
  const isOwner = accountStatus?.role === 'owner';
  const ownerEnrollment = setupOwner && accountStatus?.needsSetup;
  const title = isOwner || ownerEnrollment ? '원장 계정' : '회원 계정';
  let body;
  if (accountFailed) {
    body = '<p class="meta">계정 정보를 불러오지 못했습니다.</p><button type="button" class="secondary" data-action="account-retry">다시 시도</button>';
  } else if (!accountStatus) {
    body = '<p class="meta" role="status">계정 정보를 확인하고 있습니다.</p>';
  } else if (accountStatus.account) {
    const {name,username} = accountStatus.account;
    body = `<p><strong>${escapeHtml(name)}</strong> · ${escapeHtml(username)}</p>
      ${!isOwner ? '<p class="meta">회원 권한 · 읽기 및 듣기</p>' : ''}
      <div class="on-actions">${canEditOn ? '<a class="primary" href="#on">이청 ON 관리</a>' : ''}<button type="button" class="secondary" data-action="account-logout">로그아웃</button>
      ${isOwner || showingWithdrawal ? '' : '<button type="button" class="secondary" data-action="account-withdraw">회원 탈퇴</button>'}</div>`;
    if (!isOwner && showingWithdrawal) {
      body += `<form id="radio-withdrawal" class="on-editor">
        <h2>회원 탈퇴</h2>
        <p class="meta">탈퇴하면 회원 계정을 복원할 수 없고, 다른 기기의 로그인도 해제됩니다.</p>
        <label>비밀번호 확인<input type="password" name="password" minlength="6" maxlength="128" autocomplete="current-password" required></label>
        <p class="on-editor-status" role="status"></p>
        <div class="on-actions"><button class="primary" type="submit">탈퇴하기</button><button class="secondary" type="button" data-action="account-withdraw-cancel">취소</button></div>
      </form>`;
    }
  } else {
    const register = accountAction === 'register';
    const signupButton = '<button type="button" class="secondary" data-action="account-mode" data-id="register">계정 만들기</button>';
    const tabs = '<div class="on-actions"><button type="button" class="secondary" data-action="account-mode" data-id="login">로그인</button>' + signupButton + '</div>';
    const form = `<form id="radio-account" class="on-editor" data-account-action="${register?'register':'login'}">
      ${register && ownerEnrollment && accountStatus.setupCodeRequired ? '<label>원장 등록 코드<input name="setupCode" type="text" autocapitalize="none" spellcheck="false" autocomplete="off" maxlength="128" required></label>' : ''}
      ${register ? '<label>표시 이름<input name="name" maxlength="30" required autocomplete="nickname"></label>' : ''}
      <label>이메일 또는 휴대전화<input name="username" type="text" autocapitalize="none" spellcheck="false" autocomplete="username" maxlength="254" required placeholder="name@example.com 또는 010-1234-5678"></label>
      ${passwordField('password','비밀번호',register?'new-password':'current-password',register?'radio-password-length':'')}
      ${register ? passwordField('confirmation','비밀번호 확인','new-password','radio-password-match') + '<p class="meta" id="radio-password-length">비밀번호는 6자 이상 입력해 주세요.</p><p class="meta password-match" id="radio-password-match" aria-live="polite"></p>' : ''}
      <p class="on-editor-status" role="status"></p>
      <div class="on-actions"><button class="primary" type="submit">${register?'계정 만들기':'로그인'}</button></div>
    </form>`;
    body = tabs + (register && ownerEnrollment && !accountStatus.canSetUpOwner
      ? '<p class="meta">원장 등록이 아직 준비되지 않았습니다. 관리자에게 문의해 주세요.</p>'
      : form);
  }
  return `<div class="setting radio-accounts"><h2>${title}</h2>${body}</div>`;
}

async function requestRadioAccount(action,data) {
  const response = await fetch('/api/account/' + action, data
    ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}
    : {cache:'no-store'});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function loadAccount() {
  try {
    accountStatus = await requestRadioAccount('status');
    if (setupOwner && !accountStatus.needsSetup) accountAction = 'login';
    accountFailed = false;
  } catch {
    accountFailed = true;
  }
  if (currentRoute==='settings') render();
}

async function saveRadioAccount(form) {
  const button = form.querySelector('button[type=submit]');
  if (button.disabled) return;
  const status = form.querySelector('[role=status]');
  const data = Object.fromEntries(new FormData(form));
  const action = form.dataset.accountAction;
  if (action==='register' && !updatePasswordMatch(form)) {
    form.elements.confirmation.focus();
    return;
  }
  delete data.confirmation;
  if (action === 'register' && setupOwner && accountStatus?.canSetUpOwner) data.ownerSetup = true;
  button.disabled = true;
  status.textContent = '처리 중입니다…';
  try {
    const result = await requestRadioAccount(action,data);
    accountStatus = {...accountStatus,...result,needsSetup:false};
    if (result.role === 'owner') {
      history.replaceState(history.state,'','/');
      render(true);
      await loadOnPosts();
    } else render();
    notify(action==='register'?'계정을 만들었습니다.':'로그인했습니다.');
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? '잠시 뒤 다시 시도해 주세요.' : error.message;
  } finally {
    button.disabled = false;
  }
}

async function logoutRadioAccount(button) {
  button.disabled = true;
  try {
    const result = await requestRadioAccount('logout',{});
    accountStatus = {...accountStatus,...result};
    accountAction = 'login';
    showingWithdrawal = false;
    canEditOn = false;
    onPostsRequest++;
    onTrash = [];
    render();
    notify('로그아웃했습니다.');
  } catch {
    notify('로그아웃하지 못했습니다. 다시 시도해 주세요.');
  } finally {
    button.disabled = false;
  }
}

function renderOnTrash() {
  const rows = onTrash.map(item => swipeDelete(`<article class="setting on-trash-item">
    <label class="pick"><input type="checkbox" data-pick="${item.id}"> <h2>${escapeHtml(item.title || '삭제 중인 글')}</h2></label>
    <div class="on-actions">
      ${item.purged ? '' : `<button type="button" class="primary" data-action="post-restore" data-id="${item.id}">복원</button>`}
      <button type="button" class="secondary post-purge" data-action="post-purge" data-id="${item.id}">${item.purged?'삭제 다시 시도':'영구삭제'}</button>
    </div></article>`,item.id,'post-purge',item.purged?'삭제 다시 시도':'영구삭제')).join('');
  return page('이청 ON 휴지통','휴지통에 있는 글은 공개 앱에 표시되지 않습니다.',
    '<a class="secondary" href="#on">← 이청 ON 관리</a>' + (rows ? `<div class="on-actions bulk-bar"><label class="pick"><input type="checkbox" data-pick-all> 모두 선택</label><button class="primary" type="button" data-action="bulk-restore">선택 복원</button><button class="secondary" type="button" data-action="bulk-purge">선택 영구삭제</button><button class="secondary" type="button" data-action="bulk-empty">휴지통 비우기</button></div>` + rows : '<p class="empty">휴지통이 비어 있습니다.</p>'));
}

async function bulkOnStatus(button,action,all=false) {
  if (!canEditOn || button.disabled) return;
  const boxes = [...screen.querySelectorAll('input[data-pick]')].filter(box=>all || box.checked);
  const ids = [...new Set(boxes.map(box=>box.dataset.pick))];
  if (!ids.length) { notify('먼저 항목을 선택해 주세요.'); return; }
  const label = {trash:'휴지통으로 옮길까요?',restore:'복원할까요?',purge:'영구삭제할까요? 복원할 수 없습니다.'}[action];
  if (!window.confirm(`${ids.length}개 항목을 ${label}`)) return;
  button.disabled = true;
  let failed = 0;
  for (const id of ids) {
    const body = new FormData();
    body.set('action',action);
    try {
      const response = await fetch('/api/on/posts/' + id + '/status',{method:'POST',body});
      if (!response.ok) failed++;
      else if (active?.id===id && action!=='restore') stopAudio();
    } catch { failed++; }
  }
  await loadOnPosts();
  button.disabled = false;
  notify(failed ? `${ids.length - failed}개 처리, ${failed}개는 실패했습니다.` : `${ids.length}개 항목을 처리했습니다.`);
}
async function heroSaveSettings(button) {
  if (!shelfOwner() || !heroDraft) return;
  button.disabled = true;
  try {
    const response = await fetch('/api/shelf/hero-settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(heroDraft)});
    const result = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(result.error || '저장하지 못했습니다.');
    heroSettings = {...heroDefault,...result};
    heroDraft = null;
    render();
    notify('사진 위치를 저장했습니다.');
  } catch (error) { notify(error.message); button.disabled = false; }
}
screen.addEventListener('input',event=>{
  const range = event.target.closest?.('input[data-hero-range]');
  if (!range || !heroDraft) return;
  heroDraft[range.dataset.heroRange] = Number(range.value);
  const photo = screen.querySelector('.lounge-photo');
  if (photo) photo.style.cssText = heroStyle(heroDraft);
});
async function heroUpdate(file) {
  if (!shelfOwner()) return;
  if (!file && !window.confirm('대표 사진을 기본 사진으로 되돌릴까요?')) return;
  try {
    const response = await fetch('/api/shelf/hero',file ? {method:'POST',headers:{'Content-Type':file.type},body:file} : {method:'DELETE'});
    const result = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(result.error || '사진을 바꾸지 못했습니다.');
    heroVersion = Date.now();
    if (file) { heroSettings = {...heroDefault}; heroDraft = {...heroDefault}; } else heroSettings = {...heroDefault};
    render();
    notify(file ? '대표 사진을 바꿨습니다.' : '기본 사진으로 되돌렸습니다.');
  } catch (error) { notify(error.message); }
}
screen.addEventListener('change',event=>{
  const all = event.target.closest?.('input[data-pick-all]');
  if (all) { for (const box of screen.querySelectorAll('input[data-pick]')) box.checked = all.checked; return; }
  const hero = event.target.closest?.('input[data-hero-file]');
  if (hero?.files?.[0]) { heroUpdate(hero.files[0]); hero.value = ''; }
});

async function updateOnPostStatus(button,id,action) {
  if (!canEditOn || button.disabled) return;
  if (action==='purge' && !window.confirm('이 글과 첨부 파일을 영구삭제할까요? 복원할 수 없습니다.')) return;
  const body = new FormData();
  body.set('action',action);
  const row = button.closest('.swipe-row');
  const controls = row?.querySelectorAll('button') || [button];
  for (const control of controls) control.disabled = true;
  try {
    const response = await fetch('/api/on/posts/' + id + '/status',{method:'POST',body});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (active?.id===id && action!=='restore') stopAudio();
    if (!await loadOnPosts()) return;
    if (action==='trash' && !row) location.hash = 'on/trash';
    notify({trash:'휴지통으로 옮겼습니다.',restore:'글을 복원했습니다.',purge:'영구삭제했습니다.'}[action]);
  } catch (error) {
    await loadOnPosts();
    notify(error instanceof SyntaxError ? '글 상태를 변경하지 못했습니다.' : error.message);
  } finally {
    for (const control of controls) control.disabled = false;
  }
}

async function withdrawRadioAccount(form) {
  if (accountStatus?.role !== 'member') return;
  const button = form.querySelector('button[type=submit]');
  const status = form.querySelector('[role=status]');
  if (button.disabled || !window.confirm('회원 계정을 삭제할까요? 탈퇴한 계정은 복원할 수 없습니다.')) return;
  const password = new FormData(form).get('password');
  button.disabled = true;
  status.textContent = '처리 중입니다…';
  try {
    const result = await requestRadioAccount('withdraw',{password});
    accountStatus = {...accountStatus,...result};
    accountAction = 'login';
    showingWithdrawal = false;
    render();
    notify('회원 탈퇴가 완료됐습니다.');
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? '탈퇴를 처리하지 못했습니다. 다시 시도해 주세요.' : error.message;
  } finally {
    button.disabled = false;
  }
}
