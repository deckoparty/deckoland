# Deckoland 데스크톱 릴리즈

공식 데스크톱 채널은 macOS Universal DMG와 Windows x64 NSIS입니다. iOS의 App Store/TestFlight와 웹 배포는 별도입니다.

1. `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, iOS의 `MARKETING_VERSION`을 함께 올립니다. 현재 시작점은 `1.0.1`이고 배포할 태그는 `v1.0.1`입니다. `bun scripts/release-version.ts v1.0.1`으로 소스와 태그를 확인합니다. 스테이징은 현재 main의 정확한 커밋을 가리키는 기존 태그만 허용합니다.
2. 저장소 운영자가 릴리즈 담당자만 `v*` 태그를 생성할 수 있고 발행 후 변경·삭제할 수 없도록 저장소 규칙을 설정합니다. `desktop-release` 환경은 배포 브랜치 `main`만 허용합니다. 태그 실행에는 서명 자격 증명이 없으며, 태그와 CI가 검증되면 보호된 main의 릴리즈 작업을 호출합니다. 기존 main 전용 환경에 태그를 추가하지 않습니다. 승인 리뷰를 설정해 아래 자격 증명을 저장합니다. PR에는 이 환경이나 쓰기 토큰을 전달하지 않습니다. 로컬 키를 저장소나 채팅, 워크플로 로그에 넣지 않습니다. 기존 발행 키가 있는지 먼저 확인하고, 없으면 별도 보호 보관소에서 키를 발급하고 백업합니다.
   - 공통: 변수 `DECKOLAND_UPDATER_PUBLIC_KEY`(Tauri .pub 파일 전체 한 줄), 시크릿 `TAURI_SIGNING_PRIVATE_KEY`(Tauri 개인 키 파일 내용), `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. 같은 키쌍을 Mac과 Windows에 사용합니다. 별도 변수 `DESKTOP_AUTO_PUBLISH_ENABLED=true`를 승인하기 전까지는 모든 서명·검증이 성공해도 초안만 남습니다. 공개된 설치본은 이 공개키를 내장하므로 키를 잃거나 교체하면 새 설치본을 수동 설치해야 합니다.
   - Mac: 변수 `MAC_DESKTOP_RELEASE_ENABLED=true`, 시크릿 `MAC_DEVELOPER_ID_P12`, `MAC_DEVELOPER_ID_PASSWORD`, `MAC_DEVELOPER_ID_IDENTITY`, `MAC_NOTARY_KEY_ID`, `MAC_NOTARY_ISSUER_ID`, `MAC_NOTARY_KEY_P8_BASE64`.
   - Windows: 변수 `WINDOWS_DESKTOP_RELEASE_ENABLED=true`, `WINDOWS_SIGNING_THUMBPRINT`, 시크릿 `WINDOWS_SIGNING_PFX`(base64), `WINDOWS_SIGNING_PASSWORD`. 보호용 하드웨어/클라우드 키만 쓸 수 있는 발행자라면 기존 키를 내보내려 하지 말고, 조직의 Authenticode 서명 서비스로 Windows 서명 스크립트를 연결하세요. 검증을 생략하는 우회는 없습니다.
3. 보호된 main의 정확한 성공 CI 커밋에 `vX.Y.Z` 태그를 올리면 **Publish signed desktop release**가 자동으로 main의 릴리즈 작업을 호출합니다. 이 main 작업에서도 태그·커밋·CI를 다시 확인합니다. GitHub Actions 토큰으로 만들어져 이벤트가 생략된 태그는 보호된 main에서 같은 태그를 입력해 재시도할 수 있습니다. 앱 소스 버전과 태그가 다르거나 최신 main과 정확히 일치하지 않거나 정확한 main 커밋의 CI가 통과하지 않으면 자격 증명을 쓰기 전에 중단합니다.
4. Mac과 Windows에서 Installed release A → next signed release B를 확인합니다. 초안과 실험 파일을 정식 Latest로 올리지 말고, 같은 키와 절차의 격리된 테스트 채널에서 먼저 확인하세요. B가 준비되는 동안 A에서 마을을 계속 플레이할 수 있어야 하며, 정상 종료 후 다시 직접 열었을 때만 B가 실행되어야 합니다. 공유 또는 혼자 월드 저장, 게이트키퍼/SmartScreen, 프로세스가 강제 종료되지 않는지 확인합니다. 다운로드한 DMG 안에서 실행하지 말고 먼저 응용 프로그램 폴더에 복사합니다.
5. 환경 승인을 받은 워크플로는 두 플랫폼의 OS 서명, 버전에 결합된 Tauri 서명, 세 아키텍처용 업데이트 매니페스트와 업로드 체크섬을 검증합니다. 테스트 빌드나 서명 없는 파일은 올리지 않습니다. 업로드 후 원격 파일의 SHA-256과 현재 태그/메인 커밋을 재확인한 경우에만 초안을 남깁니다. 정식 자동 공개가 활성화된 이후에는 그 초안을 `Deckoland vX.Y.Z` 정식 Latest로 공개합니다. 중간 실패로 초안만 남으면 원인을 확인한 뒤 미공개 초안을 정리하고 다시 실행합니다. GitHub의 `releases/latest/download/latest.json`이 맞는 JSON으로 연결되는지, 세 플랫폼의 서명과 아티팩트가 모두 내려오는지 확인합니다. 이전 설치본에 오류가 있으면 업데이트 피드를 오염시키지 말고 올바르게 서명한 더 높은 버전을 내세요.

## 검증된 새 버전 태그도 자동으로 만들기

저장소의 비밀이 아닌 변수 `DESKTOP_AUTO_SCHEDULE_ENABLED=true`를 승인하면 main CI가 성공할 때 **Announce a reviewed desktop version**이 실행됩니다. 승인된 `desktop-release` 환경에서 양쪽 OS 서명이 켜져 있고 Tauri 업데이트 공개키가 설정돼 있을 때만 태그 후보를 확인합니다. 현재 main과 정확히 같은 SHA의 실제 CI와 집계 검사만 인정합니다. 앱 소스에 이미 반영된 새 버전이 기존 태그보다 높을 때만 `vX.Y.Z` 태그를 한 번 만들고 main의 릴리즈 워크플로를 호출합니다. 태그 규칙이 GitHub Actions 토큰의 생성을 차단하면 실패로 멈추며, 규칙 우회나 PAT를 쓰지 않습니다. 이미 있는 태그는 덮어쓰지 않습니다.

Decko의 매 병합 패치 버전 증가와 달리, 덱코랜드는 **검토하여 올린 소스 버전만 자동으로 태그**로 만듭니다. 게임 변경마다 새 버전을 만들거나 iOS 버전을 자동 수정하지 않습니다. 태그 자동 생성과 별개로 `DESKTOP_AUTO_PUBLISH_ENABLED`가 꺼져 있으면 검증이 성공해도 GitHub에는 초안만 남습니다.
