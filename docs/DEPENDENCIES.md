# 덱코랜드 의존성 점검

2026-12-11 기준. Node와 Bun의 실행 버전은 각각 `.nvmrc`와 `.bun-version`에 고정합니다. GitHub Actions 자체의 실행 버전과 프로젝트의 Node 버전은 다릅니다. 번들·검사에는 고정한 Node를 쓰고, 아래 Actions는 각 공식 릴리스의 Node 24 런타임으로 실행합니다.

| 구성 요소 | 사용 버전 | 판단 |
| --- | --- | --- |
| Node.js | 26.15.0 | [공식 출시표](https://github.com/nodejs/Release#release-schedule)의 활성 LTS인 26 계열을 선택. 24는 유지 보수 중이고 27은 아직 알파입니다. |
| Bun | 1.4.5 | [1.4 계열 패치](https://github.com/oven-sh/bun/releases/tag/bun-v1.4.5). 기존 Bun 타입 1.4.5와 일치합니다. |
| Playwright | 1.66.0 | [공식 패키지](https://www.npmjs.com/package/@playwright/test/v/1.66.0). Node 20 이상. 브라우저 바이너리도 `bunx playwright install chromium`으로 다시 받습니다. |
| Wrangler | 4.172.1 고정 | [4.173.1](https://github.com/cloudflare/workers-sdk/releases/tag/wrangler%404.173.1) 후보에서 무인 상태의 첫 1분 수입 알람 통합 테스트가 125초 안에 응답하지 않아 보류했습니다. 기본 Node 요구는 22.19.0 이상입니다. |
| GitHub Actions | checkout 7.0.1, setup-node 7.2.0, setup-bun 2.2.0, upload-artifact 7.0.2, download-artifact 8.0.2 | 공식 태그를 커밋으로 고정. `checkout`의 포크 제한은 그대로 적용합니다. 다운로드 해시 불일치는 계속 실패로 처리합니다. |
| Phaser | 4.2.1 유지 | [4.3.0 변경 내역](https://github.com/phaserjs/phaser/releases/tag/v4.3.0)에 카메라 보간·렌더링 동작 변경이 있어 별도 플레이 검수가 필요합니다. |
| Capacitor (core, iOS, CLI 및 Swift 패키지) | 8.6.3 유지 | 현재 8 계열 최신. iOS 패키지의 core 요구 범위 `^8.6.0`과 맞고, CLI는 Node 22.0.0 이상입니다. 앱/공유 플러그인 8.1.2/8.0.3의 core 요구도 충족합니다. 9 계열은 앱·플러그인·Swift/Xcode를 묶어 따로 이관합니다. |
| Tauri | Rust 2.12.6, 빌드 2.7.5, CLI 2.12.2, opener 2.7.3 유지 | 2.13 계열 및 tauri-build 2.8이 나왔으나 Windows·macOS 설치 파일을 다시 확인해야 해서 이번 Node 변경과 분리합니다. |

Biome 2.6.10, TypeScript 7.0.2, Zod 4.6.7, jose 6.3.1, SimpleWebAuthn 14.2.0은 현재 npm에서 설치 가능한 최신 안정 버전입니다.

Capacitor CLI 8과 9 모두 아직 `tar ^7.5.3`을 요청합니다. 개발 도구의 [tar 보안 권고](https://github.com/advisories/GHSA-7c32-79xj-j3jp)를 해결하기 위해 이 프로젝트에서는 tar 8.1.7을 고정합니다. 다른 npm 패키지가 tar를 직접 사용하지 않으며, Node 26에서 새 iOS 프로젝트 추가(공식 템플릿 압축 해제)와 동기화를 확인했습니다. Capacitor가 패치된 tar를 직접 요구하게 되면 이 고정을 제거합니다.
