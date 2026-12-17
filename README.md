# 이청 Radio (구 청라 RADIO)

이청닷컴의 문화·콘텐츠 갈래인 독립형 라디오 PWA. 서비스에 필요한 파일은 모두 `dist/`에 있다.

- 개발 미리보기는 `sites-preview start`로 실행한다. 일반 정적 서버에서도 동작한다. PWA 설치와 서비스워커에는 HTTPS 또는 localhost가 필요하다.
- 방송국과 청라 ON 편성은 `dist/catalog.js`에서 관리한다. 청라 ON 오디오·영상은 `dist/media/`에 넣고 해당 항목의 `src`를 지정한다. 같은 시리즈 이름으로 새 콘텐츠를 추가할 수 있다.
- 외부 HLS는 Safari의 네이티브 HLS, 지원 브라우저의 hls.js 순으로 재생한다. 연결 실패 시 방송국 공식 플레이어를 제공한다.
- ‘청라 안내’는 학원의 공개 안내 페이지로 연결된다. 학원 앱의 계정이나 API와 연결되어 있지 않다.
- 보관함 및 청취 기록은 브라우저의 로컬 스토리지에 저장한다. 취침 타이머는 활성 세션에서 동작한다. 모바일에서 운영체제가 브라우저를 중단하면 화면 복귀 시 만료를 검사한다.
- 배포 시 캐시 대상 파일을 변경했다면 `dist/sw.js`의 캐시 버전을 올린다.

## 소스 인계 (운영 v63)

- 기준 커밋: `5e4f493243077959a395b61b140d1ad1c0d20bf1`
- 정적 화면: Node 패키지 설치 불필요. `python3 -m http.server 8000 --directory dist`를 실행합니다.
- Worker 빌드: Node.js 22 이상에서 `node worker/build.mjs`. 산출물은 `dist/server/index.js`입니다. 정적 미리보기에서 Worker API는 실행되지 않습니다.
- 방송 편성·스트리밍 주소는 `dist/catalog.js`, 방송 중계와 날씨 처리는 `worker/`에 있습니다. 운영 데이터, 키, 기존 호스팅 연결 파일은 포함하지 않았습니다.
- 호스팅 이전은 별도 작업입니다. 이 ZIP은 기존 운영 주소의 배포를 변경하지 않습니다.

## 2026-12-15 정리 (Claude)

- 이름을 '청라 RADIO'에서 '이청 Radio'로 변경(제목, 상단, 라디오 패널, 매니페스트, 공유 문구, 오프닝 콘텐츠).
- 상단에 이청 공통 이동 줄 추가: ← 뒤로 · 앞으로 → · 이청닷컴(https://icheong.com/) · 라디오 홈. 이전/다음 화면이 없으면 흐리게 표시.
- 화면 밀기 방향을 이청 Edu·Trip과 통일: 손가락 왼쪽 = 이전 화면, 오른쪽 = 다음 화면.
- 편성 예시 시리즈 '청재의 서재'를 '이청의 서재'로 변경. 이미 저장된 글의 시리즈 이름('청라 RADIO', '청재의 서재')은 화면에서 새 이름으로 보여 주고, 서버는 두 이름을 모두 오프닝 코너로 인정한다.
- 리소스 버전: app 69, catalog 66, style 27, manifest 27, 서비스워커 캐시 cheongla-radio-v69 (기존 캐시 정리를 위해 접두어는 유지).
- 2026-12-15: 메뉴·안내 문구의 '청라 ON'을 '이청 ON'으로 변경 (app 70, catalog 67, 캐시 cheongla-radio-v70).
- 2026-12-15: 코너 '오늘의 청라'를 '오늘의 이청'으로 변경. 이미 저장된 글의 옛 이름은 화면에서 새 이름으로 보이고, 서버는 두 이름을 모두 영상 코너로 인정한다 (app 71, catalog 68, 캐시 v71).
- 2026-12-17: 이청의 서재 원장 글쓰기·수정·삭제(사진 포함) 추가. 쓰기 API는 원장 세션·같은 출처만 허용 (app 73, 캐시 v73). 원장 계정 accounts/owner를 기존 회원 계정(같은 이메일·비밀번호)에서 만듦.
- 운영은 아직 ChatGPT Sites. 이 저장소의 변경은 호스팅을 옮기기 전까지 운영 주소에 반영되지 않는다.
- 청재의 서재 실제 글(이청지단상 등)은 청재영어 앱의 운영 DB(D1)에 있어 이 저장소에 없다. 자료를 받아야 옮길 수 있다.

## Cloudflare 운영 (2026-12-15 이전)

- 운영 주소: https://icheong-radio.icheong.workers.dev (Cloudflare Workers, 원장 계정 Logincj@daum.net's Account)
- 저장 공간: R2 버킷 `icheong-radio` → Worker 바인딩 `BUCKET` (원장·회원 계정, 청라 ON 글·사진·영상)
- 배포: `node worker/build.mjs` 후 `npx wrangler deploy` (설정 `wrangler.toml`). 화면을 바꿨으면 `dist/sw.js` 캐시 버전도 올린다.
- 원장 등록: ChatGPT 로그인을 쓸 수 없어 Worker 비밀값 `OWNER_SETUP_CODE`(1회용 원장 등록 코드)로 처음 한 번 등록한다. 원장 계정이 생기면 코드는 더 쓰이지 않는다. 값은 저장소에 넣지 않는다.
- `oai-authenticated-*` 헤더는 누구나 보낼 수 있으므로 `TRUST_PLATFORM_HEADERS=1`일 때만 믿는다(ChatGPT Sites 전용). Cloudflare 운영에는 설정하지 않는다.
- ChatGPT Sites의 기존 계정·글·사진은 옮기지 않았다(인계 zip에 없음). 새 운영에서 원장 계정을 다시 만든다.
