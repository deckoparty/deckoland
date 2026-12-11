# 덱코랜드

Phaser 4.2 + Cloudflare Workers(Durable Objects, SQLite) 기반의 공유 스페이스 게임. 방마다 Durable Object 하나가 마을 상태를 정산하고, 클라이언트는 위치·채팅·행동을 주고받습니다.

## 설계와 개발 지침

- [게임 설계](docs/GAME-DESIGN.md): 집중·산책·텃밭·꾸미기의 균형
- [조작·HUD 기준](docs/GAME-UX.md): 입력, 카메라, 화면 검수
- [멀티플레이 설계](docs/MULTIPLAYER.md): 방, 동기화, 오프라인 정산과 복귀
- [개발 지침](AGENTS.md): 변경 규칙과 검증 방법

## 요구 사항

- Bun 1.4.5 (패키지, 빌드, 테스트 러너). CI는 `.bun-version`에 고정된 버전을 씁니다.
- Node 26.15.0 LTS (Lithium). 웹·iOS·데스크톱 CI와 로컬 개발이 모두 `.nvmrc`를 읽습니다. nvm을 쓴다면 `nvm install && nvm use`로 맞춥니다. Wrangler, Playwright와 Capacitor CLI는 Node에서 실행합니다.
- TypeScript 7 (Go 네이티브 `tsc`) — 타입 검사(`--noEmit`)에만 씁니다. 번들링은 Bun(클라이언트), Wrangler(워커), Playwright(테스트)가 각자 합니다.
- [Tiled](https://www.mapeditor.org/) — 마을 지도 편집용(없어도 실행 가능)

버전 호환성과 유지 이유는 [의존성 점검](docs/DEPENDENCIES.md)에 정리했습니다.

## 명령

```bash
bun install                 # 의존성 설치 (bun.lock)
bun run check               # Biome 린트·포맷 + 클라이언트/서버 tsc
bun test                    # 단위 테스트 + 로컬 Wrangler 대상 Durable Object 통합 테스트
bun run test:unit           # 단위 테스트만
bunx playwright install chromium   # 브라우저 테스트 최초 1회
bun run test:e2e:smoke      # CI와 같은 핵심 브라우저 테스트
bun run test:e2e            # 전체 브라우저 회귀 테스트 (입력·렌더링·공유 공간·오프라인 파일)
bun run build               # dist/ (Worker 정적 에셋) + 덱코랜드 - 플레이.html (오프라인 단일 파일)
bun run dev                 # 로컬 Wrangler dev + 클라이언트 자동 리빌드, 기본 http://127.0.0.1:8787 (`--port`로 변경)
bunx wrangler deploy        # land.decko.party 운영 배포 (권한과 계정 확인 후)
```

`bun run dev` 옵션: `--port`, `--host`, 환경변수 `DECKO_DO_LOCAL_DIR`(저장 경로, 기본 `.wrangler/village-dev`), `DECKO_INSPECTOR_PORT`, `DECKO_WRANGLER_CONFIG_DIR`. 브라우저 테스트는 별도 서버를 띄우며, 기본 포트 `8799`가 이미 사용 중이면 `DECKO_E2E_PORT=8809 bun run test:e2e`처럼 포트를 지정합니다.

## CI 검증 범위

PR·병합 큐·`main`은 같은 필수 `check`를 사용합니다. 정적 검사·단위 테스트·두 빌드 타깃과 실제 Worker 통합 테스트는 별도 러너에서 동시에 실행합니다. 핵심 브라우저 테스트는 테스트 단위로 세 샤드에 나누며, 모두 통과해야 합니다. 브라우저에서는 첫 입장과 초대 참가, 이름 변경과 패스키 복귀, 오프라인 파일 실행을 확인합니다. 실패한 브라우저 검사의 추적 자료와 스크린샷은 해당 실행의 `e2e-<시도>-<샤드>` 산출물에서 확인합니다.

수동 CI의 기본값은 핵심 검사만 실행하고 웹에 배포하지 않는 것입니다. HiDPI·긴 이동·낚시 등 전체 브라우저 회귀 검사는 로컬의 `bun run test:e2e` 또는 `gh workflow run ci.yml --ref main -f full_browser=true`로 실행합니다. 전체 검사 옵션은 배포 요청과 함께 지정해도 웹에 배포하지 않습니다.

## 구조

```
src/client/   브라우저 게임 (Phaser 장면, DOM HUD, 2D 오버레이, 날씨, 네트워크)
src/server/   Worker 진입점, VillageSpace Durable Object, 규칙, SQLite 저장·마이그레이션
src/shared/   클라이언트·서버가 같이 쓰는 프로토콜(zod), 콘텐츠 수치, 맵 스키마
maps/village.json   Tiled 지도: 이미지 레이어 + 오브젝트 레이어(물, 충돌, 깊이, 기존 집터, 방, 텃밭, 장소)
scripts/      build.ts (두 빌드 타깃), dev.ts
tests/unit/   규칙·프로토콜·맵·날씨·길찾기 (legacy-reference.ts는 프로토타입 좌표 기반 고정 오라클)
tests/integration/  실제 wrangler dev 프로세스를 띄워 DO를 검증 (재시작, 토큰 복귀, 경쟁 조건 포함)
tests/e2e/    Playwright 브라우저 테스트
```

### 맵 편집

`maps/village.json`을 Tiled에서 열어 편집합니다. 게임이 읽는 레이어와 오브젝트 이름은 `src/shared/map.ts`의 스키마가 정의하고, `tests/unit/map.test.ts`가 검증합니다. 이미지 레이어의 `image` 경로는 Tiled 미리보기용이고, 실제 에셋은 `src/client/render/atlas.ts`가 번들에 포함합니다.

`src/shared/island.ts`는 기본 지형, 공통 집 크기, 서쪽 해안의 추가 집터 두 곳을 정의합니다. 새 월드는 `src/shared/terrain.ts`에서 해안선·강·연못·숲을, `src/shared/gardening.ts`에서 야생 과일나무와 잡초를 생성합니다. 집터, 상점, 다리와 저장 그리드 좌표는 옮기지 않습니다. 월드·길찾기·지도·서버 규칙은 `src/shared/layout.ts`가 조립한 같은 지형을 사용합니다. 저장된 시드로 지형을 재현해야 하므로 기존 생성 규칙을 바꿀 때는 새 버전을 추가합니다. 서쪽 모래톱은 기존 월드에도 열립니다. 새 서쪽 편집 칸은 `6000`번대 ID를 쓰며, 기존 편집 좌표와 생성 식생은 유지합니다. `tests/unit/layout.test.ts`가 시드별 결과와 주요 장소의 경로를 검증합니다.
`src/client/render/landscape.ts`는 반복 잔디 타일 위에 강·다리·건물·수풀을 개별 배치합니다. `maps/village.json`의 이미지 레이어는 Tiled 편집 참고용이며 브라우저에서 두 배경을 합성하지 않습니다. 발밑 충돌은 `src/shared/walkable.ts`와 `src/shared/scenery.ts`가 관리합니다. `src/shared/gardening.ts`의 그리드는 저장 형식의 일부이며, 묘목·과일나무와 야외 가구를 개별 오브젝트로 놓습니다. `src/client/render/coast.ts`의 파도와 해변 장식은 화면에만 그리며 물·충돌 판정을 바꾸지 않습니다.

### 렌더러

월드는 `Phaser.CANVAS`로 그립니다. Chromium에서 WebGL 텍스처 일부가 삼각형으로 잘리는 현상을 확인해 Canvas로 전환했습니다. 게임용 아바타는 원본 초상에서 좌우 두 사선 자세와 발 디딤 프레임을 만들고, 확대·축소용 샘플링과 HiDPI 버퍼를 사용합니다. `bun run test:e2e`가 DPR 2의 입력과 WebGL이 꺼진 브라우저를 검증합니다.

### 두 빌드 타깃

같은 소스에서 두 결과물이 나옵니다. `dist/`는 해시된 파일과 이미지를 그대로 두는 Worker용 번들이고, `덱코랜드 - 플레이.html`은 스크립트·스타일·이미지를 모두 인라인한 오프라인 혼자 플레이용 단일 파일입니다. `__BUILD_TARGET__` 상수로 오프라인 빌드에서는 공간 접속을 시도하지 않습니다.

## 라이선스

번들에 포함되는 서드파티 라이선스 전문은 `licenses/`에 있고, 오프라인 단일 파일 상단에도 고지 문구가 들어갑니다.

## 플레이

- WASD·방향키·땅 탭, 터치 스틱. E 또는 상황 버튼으로 행동합니다.
- 표준 매핑 패드: 왼쪽 스틱/방향 버튼 이동, A 행동, B 닫기/정지, X 인사, Y 꾸미기.
- 시작 화면에서 내 공유 마을을 하나 만들거나 초대 링크로 다른 마을에 참가합니다. 이 제한은 브라우저에 저장된 목록을 기준으로 하며, 기기 간 계정 제한은 아닙니다. 기존에 만든 마을은 그대로 열 수 있고 오프라인 파일은 혼자 마을을 만듭니다. `M → 월드 나가기`로 목록에 돌아갑니다.
- 공유 월드는 최대 6명입니다. 새 주민이 들어올 때마다 집이 한 채 생깁니다. `M → 주민`에서 접속 여부와 관계없이 구성원을 보고, 빈자리가 있으면 초대 링크를 복사합니다.
- 오른쪽 위 `채팅` 버튼이나 `/` 키로 바로 메시지를 씁니다. `Enter`로 보내고 `Esc`로 닫으면 다시 움직일 수 있습니다.
- 하단 도구바: `1` 맨손, `2` 괭이, `3` 흙길, `7` 낚싯대. `Q` 가방에서 묘목·벤치·돗자리(`4`·`5`·`6`)와 화단·나무 울타리·정원등을 꺼냅니다. 땅을 눌러 쓰거나 `E`를 누릅니다. 야외 장식은 같은 도구로 거둡니다.
- 미니맵이나 `N`으로 전체 지도를 엽니다. 지도에서 목적지를 고르면 걸어갑니다. 낚싯대로 가까운 물을 누른 뒤 입질할 때 `E`나 클릭으로 낚습니다.
- 서쪽 해안의 배를 누르거나 선착장까지 걸어가 `E`를 누르면 최근 방문한 마을이나 초대 링크로 다른 마을에 갈 수 있습니다.
- 왼쪽 위 날씨를 누르면 가상 마을의 7일 예보를 봅니다. 자동 날씨는 기기의 날짜를 따라 매일 바뀌며, 시간대에 따라 마을 빛깔도 달라집니다.
- 같은 방의 땅·나무·가구와 집 장식은 서버를 다시 띄워도 남습니다. 혼자 할 때의 변경은 그 브라우저에 따로 남습니다.
- 집중하면 내 화면은 집 단면으로 줌인되고, 다른 사람은 집 외관과 팻말만 봅니다(내부 좌표는 공유되지 않음).
- 시연 시간: 집중 최대 60초(5초당 +2코인), 작물 14초.
- `메뉴 → 내 덱코`에서 이름을 바꿉니다. 멀티플레이 월드는 로그인 없이 시작할 수 있고, 기기를 바꾸려면 여기서 패스키를 등록한 뒤 새 기기에서 같은 초대 링크를 열어 `패스키로 이어하기`를 누릅니다. 별도 인증 서비스는 필요하지 않습니다. [멀티플레이 설계](docs/MULTIPLAYER.md)에 복귀·복구 범위가 있습니다.


## 데스크톱 버전과 자동 업데이트

앱 표시 버전은 `package.json`이 기준입니다. 같은 버전을 Rust 패키지·잠금 파일과 iOS의 `MARKETING_VERSION`에 반영하면 `bun scripts/release-version.ts`가 일치를 확인합니다. iOS는 TestFlight의 별도 빌드 번호도 증가해야 하며 배포는 App Store/TestFlight에서 맡습니다. 웹과 서명되지 않은 개발/PR 데스크톱 빌드에는 자동 업데이트가 없습니다.

서명된 데스크톱 앱은 실행 후 백그라운드에서 새 버전을 확인합니다. 서명 검증이 끝난 파일만 메모리에 준비하고 앱을 **정상 종료할 때** 설치합니다. 게임 도중 닫거나 다시 띄우지 않습니다. 바로 종료해서 다운로드를 마치지 못했거나 오프라인이면 다음 실행 때 다시 확인합니다. macOS는 DMG에서 앱을 응용 프로그램 폴더로 복사한 후 플레이해야 합니다. 앱 ID·저장 데이터 위치는 바뀌지 않습니다. 자동 업데이트가 없는 기존 설치는 이 기능이 포함된 첫 공식 버전을 한 번 직접 설치해야 합니다.

보호된 main에서 발행할 판을 확인하고 보호된 `vX.Y.Z` 태그를 올리면 **Publish signed desktop release**가 자동 실행됩니다. 정확한 main 커밋의 CI와 Mac·Windows의 OS 서명, 업데이트 파일의 버전과 서명, 업로드 체크섬이 모두 맞을 때만 `Deckoland vX.Y.Z` 초안을 만듭니다. 보호된 환경에서 정식 자동 공개를 켠 경우에만 Latest로 공개합니다. 인증서가 없는 테스트 빌드는 이 경로로 공개되지 않으며 베타·테스트 빌드는 Latest로 지정하지 않습니다. 자세한 키·검수 절차는 [데스크톱 릴리즈 절차](docs/DESKTOP-RELEASE.md)를 참고하세요.

## 운영 배포

1. 작업마다 브랜치를 만들고 `main`을 대상으로 PR을 엽니다. 초안이 아닌 PR이 [CI](.github/workflows/ci.yml)의 필수 `check`를 통과하면 [automerge](.github/workflows/automerge.yml)가 검사한 PR head만 squash 병합합니다. 병합 요청은 한 건씩 처리하며, `manual-merge`·`do-not-merge` 라벨이 붙은 PR은 보류합니다. 포크는 소유자와 작성자가 모두 저장소 변수 `DECKOLAND_TRUSTED_FORK_LOGINS`(쉼표로 구분된 GitHub 로그인)에 있고 GitHub도 작성자의 저장소·조직 소속을 확인한 경우만 자동으로 병합합니다. 관리자는 쓰기 권한을 확인하고 명단에 추가하며, 권한 회수 시 명단에서도 제거합니다. 나머지 포크는 수동 검토 대상입니다.
2. 현재는 직접 병합 모드입니다. PR 검사는 당시 `main`과 합친 테스트 커밋을 사용합니다. 다른 PR이 먼저 병합돼도 뒤처졌다는 이유만으로 작업 브랜치 갱신을 요구하지 않습니다. 두 변경을 합친 결과는 실제 `main`에서 다시 검사하고, 실패하면 운영에 반영되지 않습니다. [충돌 알림](.github/workflows/conflict-notice.yml)은 병합 직후와 예약 검사에서 충돌한 PR에 라벨을 붙입니다. 작성자가 최신 `main`을 작업 브랜치에 반영하고 다시 푸시하면 CI가 재실행됩니다. 병합 전 최신 `main`까지 보장하는 GitHub 병합 큐는 [별도 전환 절차](docs/MERGE-QUEUE.md)를 따릅니다.
3. `GITHUB_TOKEN` 병합은 `push` CI를 시작하지 않으므로 `automerge`가 병합된 SHA로 `main` CI를 요청합니다. 일반 `main` 푸시에도 같은 검사가 실행됩니다. 보호된 `main`에서 필수 검사를 통과한 최신 커밋만 Wrangler로 한 번에 하나씩 배포합니다. 앞선 배포가 시작하기 전에 더 새 `main`이 생기면 최신 실행에 맡깁니다. `https://land.decko.party/build-sha.json`의 SHA와 Worker 응답을 확인한 뒤에만 배포 성공으로 기록하고 네이티브 검사를 넘깁니다.
4. 병합된 작업 브랜치는 재사용하지 않습니다. GitHub의 병합 후 자동 삭제와 별개로 [브랜치 정리](.github/workflows/merged-branch-cleanup.yml)가 매시간 남은 원격 브랜치를 확인합니다. 이 저장소에서 `main`에 병합된 최신 PR의 head와 정확히 일치하고, 보호되지 않으며, 이 저장소에 열린 PR의 출발·대상으로 쓰이지 않는 브랜치만 원격에서 삭제합니다. 삭제 직전 다른 커밋이 푸시되면 Git이 삭제를 거부합니다. PR이 없거나 병합 뒤 추가 작업이 있는 브랜치와 로컬 브랜치·포크는 건드리지 않습니다. `gh workflow run merged-branch-cleanup.yml --ref main`은 삭제 후보만 보여 줍니다.

`main` 검사나 도메인 확인이 실패하면 해당 Actions 로그를 보고 수정 PR을 올립니다. 소유자가 승인한 수동 재배포는 `gh workflow run ci.yml --ref main -f deploy=true`로 요청합니다. `production` 환경은 `main`으로 제한하고, `CLOUDFLARE_ACCOUNT_ID`와 `CLOUDFLARE_API_TOKEN`의 권한은 `decko.party`가 있는 계정의 Worker 배포와 해당 존의 커스텀 도메인 변경으로 제한합니다. 자동 도메인 확인은 마을을 만들거나 기존 저장에 접속하지 않습니다. [TestFlight 서명 및 업로드](docs/IOS-RELEASE.md)는 웹 배포와 독립적으로 실패할 수 있습니다.

### PR 작성자가 볼 곳

- 내 PR의 검사 상태는 `gh pr checks <번호> --required --watch`로 봅니다. 실패한 잡을 먼저 확인하고, 실패 원인을 고친 새 커밋을 올립니다. 검사 자체가 실패한 것이 아니라 러너·네트워크 문제였다면 해당 CI를 다시 실행할 수 있습니다.
- 검사가 통과했는데 병합되지 않으면 `automerge` 실행 요약에서 충돌·보류·포크 승인 여부를 확인합니다. 보류를 해제했지만 새 커밋이 없다면 해당 PR의 CI를 다시 실행합니다. 우회 병합이나 직접 `main` 푸시는 하지 않습니다.
- 병합 뒤에는 `main` CI의 `deploy` 잡과 공개 [배포 SHA](https://land.decko.party/build-sha.json)를 봅니다. 여러 PR이 연달아 병합됐다면 각 PR이 따로 배포되는 대신 그 변경들을 포함하는 최신 `main`이 배포될 수 있습니다.

## UI 참고

[동숲](https://www.nintendo.com/en-gb/Games/Nintendo-Switch-games/Animal-Crossing-New-Horizons-1438623.html#Overview)의 접힌 메뉴와 세계에 드러나는 시간, [스타듀 밸리](https://www.stardewvalley.net/stardew-valley-1-6-update-full-changelog/)의 분리된 시간·재화·도구, [팔리아](https://palia.com/news/patch-180)의 상황별 말풍선을 참고했습니다. HUD는 날씨 레이어 밖에 두고 채팅은 접히며, 플레이어의 변경은 먼저 세계에서 보입니다.

## 데스크톱 앱

[Tauri 데스크톱 빌드와 CI 산출물](docs/DESKTOP.md)에서 macOS·Windows 설치 파일과 혼자/온라인 모드의 차이를 확인할 수 있습니다.
