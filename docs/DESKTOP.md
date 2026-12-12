# 덱코랜드 데스크톱

Tauri 2와 운영체제의 WebView를 사용합니다. 앱을 열면 Phaser 혼자 마을이 먼저 나오며 네트워크 없이도 플레이할 수 있습니다. 저장은 이 기기의 앱에 남습니다. 브라우저 공유 마을과 자동으로 합쳐지지 않습니다. 시작 화면이나 앱 메뉴에서 **온라인 마을 · 브라우저에서 열기**를 선택하면 운영 사이트가 기본 브라우저에 열립니다. 공유 마을과 Google 로그인은 브라우저에서 사용할 수 있으며 데스크톱 앱 창 안에서는 지원하지 않습니다.

앱 메뉴의 **작은 덱코 띄우기**는 게임과 별개인 작고 가벼운 창입니다. 작은 집 안의 덱코에게 마우스나 키보드로 인사하면 덱코가 하트를 보여 줍니다. 이 창은 항상 위에 표시되며, 인사하거나 창을 닫아도 마을 저장에는 영향이 없습니다. **덱코 산책 시작·계속**을 고르면 별도의 투명 덱코가 모니터의 작업 영역 안을 천천히 걷습니다. 산책 덱코 아래의 앱은 그대로 클릭할 수 있습니다. 메뉴에서 멈추거나 닫을 수 있고, 게임 창을 닫으면 산책도 끝납니다. 사용자가 켜기 전에는 시작하지 않으며 화면이나 키보드는 읽지 않습니다.

온라인 마을 링크는 WebView 안이 아니라 기본 브라우저에서 엽니다. Windows 빌드에는 [창 제어·업데이트·산책용 명령](../src-tauri/src/main.rs)이 있습니다. 앱 메뉴의 산책과 달리 아래의 [Windows 바탕 화면 산책](#windows-바탕-화면-산책)은 데스크톱 항목을 읽고 확인을 거쳐 앱을 열 수 있습니다. 웹의 `?app`만으로 이 동작을 검증할 수 없습니다.

## 로컬 빌드

Bun, Node, Rust, 각 OS의 Tauri 시스템 의존성이 필요합니다. macOS에서 유니버설 빌드를 하려면 Xcode 도구와 Apple Silicon·Intel Rust 타깃을 설치합니다. Windows에서는 Visual Studio C++ 빌드 도구와 WebView2가 필요합니다. 설치 파일은 현재 사용자만 설치하고, WebView2가 없는 PC에서는 설치 단계에서만 인터넷이 필요합니다. [Tauri 플랫폼 요구사항](https://v2.tauri.app/start/prerequisites/)

```sh
bun install --frozen-lockfile
bun scripts/build-desktop.ts
cargo test --locked --manifest-path src-tauri/Cargo.toml
bunx --package @tauri-apps/cli@2.12.2 tauri dev
# macOS
rustup target add aarch64-apple-darwin x86_64-apple-darwin
bunx --package @tauri-apps/cli@2.12.2 tauri build --target universal-apple-darwin --bundles dmg -- --locked
# Windows x64
bunx --package @tauri-apps/cli@2.12.2 tauri build --target x86_64-pc-windows-msvc --bundles nsis -- --locked
```

## GitHub Actions

[Native app builds](../.github/workflows/native.yml)는 관련 파일을 변경한 PR과 보호된 main의 필수 검사 통과 후 [Desktop installers](../.github/workflows/desktop.yml)를 호출합니다. 웹 배포를 기다리게 하지 않고 앱을 대상별로 빌드해 macOS Universal DMG와 Windows x64 NSIS 설치 파일을 GitHub Actions 산출물로만 보관합니다. Mac은 DMG 체크섬을 확인하고 읽기 전용으로 마운트해 앱 실행 파일에 `arm64`와 `x86_64`가 모두 있는지 검사합니다. 실행 기록에서 각 산출물을 내려받을 수 있습니다. 업로드가 성공해야 설치 파일이 생성된 것으로 봅니다.

설치 파일 빌드와 [일반 GitHub 다운로드](../.github/workflows/desktop-downloads.yml), [서명 릴리즈](../.github/workflows/desktop-release.yml)는 별도 경로입니다. 버전·태그·환경 승인 조건은 [릴리즈 절차](DESKTOP-RELEASE.md)를 따릅니다. 사용자 자격증명이나 서명키는 파일이나 채팅에 넣지 않습니다.

## Windows 바탕 화면 산책

Windows에서는 집에서 시작하는 작은 창을 씁니다. 책상에 앉은 덱코를 창 밖으로 끌면 별도 확인 없이 **바탕 화면 산책**이 시작됩니다. 시작할 때 자동으로 바탕 화면을 읽지는 않습니다. 산책하는 동안 [Windows UI Automation을 사용하는 코드](../src-tauri/src/windows_walk.rs)가 화면의 아이콘 이름·위치, 창 제목·위치와 작업 표시줄 정보를 읽습니다. 화면을 캡처하거나 키 입력을 기록하지 않습니다. 트레이 메뉴나 덱코 더블클릭으로 집에 돌아오면 조회를 멈춥니다. 종료해도 멈춥니다.

덱코가 발견한 앱의 **열어보기**를 누르면 Windows에서 다시 확인합니다(기본값 ‘아니요’). 현재 조회한 항목 중 Program Files 아래에 설치된 실행 파일만 열 수 있습니다. 바로가기의 인수, 링크, 스크립트나 셸 명령은 실행하지 않고 권한 상승을 요청하지 않습니다. 열 수 없는 아이콘도 산책 목적지가 됩니다. 로컬 오버레이에는 짧은 표시 이름과 해당되는 경우 앱 ID를 전달합니다. 창 제목이나 파일 경로를 마을에 저장하거나 서버로 보내지 않습니다.
