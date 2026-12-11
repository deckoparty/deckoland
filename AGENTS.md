# 덱코랜드 개발 지침

작업 전 [게임 설계](docs/GAME-DESIGN.md), [조작·HUD 기준](docs/GAME-UX.md), [멀티플레이 설계](docs/MULTIPLAYER.md)에서 변경 범위를 확인한다. 목표나 제안을 구현 완료로 보고하지 않는다. 실행·빌드 명령과 구조는 [README.md](README.md)가 정본이다.

## 바꾸면 안 되는 기준

- 동료와 마을을 나눠 쓰는 생활 게임이다. 업무 대시보드나 생산성 평가 도구가 아니다.
- 이동과 상호작용은 세계 안에서 일어난다. 길찾기는 걷기로 표현하고 UI 클릭으로 순간 이동시키지 않는다.
- 집중 시 본인 카메라만 집을 확대하고 단면을 보여준다. 다른 사람은 집 외관과 바쁨 상태만 보며 들어갈 수도, 실내 좌표를 받을 수도 없다.
- 공동 행동의 성공 여부는 서버가 정한다. 접속이 끊긴 사람을 가짜 접속자로 메우지 않는다. 혼자 모드와 공유 저장을 섞지 않는다.
- 월드의 우클릭·가운데 클릭·휠이 브라우저 메뉴나 이동을 일으키지 않게 한다. 채팅의 한글 입력·스크롤과 브라우저 접근성 기능까지 전역에서 막지 않는다.

## 코드와 검증

- `src/client/`가 브라우저 게임이다: `render/scene.ts`(Phaser 월드), `ui/`(DOM HUD·입력), `world.ts`(충돌·길찾기), `net.ts`(서버 접속). `src/server/`가 Worker 진입점, `VillageSpace` Durable Object, 규칙, SQLite 저장·마이그레이션이다. `src/shared/`에 프로토콜·수치·맵 스키마, `maps/village.json`에 Tiled 지도가 있다.
- Bun 1.4 이상에서 `bun install`, `bun run build`. 입력과 HUD는 브라우저에서 걷기, 메뉴 닫기, 채팅 입력, 포커스 복귀까지 확인한다.
- 변경마다 `bun run check`와 `bun test`를 돌린다. `bun test`의 통합 테스트가 로컬 Wrangler를 띄워 같은 방 두 클라이언트와 별도 방, 서버 재시작과 재접속까지 확인한다. 화면·입력·공간 공유가 바뀌면 `bun run test:e2e`도 돌린다.
- 실기기와 패드 호환은 에뮬레이션만으로 완료 처리하지 않는다. 기기, 브라우저, 시험 절차와 미검증 항목을 남긴다.
- 생성물, 의존성, 브라우저·서버 로컬 저장 데이터와 비밀키는 커밋하지 않는다. 에셋의 출처와 사용 조건을 확인한다. Phaser가 포함된 배포본에는 기존 MIT 고지를 동봉한다(`licenses/`, 오프라인 단일 파일 상단 고지). 이 고지는 덱코랜드 코드나 아트 전체의 라이선스를 뜻하지 않는다.
- 검증한 작업 브랜치를 푸시하고 `gh pr create --base main --fill`로 PR을 연다. 직접 `main`에 푸시하는 대신 [자동 병합·배포](README.md#운영-배포)가 끝났는지 확인한다. 수동 운영 배포와 별도 저장 데이터 마이그레이션은 소유자가 요청할 때만 한다.

## 소스만 봐서 알기 어려운 것

- Wrangler와 Playwright는 Node CLI다. `bunx wrangler …`, `bunx playwright …`로 실행하고 `bun --bun`으로 돌리지 않는다.
- 두 빌드 타깃(`dist/`, `덱코랜드 - 플레이.html`)은 `bun run build`로 함께 나온다. 단일 파일 빌드가 깨져도 `bun run test:e2e`가 알려주므로 그 테스트를 생략하지 않는다.
- `maps/village.json`은 Tiled에서 편집한다. 레이어·오브젝트 이름은 `src/shared/map.ts`와 계약이며, 서버의 행동 반경 좌표도 이 맵에서 나온다.
- `tests/unit/legacy-reference.ts`는 프로토타입의 손좌표를 고정한 비교 기준이다. 새 동작에 맞춰 고치지 않는다.
- 자동화 실행에서는 효과음을 꺼둔다(기본값). 설정에서 소리를 켜지 않는다.

## 충돌 없이 자동 병합되게 하는 규칙

- **스타일은 영역별 파일에 쓴다.** `src/client/styles.css`는 `@import` 목록뿐이다. 규칙은 `src/client/styles/`의 해당 영역 파일(`hud.css`, `app-dock.css`, `title.css` …)에 넣고, 맞는 곳이 없으면 새 파일을 만들어 `styles.css`에 한 줄 더한다. 공용 파일 맨 끝에 덧붙이지 않는다. 같은 자리에 덧붙인 PR끼리 반드시 충돌한다.
- **e2e 테스트는 기능마다 새 파일**(`tests/e2e/<기능>.e2e.ts`)에 둔다. 다른 기능의 테스트 파일 끝에 덧붙이지 않는다.
- **PR은 main에서 따로 만든다.** 다른 열린 PR 위에 쌓지 않는다. 쌓은 PR은 아래 PR이 squash되면 내용이 같아도 큰 충돌이 난다.
- **파일 옮기기·이름 바꾸기·서식 정리는 기능 PR과 섞지 않는다.** 따로 PR을 열어 먼저 병합한다.
- 푸시 전에 `git fetch origin main && git merge origin/main`으로 최신 main을 합쳐 충돌을 미리 푼다. 초안(draft) PR은 자동 병합되지 않으니, 끝난 PR은 초안이 아니게 연다.
- **내 PR의 충돌은 에이전트가 직접 찾아 푼다.** 작업을 시작할 때와 푸시한 뒤에 `gh pr list --author @me --state open --json number,mergeable,headRefName`로 확인한다. `CONFLICTING`이거나 `충돌` 라벨이 붙은 PR은 사용자가 말하지 않아도 그 브랜치에서 `git merge origin/main`으로 충돌을 풀고(양쪽 내용을 모두 살리고, `src/client/styles.css`에 더한 CSS는 `src/client/styles/` 영역 파일로 옮긴다) 검사를 돌려 푸시한다. 다른 사람의 PR은 건드리지 않는다. `.github/workflows/conflict-notice.yml`이 main이 바뀔 때마다 충돌 PR에 `충돌` 라벨과 안내 댓글을 단다.
