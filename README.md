# 덱코랜드

내 덱코가 살 집을 정하고, 밖으로 나와 섬을 걸으며 마을을 가꾸는 2D 생활 게임입니다. 혼자 사는 섬에는 네 친구가, 공유 마을에는 초대로 입주한 동료들이 삽니다. 자리를 비운 사이에도 집과 함께 가꾼 땅은 남습니다.

- [게임 설계](docs/GAME-DESIGN.md) · [조작과 화면](docs/GAME-UX.md) · [공유 마을과 복귀](docs/MULTIPLAYER.md)
- [인수 시점의 기준선](docs/BASELINE.md): 구현과 제안의 구분, 주요 변경 이력, 같은 장면을 다시 보는 조건
- [개발 지침](AGENTS.md) · [데스크톱](docs/DESKTOP.md) · [iOS](docs/IOS-RELEASE.md)

## 실행과 관찰

저장소 루트에서 `.bun-version`의 Bun과 `.nvmrc`의 Node를 사용합니다. 예를 들어 nvm은 `nvm install && nvm use`로 맞춥니다. 로컬 셸이 자동으로 전환되지는 않습니다. `bun -v`, `node -v`를 각각 확인하세요. Wrangler·Playwright·Capacitor CLI는 Node에서 실행합니다(`bunx`, `bun --bun` 아님). [의존성 선택 이력](docs/DEPENDENCIES.md)

```sh
bun install --frozen-lockfile
bun run dev
```

