# 덱코랜드 데스크톱

Tauri 2와 운영체제의 WebView를 사용합니다. 앱을 열면 Phaser 혼자 마을이 먼저 나오며 네트워크 없이도 플레이할 수 있습니다. 저장은 이 기기의 앱에 남습니다. 브라우저 공유 마을과 자동으로 합쳐지지 않습니다. 시작 화면이나 앱 메뉴에서 **온라인 마을 · 브라우저에서 열기**를 선택하면 운영 사이트가 기본 브라우저에 열립니다. 공유 마을과 Google 로그인은 브라우저에서 사용할 수 있으며 데스크톱 앱 창 안에서는 지원하지 않습니다.

앱 메뉴의 **작은 덱코 띄우기**는 게임과 별개인 작고 가벼운 창입니다. 작은 집 안의 덱코에게 마우스나 키보드로 인사하면 덱코가 하트를 보여 줍니다. 이 창은 항상 위에 표시되며, 인사하거나 창을 닫아도 마을 저장에는 영향이 없습니다. **덱코 산책 시작·계속**을 고르면 별도의 투명 덱코가 모니터의 작업 영역 안을 천천히 걷습니다. 산책 덱코 아래의 앱은 그대로 클릭할 수 있습니다. 메뉴에서 멈추거나 닫을 수 있고, 게임 창을 닫으면 산책도 끝납니다. 사용자가 켜기 전에는 시작하지 않으며 화면이나 키보드는 읽지 않습니다.

게임·동반자 WebView에는 외부 페이지를 띄우거나 새 창을 열 수 있는 경로가 없습니다. 앱의 정해진 온라인 마을 링크만 운영체제에 넘깁니다. WebView에 파일·셸·브라우저 열기 권한을 주지 않고, JS 명령과 원격 권한도 등록하지 않습니다. 데스크톱 빌드는 Worker 및 iOS 빌드 산출물을 건드리지 않습니다.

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

[Native app builds](../.github/workflows/native.yml)는 관련 파일을 변경한 PR과 main 웹 배포 성공 후 [Desktop installers](../.github/workflows/desktop.yml)를 호출합니다. 웹 배포를 기다리게 하지 않고 앱을 대상별로 빌드해 macOS Universal DMG와 Windows x64 NSIS 설치 파일을 GitHub Actions 산출물로만 보관합니다. 실행 기록에서 각 산출물을 내려받을 수 있습니다. 업로드가 성공해야 설치 파일이 생성된 것으로 봅니다.

자동 빌드는 테스트 설치 파일만 보관합니다. Mac 정식 배포 준비는 Stage signed Mac release를 승인된 desktop-release 환경에서 수동 실행합니다. main의 정확한 커밋에 패키지 버전과 같은 desktop-vX.Y.Z 태그가 있어야 하고, MAC_DESKTOP_RELEASE_ENABLED와 이 저장소의 배포 팀이 관리하는 Developer ID·공증 시크릿이 필요합니다. 서명, 공증 및 체크섬 검증이 모두 끝난 DMG만 GitHub 릴리즈 초안으로 올라가며 자동 공개하지 않습니다. Windows 설치 파일은 별도의 Windows 코드 서명을 연결하기 전까지 테스트용입니다. 사용자 자격증명이나 서명키는 파일이나 채팅에 넣지 않습니다.

## Windows: compact house and desktop walk

On Windows the app opens a smaller, house-first window. **바탕 화면 산책**
asks permission for each session. In that session Windows UI Automation reads
visible icon names/positions, top-level window titles/positions, and the taskbar
so Decko can stroll and perch. No screenshots, keyboard polling, process-memory
writes, uploads, local files or startup scan. The native tray or double-clicking
Decko brings it home and stops the scanner; exit also stops it. This feature
does not change saved villages or the ordinary Windows/macOS pet menus.
The compact view is independent of the fullscreen public web/iPhone builds.

Decko can ask to open an app it sees. Clicking **열어보기** opens a separate
Windows confirmation (default No), and the app opens only if the scanned ID is
still current and identifies an installed executable under Program Files. It
never runs shortcut arguments, links, scripts or shell commands, and never
requests elevation. Unsupported icons still make walking destinations. Private
titles and paths are not persisted or transmitted; only short display titles
and the optional validated integer app ID reach the local overlay.
