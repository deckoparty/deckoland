# Deckoland 데스크톱 릴리즈

공식 데스크톱 채널은 macOS Universal DMG와 Windows x64 NSIS입니다. iOS의 App Store/TestFlight와 웹 배포는 별도입니다.

1. `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, iOS의 `MARKETING_VERSION`을 함께 올립니다. 현재 시작점은 `1.0.1`이고 배포할 태그는 `desktop-v1.0.1`입니다. `bun scripts/release-version.ts desktop-v1.0.1`으로 소스와 태그를 확인합니다. 스테이징은 현재 main의 정확한 커밋을 가리키는 기존 태그만 허용합니다.
2. 저장소 운영자가 승인 리뷰와 main만 허용하도록 보호한 `desktop-release` 환경에서 아래 설정을 제공합니다. 로컬 키를 저장소나 채팅, 워크플로 로그에 넣지 않습니다. 기존 발행 키가 있는지 먼저 확인하고, 없으면 별도 보호 보관소에서 키를 발급하고 백업합니다.
   - 공통: 변수 `DECKOLAND_UPDATER_PUBLIC_KEY`(Tauri .pub 파일 전체 한 줄), 시크릿 `TAURI_SIGNING_PRIVATE_KEY`(Tauri 개인 키 파일 내용), `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. 같은 키쌍을 Mac과 Windows에 사용합니다. 공개된 설치본은 이 공개키를 내장하므로 키를 잃거나 교체하면 새 설치본을 수동 설치해야 합니다.
   - Mac: 변수 `MAC_DESKTOP_RELEASE_ENABLED=true`, 시크릿 `MAC_DEVELOPER_ID_P12`, `MAC_DEVELOPER_ID_PASSWORD`, `MAC_DEVELOPER_ID_IDENTITY`, `MAC_NOTARY_KEY_ID`, `MAC_NOTARY_ISSUER_ID`, `MAC_NOTARY_KEY_P8_BASE64`.
   - Windows: 변수 `WINDOWS_DESKTOP_RELEASE_ENABLED=true`, `WINDOWS_SIGNING_THUMBPRINT`, 시크릿 `WINDOWS_SIGNING_PFX`(base64), `WINDOWS_SIGNING_PASSWORD`. 보호용 하드웨어/클라우드 키만 쓸 수 있는 발행자라면 기존 키를 내보내려 하지 말고, 조직의 Authenticode 서명 서비스로 Windows 서명 스크립트를 연결하세요. 검증을 생략하는 우회는 없습니다.
3. GitHub Actions에서 **Stage signed desktop update**를 main에서 실행합니다. 정상인 경우 확인된 OS 서명, Mac archive와 Windows installer의 버전에 결합된 Tauri 서명, 세 아키텍처용 `latest.json`, `SHA256SUMS`를 포함한 비공개 초안 한 개만 만듭니다. 설치 파일과 매니페스트를 바꿔치기하거나 이미 같은 버전을 발행한 경우에는 새 버전을 올려야 합니다.
4. Mac과 Windows에서 Installed release A → next signed release B를 확인합니다. 초안과 실험 파일을 정식 Latest로 올리지 말고, 같은 키와 절차의 격리된 테스트 채널에서 먼저 확인하세요. B가 준비되는 동안 A에서 마을을 계속 플레이할 수 있어야 하며, 정상 종료 후 다시 직접 열었을 때만 B가 실행되어야 합니다. 공유 또는 혼자 월드 저장, 게이트키퍼/SmartScreen, 프로세스가 강제 종료되지 않는지 확인합니다. 다운로드한 DMG 안에서 실행하지 말고 먼저 응용 프로그램 폴더에 복사합니다.
5. 검수 승인 후 GitHub Release 초안을 정식 Latest로 발행합니다. GitHub의 `releases/latest/download/latest.json`이 맞는 JSON으로 연결되는지, 세 플랫폼의 서명과 아티팩트가 모두 내려오는지 확인합니다. 이전 설치본에 오류가 있으면 업데이트 피드를 오염시키지 말고 올바르게 서명한 더 높은 버전을 내세요.