Wrangler의 `Ready`가 뜨면 [localhost:8787](http://localhost:8787/)을 엽니다. 운영 계정이나 OAuth 키는 필요 없습니다. 클라이언트·공통 코드·맵은 변경 시 다시 빌드됩니다. 터미널에서 `[dev] client rebuilt`를 확인한 뒤 브라우저를 새로고침합니다. 첫 빌드가 실패하면 서버를 시작하지 않습니다. 실행 중 빌드가 실패하면 이전 화면이 남을 수 있습니다.

| 보고 싶은 것 | 로컬 진입점 |
| --- | --- |
| 실제 첫 방문 | 새 브라우저 컨텍스트에서 `/` → 혼자 시작하기 → 덱코 → 섬과 집. 로그인·저장·초대가 없으면 웹에서도 **혼자 마을**입니다. |
| 같은 동선과 상태 비교 | 개발 서버를 닫고 `bunx playwright install chromium`(최초 1회) → `bun run observe`. [관찰 기록 읽기](docs/BASELINE.md#같은-장면-다시-보기) |
| 다른 기기에서 이어하기 | 웹 첫 화면의 **로그인**에서 이메일을 입력하고 **인증번호 받기**를 누릅니다. 처음 인증하면 Decko Party 계정이 만들어집니다. 기존 마을은 원래 기기에서 열고 **메뉴 → 내 덱코**에서 계정에 복사하거나 연결합니다. [인증 메일·저장 범위](docs/MULTIPLAYER.md#decko-party-계정으로-이어하기) |
| 마을 선택 및 공유 | 타이틀의 **함께하기**(저장이나 계정이 있으면 **마을 선택**) 또는 `/?intro` → **공유 마을 만들기**. 별도 브라우저 컨텍스트에서 초대 링크를 열거나 **초대로 참가하기**에서 코드를 입력합니다. 같은 저장을 쓰는 탭 두 개는 독립 주민이 아닙니다. |
| 상태를 보며 플레이 | `/?test&title`은 타이틀, `/?test&intro`는 목록에서 시작합니다. 콘솔에서 `window.deckoTest.get()`의 `map`, `netStatus`, `p`, `route` 등을 봅니다. **`/?test` 단독은 구형 혼자 저장을 엽니다.** 새 섬의 기준이 아닙니다. |
| 작은 앱 창 | `/?app`은 집에서 시작하는 화면의 웹 미리보기입니다. Tauri·바탕 화면 산책·서명된 업데이트는 검증하지 않습니다. |

브라우저의 사이트 데이터와 로컬 Worker 저장은 별개입니다. 첫 방문을 반복하려면 새 임시 브라우저 프로필을 사용합니다. 기존 저장을 지우면 기기에만 있는 혼자 마을과 복귀 토큰을 잃습니다. 서버도 분리하려면 예를 들어 `DECKO_DO_LOCAL_DIR="$(mktemp -d)" DECKO_INSPECTOR_PORT=9235 bun run dev --port 8788`로 실행합니다. Decko Party 계정과 마을 패스키는 IP 대신 `localhost`를 사용합니다. 로컬 Wrangler는 실제 메일을 보내지 않습니다. 터미널의 `Text:` 경로에서 인증번호를 확인합니다. 서버 옵션은 [scripts/dev.ts](scripts/dev.ts)에 있습니다.

## 변경별 검증

| 범위 | 확인할 것 |
| --- | --- |
| 문서 | 바뀐 링크·경로·명령과 실제 동작 |
| 코드·게임 데이터 | `bun run check`(버전 일치·Biome·타입)와 `bun test`(단위 + 실제 로컬 Wrangler·SQLite 통합). 빠른 단위 검사만 필요할 때는 `bun run test:unit`. |
| 화면·입력·공유 공간 | `bun run test:e2e` 전체. 입력·HUD는 브라우저에서 걷기 → 메뉴 열고 닫기 → 한글 채팅 → 월드 포커스 복귀도 확인합니다. |
| 빌드·공통 클라이언트 | `bun run build`로 `dist/`와 `덱코랜드 - 플레이.html`을 모두 확인하고 단일 파일 실행을 포함한 브라우저 검사를 합니다. |
| 계정 복귀 | [Decko Party 계정 검사](tests/e2e/decko-account.e2e.ts)는 로컬 발송함과 독립 브라우저 두 개로 이메일 가입·복귀, 저장 충돌·로그아웃을 확인합니다. 별도의 마을 패스키 복구에는 가상 인증기를 씁니다. `bun run test:e2e:account`는 일반 실행에서 건너뛰는 Google 계정 테스트를 별도로 실행합니다. 로컬 Worker와 일회성 테스트 세션을 쓰며 실제 Google 로그인 검증은 아닙니다. |

브라우저 검사는 [Playwright 설정](playwright.config.ts)에서 음소거합니다. 수동 자동화도 시작 전부터 음소거하고 저장 설정을 바꾸지 않습니다. 결과에는 환경·실행 경로와 미검증 범위를 남깁니다. 한글 문자열 입력과 실제 IME 조합, 터치 에뮬레이션과 실기기, 가상 입력과 물리 패드 검증을 구분합니다.

`dev`, 빌드와 E2E는 같은 체크아웃의 `dist/` 등을 다시 씁니다. 포트만 바꿔 동시에 돌리면 다른 번들을 관찰할 수 있습니다. 기본 통합 테스트는 `8896`, E2E는 `8799`, 각 inspector는 해당 포트 + 1000입니다. 충돌 시 `DECKO_TEST_PORT=8897 bun test`, `DECKO_E2E_PORT=8809 bun run test:e2e`처럼 지정합니다. 특정 시나리오는 예를 들어 `bun run test:e2e tests/e2e/title.e2e.ts`로 실행합니다. 실패 시 `test-results/`의 스크린샷·trace를 다음 실행 전에 확인합니다.

## CI 검증 범위

PR·병합 큐·`main`은 같은 필수 `check`를 사용합니다. 정적 검사·단위 테스트·두 빌드 타깃과 실제 Worker 통합 테스트는 별도 러너에서 동시에 실행합니다. 핵심 브라우저 테스트는 테스트 단위로 세 샤드에 나누며, 모두 통과해야 합니다. 브라우저에서는 첫 입장과 초대 참가, 이름 변경과 패스키 복귀, 오프라인 파일 실행을 확인합니다. 실패한 브라우저 검사의 추적 자료와 스크린샷은 해당 실행의 `e2e-<시도>-<샤드>` 산출물에서 확인합니다.

수동 CI의 기본값은 핵심 검사만 실행하고 웹에 배포하지 않는 것입니다. HiDPI·긴 이동·낚시 등 전체 브라우저 회귀 검사는 로컬의 `bun run test:e2e` 또는 `gh workflow run ci.yml --ref main -f full_browser=true`로 실행합니다. 전체 검사 옵션은 배포 요청과 함께 지정해도 웹에 배포하지 않습니다.

## 구조

| 관심사 | 실행 경로 |
| --- | --- |
| 진입과 저장 선택 | [main.ts](src/client/main.ts)가 Phaser와 DOM을 연결합니다. [arrival.ts](src/client/ui/arrival.ts)의 `firstStop`이 계정·저장에 따라 진입을 정하고 [world-library.ts](src/client/world-library.ts)가 목록과 복귀 정보를 관리합니다. |
| 플레이 한 프레임 | [input.ts](src/client/ui/input.ts)와 [hud.ts](src/client/ui/hud.ts)에서 입력 → [Game](src/client/app.ts)의 상태와 행동 → [VillageScene](src/client/render/scene.ts)의 이동·카메라·그리기와 HUD 갱신. CSS 규칙은 [영역별 파일](src/client/styles/)에 두고 [styles.css](src/client/styles.css)에는 캐스케이드 순서에 맞춰 `@import`만 추가합니다. |
| 같은 행동의 두 경로 | 혼자는 `Game`이 기기 또는 [계정 저장](src/client/cloud-slot.ts)을 사용합니다. 공유는 [net.ts](src/client/net.ts) → [protocol.ts](src/shared/protocol.ts) → [Worker](src/server/index.ts) → 방별 [VillageSpace](src/server/village.ts) → [rules.ts](src/server/rules.ts)와 [SQLite 저장](src/server/storage.ts)으로 이어집니다. [DeckoIdentity](src/server/identity.ts)는 인증만, [WorldAccount](src/server/account.ts)는 계정별 마을 목록과 비공개 혼자 마을 저장을 맡습니다. |
| 공통 규칙과 테스트 | [src/shared/](src/shared/)는 양쪽의 지형·콘텐츠·규칙과 Zod 스키마입니다. [단위](tests/unit/)는 계산과 호환성, [통합](tests/integration/village.test.ts)은 방 분리·동시 행동·재시작, [브라우저](tests/e2e/)는 실제 입력·그림과 복귀를 다룹니다. |

### 맵 편집

`maps/village.json`을 Tiled에서 열어 편집합니다. 게임이 읽는 레이어와 오브젝트 이름은 `src/shared/map.ts`의 스키마가 정의하고, `tests/unit/map.test.ts`가 검증합니다. 이미지 레이어의 `image` 경로는 Tiled 미리보기용이고, 실제 에셋은 `src/client/render/atlas.ts`가 번들에 포함합니다.

[map-recipe.ts](src/shared/map-recipe.ts)의 버전·시드·선택한 지형 계열을 [layout.ts](src/shared/layout.ts)가 지형·보행·경작 판정으로 조립합니다. 새 섬은 v6입니다. [네 가지 고정 섬](src/shared/terrain-presets.ts)과 임의 생성 모두 [넓은 고지대와 경사로](src/shared/headlands.ts)를 만듭니다. [terrain-v4.ts](src/shared/terrain-v4.ts)는 저장 버전에 따라 수변과 높이를 복원합니다. v5부터는 그림과 이동 판정에 [같은 곡선](src/shared/grid-terrain.ts)을 쓰고, 기존 v4는 원래 보행 경계와 배치를 유지합니다.

[grid.ts](src/shared/grid.ts)의 칸 번호는 저장 주소입니다. 북쪽과 서쪽은 기존 번호를 밀지 않고 별도 범위로 확장했습니다. 인접 칸을 계산할 때는 번호에 1을 더하는 대신 좌표와 `cellAt`을 씁니다. 기존 생성 규칙을 바꾸려면 새 버전을 추가하고 이전 시드와 집터·상점·다리·배치 좌표를 재현합니다. 원본·v1에 v2 외양을 입히는 경로도 기존 보행과 정원을 유지합니다.

v6는 [물길](src/shared/watershed.ts)을 낸 뒤 광장에서 밭까지 육지로 돌아갈 수 없는 경우에만 다리를 놓습니다. 폭포는 바다와 떨어진 고지대 샘에서 시작해 두 단을 내려갑니다. [지형 설계도](src/shared/terrain-blueprint.ts)는 양쪽에 마른 땅이 있는 경사로를 고른 뒤 실제로 걸을 수 있는 길을 배치 금지 칸으로 남깁니다. v5까지 저장한 섬은 다리를 포함한 원래 배치를 유지합니다.

v4부터 [해변과 내륙의 맨땅](src/shared/terrain-v4.ts)은 바닥 재질입니다. 해안선·높이·경작 가능 칸을 바꾸지 않습니다. 월드와 지도는 같은 모래밭과 맨땅 윤곽을 쓰며, 겨울에는 내륙의 맨땅도 눈에 덮입니다. 주민이 깐 길은 이 바닥 위에 표시합니다.

[호환성 검사](tests/unit/layout.test.ts) · [v4 검사](tests/unit/terrain-v4.test.ts) · [v5 경계와 정원 검사](tests/unit/terrain-v5.test.ts) · [v6 물길과 통행 검사](tests/unit/terrain-v6.test.ts) · [폭포 움직임 검사](tests/unit/a-water-motion.test.ts) · [과거 격자 작업 기록](docs/A-GRID-PREVIEW.md)

### 렌더러

월드는 `Phaser.CANVAS`로 그립니다. Chromium에서 WebGL 텍스처 일부가 삼각형으로 잘리는 현상을 확인해 Canvas로 전환했습니다. 게임용 아바타는 원본 초상에서 좌우 두 사선 자세와 발 디딤 프레임을 만들고, 확대·축소용 샘플링과 HiDPI 버퍼를 사용합니다. `bun run test:e2e`가 DPR 2의 입력과 WebGL이 꺼진 브라우저를 검증합니다.

| 바꿀 대상 | 원본과 파생 화면 |
| --- | --- |
| 덱코와 집 안 | [atlas.ts](src/client/render/atlas.ts)가 [WebP 원본](src/client/assets/) 중 `decko.webp`, `friends.webp`의 초상·발·눈 위치와 `home-cutaway.webp`의 책상 영역을 정의합니다. [actor-art.ts](src/client/render/actor-art.ts)에서 월드 캐릭터, [title-art.ts](src/client/ui/title-art.ts)에서 타이틀 그림을 만듭니다. |
| 집과 섬 | [landscape.ts](src/client/render/landscape.ts)와 [render/](src/client/render/)의 `a-*.ts`가 지형과 소품을 그립니다. [지도 윤곽](src/client/ui/overview-terrain.ts)은 지형 데이터로 따로 그립니다. `river-village.webp`와 `orchard-west.webp`는 Tiled 편집 참고용으로 월드 배경에 합성하지 않습니다. |
| 시간과 소리 | [조명 팔레트](src/client/render/lighting.ts)와 [날씨 캔버스](src/client/render/weather.ts)는 [섬 시계](src/shared/seasons.ts)와 구분합니다. 효과음은 [Web Audio](src/client/audio.ts)로 합성합니다. |

### 빌드 타깃

[scripts/build.ts](scripts/build.ts)의 기본 결과는 Worker용 정적 에셋 `dist/`와 스크립트·스타일·이미지를 인라인한 오프라인 혼자 플레이용 `덱코랜드 - 플레이.html`입니다. `bun scripts/build.ts --solo`는 단일 파일만 갱신합니다. iOS는 내부용과 외부 혼자 전용이 다릅니다. [데스크톱 번들](scripts/build-desktop.ts)은 혼자용 클라이언트를 씁니다. 웹에서 작은 앱 창을 켠 것과 배포본의 네트워크 권한은 다릅니다.

## 라이선스

Phaser 등 서드파티의 MIT 고지는 [licenses/](licenses/)와 각 배포본에 유지합니다. 단일 파일 상단 고지는 [assembleSingleFile](scripts/build.ts)에서 넣습니다. 이 고지는 덱코랜드 코드나 그림의 사용 허가가 아닙니다. 에셋을 추가하거나 재사용할 때는 출처와 사용 조건을 별도로 확인합니다.

## 플레이

- WASD·방향키·땅 클릭/탭·터치 스틱으로 걷고, `E` 또는 상황 버튼으로 행동합니다. `N`으로 지도를 열어 목적지를 고르면 걸어갑니다.
- 새 섬에서는 상점에서 도구를 사고 `Q`로 보관함을 엽니다. 첫 줄에 놓은 물건을 숫자 `1`–`5`로 꺼냅니다. 작은 앱 창에서는 도구함·보관함을 씁니다.
- 집 앞에서 들어가면 내 화면에만 단면이 보입니다. `/`로 채팅, `Enter`로 보내기, `Esc`로 닫기, `M`으로 메뉴를 엽니다. 공유 마을에서는 **마을 공유**로 초대하고 **주민**에서 접속하지 않은 이웃도 볼 수 있습니다.
- [활동·수입·섬 달력](docs/GAME-DESIGN.md) · [패드와 입력](docs/GAME-UX.md) · [계정·패스키 복귀](docs/MULTIPLAYER.md)

## 데스크톱 버전과 자동 업데이트

앱 표시 버전은 `package.json`이 기준입니다. 같은 버전을 Rust 패키지·잠금 파일과 iOS의 `MARKETING_VERSION`에 반영하면 `bun scripts/release-version.ts`가 일치를 확인합니다. iOS는 TestFlight의 별도 빌드 번호도 증가해야 하며 배포는 App Store/TestFlight에서 맡습니다. 웹과 서명되지 않은 개발/PR 데스크톱 빌드에는 자동 업데이트가 없습니다.

서명된 데스크톱 앱은 실행 후 백그라운드에서 새 버전을 확인합니다. 서명 검증이 끝난 파일만 메모리에 준비하고 앱을 **정상 종료할 때** 설치합니다. 게임 도중 닫거나 다시 띄우지 않습니다. 바로 종료해서 다운로드를 마치지 못했거나 오프라인이면 다음 실행 때 다시 확인합니다. macOS는 DMG에서 앱을 응용 프로그램 폴더로 복사한 후 플레이해야 합니다. 앱 ID·저장 데이터 위치는 바뀌지 않습니다. 자동 업데이트가 없는 기존 설치는 이 기능이 포함된 첫 공식 버전을 한 번 직접 설치해야 합니다.

보호된 main에서 발행할 판을 확인하고 보호된 `vX.Y.Z` 태그를 올리면 **Publish signed desktop release**가 자동 실행됩니다. 정확한 main 커밋의 CI와 Mac·Windows의 OS 서명, 업데이트 파일의 버전과 서명, 업로드 체크섬이 모두 맞을 때만 `Deckoland vX.Y.Z` 초안을 만듭니다. 보호된 환경에서 정식 자동 공개를 켠 경우에만 Latest로 공개합니다. 인증서가 없는 테스트 빌드는 이 경로로 공개되지 않으며 베타·테스트 빌드는 Latest로 지정하지 않습니다. 자세한 키·검수 절차는 [데스크톱 릴리즈 절차](docs/DESKTOP-RELEASE.md)를 참고하세요.

## 운영 배포

1. 작업마다 브랜치를 만들고 `main`을 대상으로 PR을 엽니다. 초안이 아닌 PR이 [CI](.github/workflows/ci.yml)의 필수 `check`를 통과하면 [automerge](.github/workflows/automerge.yml)가 검사한 PR head만 squash 병합합니다. 병합 요청은 한 건씩 처리하며, `manual-merge`·`do-not-merge` 라벨이 붙은 PR은 보류합니다. 포크는 소유자와 작성자가 모두 저장소 변수 `DECKOLAND_TRUSTED_FORK_LOGINS`(쉼표로 구분된 GitHub 로그인)에 있고 GitHub도 작성자의 저장소·조직 소속을 확인한 경우만 자동으로 병합합니다. 관리자는 쓰기 권한을 확인하고 명단에 추가하며, 권한 회수 시 명단에서도 제거합니다. 나머지 포크는 수동 검토 대상입니다.
2. 현재는 직접 병합 모드입니다. PR 검사는 당시 `main`과 합친 테스트 커밋을 사용합니다. 다른 PR이 먼저 병합돼도 뒤처졌다는 이유만으로 작업 브랜치 갱신을 요구하지 않습니다. 두 변경을 합친 결과는 실제 `main`에서 다시 검사하고, 실패하면 운영에 반영되지 않습니다. [충돌 알림](.github/workflows/conflict-notice.yml)은 병합 직후와 예약 검사에서 충돌한 PR에 라벨을 붙입니다. 작성자가 최신 `main`을 작업 브랜치에 반영하고 다시 푸시하면 CI가 재실행됩니다. 병합 전 최신 `main`까지 보장하는 GitHub 병합 큐는 [별도 전환 절차](docs/MERGE-QUEUE.md)를 따릅니다.
3. `GITHUB_TOKEN` 병합은 `push` CI를 시작하지 않으므로 `automerge`가 병합된 SHA로 `main` CI를 요청합니다. 일반 `main` 푸시에도 같은 검사가 실행됩니다. 보호된 `main`에서 필수 검사를 통과한 최신 커밋만 Wrangler로 한 번에 하나씩 배포합니다. 앞선 배포가 시작하기 전에 더 새 `main`이 생기면 최신 실행에 맡깁니다. `https://land.decko.party/build-sha.json`의 SHA와 Worker 응답을 확인한 뒤에만 웹 배포 성공으로 기록하고 같은 커밋의 iPhone 검사를 요청합니다.
4. 병합된 작업 브랜치는 재사용하지 않습니다. GitHub의 병합 후 자동 삭제와 별개로 [브랜치 정리](.github/workflows/merged-branch-cleanup.yml)가 매시간 남은 원격 브랜치를 확인합니다. 이 저장소에서 `main`에 병합된 최신 PR의 head와 정확히 일치하고, 보호되지 않으며, 이 저장소에 열린 PR의 출발·대상으로 쓰이지 않는 브랜치만 원격에서 삭제합니다. 삭제 직전 다른 커밋이 푸시되면 Git이 삭제를 거부합니다. PR이 없거나 병합 뒤 추가 작업이 있는 브랜치와 로컬 브랜치·포크는 건드리지 않습니다. `gh workflow run merged-branch-cleanup.yml --ref main`은 삭제 후보만 보여 줍니다.

### 채널별 결과 확인

자동 병합 후에는 `workflow_run` 연쇄 제한을 피하도록 `main` CI가 각 워크플로를 직접 호출합니다. **Queue 잡의 성공은 실행 요청이 접수됐다는 뜻입니다.** 실제 결과는 같은 SHA의 다음 실행에서 확인합니다. 검사 전용 수동 CI는 배포를 요청하지 않습니다.

| 채널 | 시작 조건 | 확인할 결과 |
| --- | --- | --- |
| 웹 | 보호된 최신 `main`의 `check` 통과 | CI → `deploy`의 운영 SHA와 Worker 응답 |
| Mac·Windows | `main` 검사 통과, 웹과 병렬 | [Native app builds](.github/workflows/native.yml) → macOS Universal DMG·Windows x64 설치 파일. 서명 릴리즈와 별개입니다. |
| GitHub Releases | [데스크톱 채널 설정](docs/DESKTOP-RELEASE.md)에 따라 택일 | 일반 다운로드는 검증한 변경을 모아 Windows 설치 파일을 공개합니다. 서명 채널은 CI 성공과 새 소스 버전, 보호 환경의 서명·공개 승인이 필요합니다. |
| iPhone | 최신 웹 배포 확인 → 시뮬레이터 통과 | [iPhone app](.github/workflows/ios.yml) → `testflight`의 실제 업로드 단계와 Apple 처리 상태. [외부 베타·정식 심사 조회](docs/IOS-RELEASE.md#심사-상태-조회)는 별도입니다. |

`main` 검사나 도메인 확인이 실패하면 해당 Actions 로그를 보고 수정 PR을 올립니다. 소유자가 승인한 수동 재배포는 `gh workflow run ci.yml --ref main -f deploy=true`로 요청합니다. `production` 환경은 `main`으로 제한하고, `CLOUDFLARE_ACCOUNT_ID`와 `CLOUDFLARE_API_TOKEN`의 권한은 `decko.party`가 있는 계정의 Worker 배포와 해당 존의 커스텀 도메인 변경으로 제한합니다. [인증 메일용 키](docs/MULTIPLAYER.md#인증과-저장-경계) `RESEND_API_KEY`는 `production` 환경에만 등록합니다. 자동 도메인 확인은 마을을 만들거나 기존 저장에 접속하지 않습니다. [TestFlight 서명 및 업로드](docs/IOS-RELEASE.md)는 웹 배포와 독립적으로 실패할 수 있습니다.

### PR 작성자가 볼 곳

최신 `main`에서 작업 브랜치를 만듭니다. 열린 PR 위에 쌓지 않습니다. 내용과 무관한 일괄 이동·이름 변경·서식 정리는 기능 PR과 분리해 먼저 병합합니다. 새 브라우저 회귀 검사는 `tests/e2e/<기능>.e2e.ts`에 둡니다.

작업 시작과 푸시 직후 다음 명령으로 담당 PR을 확인합니다.

```sh
gh pr list --author @me --state open --base main --json number,headRefName,mergeable,labels
```

`UNKNOWN`은 계산 중입니다. `CONFLICTING` 또는 `충돌` 라벨이 있는 담당 PR은 해당 브랜치에서 최신 `main`을 병합해 확인하고 양쪽 동작을 보존해 해결·재검증합니다. 같은 계정이라도 다른 세션의 PR은 수정하지 않습니다. 푸시 전에는 `git fetch origin main && git merge origin/main` 후 최종 상태를 검증합니다. 작업 브랜치를 푸시하고 `gh pr create --base main --fill`로 초안이 아닌 PR을 엽니다.

- 내 PR의 검사 상태는 `gh pr checks <번호> --required --watch`로 봅니다. 실패한 잡을 먼저 확인하고, 실패 원인을 고친 새 커밋을 올립니다. 검사 자체가 실패한 것이 아니라 러너·네트워크 문제였다면 해당 CI를 다시 실행할 수 있습니다.
- 검사가 통과했는데 병합되지 않으면 `automerge` 실행 요약에서 충돌·보류·포크 승인 여부를 확인합니다. 보류 라벨을 떼면 PR 검사가 다시 실행됩니다. 저장소 변수로 보류를 해제한 경우에는 해당 PR의 CI를 다시 실행합니다. 우회 병합이나 직접 `main` 푸시는 하지 않습니다.
- 병합 뒤에는 `main` CI의 `deploy` 잡과 공개 [배포 SHA](https://land.decko.party/build-sha.json)를 봅니다. 여러 PR이 연달아 병합됐다면 각 PR이 따로 배포되는 대신 그 변경들을 포함하는 최신 `main`이 배포될 수 있습니다.

## 초기 UI 참고 기록

[동숲](https://www.nintendo.com/en-gb/Games/Nintendo-Switch-games/Animal-Crossing-New-Horizons-1438623.html#Overview)의 접힌 메뉴와 세계에 드러나는 시간, [스타듀 밸리](https://www.stardewvalley.net/stardew-valley-1-6-update-full-changelog/)의 분리된 시간·재화·도구, [팔리아](https://palia.com/news/patch-180)의 상황별 말풍선을 참고했습니다. HUD는 날씨 레이어 밖에 두고 채팅은 접히며, 플레이어의 변경은 먼저 세계에서 보입니다.

## 데스크톱 앱

[Tauri 데스크톱 빌드와 CI 산출물](docs/DESKTOP.md)에서 macOS·Windows 설치 파일과 혼자/온라인 모드의 차이를 확인할 수 있습니다.
