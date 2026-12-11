# 덱코랜드 데스크톱

Tauri 2와 운영체제의 WebView를 사용합니다. 앱을 열면 Phaser 혼자 마을이 먼저 나오며 네트워크 없이도 플레이할 수 있습니다. 저장은 이 기기의 앱에 남습니다. 브라우저 공유 마을과 자동으로 합쳐지지 않습니다. 시작 화면이나 앱 메뉴에서 **온라인 마을 · 브라우저에서 열기**를 선택하면 운영 사이트가 기본 브라우저에 열립니다. 공유 마을과 Google 로그인은 브라우저에서 사용할 수 있으며 데스크톱 앱 창 안에서는 지원하지 않습니다.

앱 메뉴의 **작은 덱코 띄우기**는 게임과 별개인 작고 가벼운 창입니다. 덱코가 마우스에 반응하고 항상 위에 표시되며, 작은 창을 닫아도 마을에는 영향이 없습니다. 데스크톱을 돌아다니거나 다른 앱 위로 캐릭터가 이동하는 기능은 아닙니다.

게임·동반자 WebView에는 외부 페이지를 띄우거나 새 창을 열 수 있는 경로가 없습니다. 앱의 정해진 온라인 마을 링크만 운영체제에 넘깁니다. WebView에 파일·셸·브라우저 열기 권한을 주지 않고, JS 명령과 원격 권한도 등록하지 않습니다. 데스크톱 빌드는 Worker 및 iOS 빌드 산출물을 건드리지 않습니다.

## 로컬 빌드

Bun, Node, Rust, 각 OS의 Tauri 시스템 의존성이 필요합니다. macOS에서 유니버설 빌드를 하려면 Xcode 도구와 Apple Silicon·Intel Rust 타깃을 설치합니다. Windows에서는 Visual Studio C++ 빌드 도구와 WebView2가 필요합니다. [Tauri 플랫폼 요구사항](https://v2.tauri.app/start/prerequisites/)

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

[Desktop installers](../.github/workflows/desktop.yml)는 앱을 대상별로 빌드해 macOS Universal DMG와 Windows x64 NSIS 설치 파일을 GitHub Actions 산출물로만 보관합니다. 실행 기록에서 각 산출물을 내려받을 수 있습니다. 업로드가 성공해야 설치 파일이 생성된 것으로 봅니다.

이 워크플로에는 서명·공증·자동 업데이트·GitHub Release 게시가 없습니다. 정식 공개용 배포는 macOS Developer ID 서명·공증, Windows 코드 서명, 실제 기기에서 설치·실행 확인을 통과한 뒤에 합니다. 사용자 자격증명이나 서명키는 이 저장소에 넣지 않습니다.
