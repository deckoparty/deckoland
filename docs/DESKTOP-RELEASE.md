# Deckoland 데스크톱 릴리즈

공식 데스크톱 채널은 macOS Universal DMG와 Windows x64 NSIS입니다. iOS의 App Store/TestFlight와 웹 배포는 별도입니다.

1. `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, iOS의 `MARKETING_VERSION`을 함께 올립니다. [버전 검사](../scripts/release-version.ts)를 `bun scripts/release-version.ts`로 실행해 현재 소스 버전을 확인합니다. 준비한 태그가 환경 변수 `TAG`에 있다면 `bun scripts/release-version.ts "$TAG"`로 태그가 해당 버전의 `vX.Y.Z`인지 확인합니다. 스테이징은 현재 main의 정확한 커밋을 가리키는 기존 태그만 허용합니다.
2. 저장소 운영자가 릴리즈 담당자만 `v*` 태그를 생성할 수 있고 발행 후 변경·삭제할 수 없도록 저장소 규칙을 설정합니다. `desktop-release` 환경은 배포 브랜치 `main`만 허용합니다. 태그 실행에는 서명 자격 증명이 없으며, 태그와 CI가 검증되면 보호된 main의 릴리즈 작업을 호출합니다. 기존 main 전용 환경에 태그를 추가하지 않습니다. 승인 리뷰를 설정해 아래 자격 증명을 저장합니다. PR에는 이 환경이나 쓰기 토큰을 전달하지 않습니다. 로컬 키를 저장소나 채팅, 워크플로 로그에 넣지 않습니다. 기존 발행 키가 있는지 먼저 확인하고, 없으면 별도 보호 보관소에서 키를 발급하고 백업합니다.
   - 공통: 변수 `DECKOLAND_UPDATER_PUBLIC_KEY`(Tauri .pub 파일 전체 한 줄), 시크릿 `TAURI_SIGNING_PRIVATE_KEY`(Tauri 개인 키 파일 내용), `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. 같은 키쌍을 Mac과 Windows에 사용합니다. 별도 변수 `DESKTOP_AUTO_PUBLISH_ENABLED=true`를 승인하기 전까지는 모든 서명·검증이 성공해도 초안만 남습니다. 공개된 설치본은 이 공개키를 내장하므로 키를 잃거나 교체하면 새 설치본을 수동 설치해야 합니다.
   - Mac: 변수 `MAC_DESKTOP_RELEASE_ENABLED=true`, 시크릿 `MAC_DEVELOPER_ID_P12`, `MAC_DEVELOPER_ID_PASSWORD`, `MAC_DEVELOPER_ID_IDENTITY`, `MAC_NOTARY_KEY_ID`, `MAC_NOTARY_ISSUER_ID`, `MAC_NOTARY_KEY_P8_BASE64`.
   - Windows: 변수 `WINDOWS_DESKTOP_RELEASE_ENABLED=true`, `WINDOWS_SIGNING_THUMBPRINT`, 시크릿 `WINDOWS_SIGNING_PFX`(base64), `WINDOWS_SIGNING_PASSWORD`. 보호용 하드웨어/클라우드 키만 쓸 수 있는 발행자라면 기존 키를 내보내려 하지 말고, 조직의 Authenticode 서명 서비스로 Windows 서명 스크립트를 연결하세요. 검증을 생략하는 우회는 없습니다.
3. 보호된 main의 정확한 성공 CI 커밋에 `vX.Y.Z` 태그를 올렸을 때 **Publish signed desktop release**의 태그 푸시 경로는 GitHub가 그 태그를 보호된 ref로 판정한 경우(`github.ref_protected=true`)에만 실행됩니다. 태그 보호 규칙이 없으면 이 경로를 기대하지 말고, 승인한 main 스케줄러 또는 보호된 main 직접 실행을 사용하세요. 이 main 작업에서도 태그·커밋·CI를 다시 확인합니다. GitHub Actions 토큰으로 만들어져 이벤트가 생략된 태그는 보호된 main에서 같은 태그를 입력해 재시도할 수 있습니다. 앱 소스 버전과 태그가 다르거나 최신 main과 정확히 일치하지 않거나 정확한 main 커밋의 CI가 통과하지 않으면 자격 증명을 쓰기 전에 중단합니다.
4. Mac과 Windows에서 Installed release A → next signed release B를 확인합니다. 초안과 실험 파일을 정식 Latest로 올리지 말고, 같은 키와 절차의 격리된 테스트 채널에서 먼저 확인하세요. B가 준비되는 동안 A에서 마을을 계속 플레이할 수 있어야 하며, 정상 종료 후 다시 직접 열었을 때만 B가 실행되어야 합니다. 공유 또는 혼자 월드 저장, 게이트키퍼/SmartScreen, 프로세스가 강제 종료되지 않는지 확인합니다. 다운로드한 DMG 안에서 실행하지 말고 먼저 응용 프로그램 폴더에 복사합니다.
5. 환경 승인을 받은 워크플로는 두 플랫폼의 OS 서명, 버전에 결합된 Tauri 서명, 세 아키텍처용 업데이트 매니페스트와 업로드 체크섬을 검증합니다. 테스트 빌드나 서명 없는 파일은 올리지 않습니다. 업로드 후 원격 파일의 SHA-256과 현재 태그/메인 커밋을 재확인한 경우에만 초안을 남깁니다. 정식 자동 공개가 활성화된 이후에는 그 초안을 `Deckoland vX.Y.Z` 정식 Latest로 공개합니다. 자산 업로드가 중간에 실패하면 같은 태그에 남아 있는 초안을 자동 덮어쓰거나 삭제하지 않습니다. 담당자가 GitHub Releases에서 정확한 태그·커밋을 확인한 뒤, 본인이 관리하는 불완전한 미공개 초안인 경우에만 삭제하고(태그는 보존) 보호된 main에서 같은 태그로 다시 실행하세요. 이미 공개됐거나 출처를 모르는 초안·자산은 그대로 두고 원인을 확인하세요. GitHub의 `releases/latest/download/latest.json`이 맞는 JSON으로 연결되는지, 세 플랫폼의 서명과 아티팩트가 모두 내려오는지 확인합니다. 이전 설치본에 오류가 있으면 업데이트 피드를 오염시키지 말고 올바르게 서명한 더 높은 버전을 내세요.

## 검증된 새 버전 태그도 자동으로 만들기

저장소의 비밀이 아닌 변수 `DESKTOP_AUTO_SCHEDULE_ENABLED=true`를 승인하면 main CI가 성공할 때 **Announce a reviewed desktop version**이 실행됩니다. 승인된 `desktop-release` 환경에서 양쪽 OS 서명이 켜져 있고 Tauri 업데이트 공개키가 설정돼 있을 때만 태그 후보를 확인합니다. 현재 main과 정확히 같은 SHA의 실제 CI와 집계 검사만 인정합니다. 앱 소스에 이미 반영된 새 버전이 기존 태그보다 높을 때만 `vX.Y.Z` 태그를 한 번 만들고 main의 릴리즈 워크플로를 호출합니다. 태그 규칙이 GitHub Actions 토큰의 생성을 차단하면 실패로 멈추며, 규칙 우회나 PAT를 쓰지 않습니다. 이미 있는 태그는 덮어쓰지 않습니다. 태그를 만든 뒤 일시적으로 작업을 호출하지 못하면 재시도하며, 같은 SHA의 같은 태그에 작업 기록이나 릴리즈가 없을 때만 CI 재실행으로 복구합니다. 작업이 이미 실패·취소된 경우에는 보호된 main에서 **Publish signed desktop release**를 같은 태그로 직접 다시 실행하세요. 실행 중이거나 성공한 작업이 있으면 중복 실행되지 않습니다.

Decko의 매 병합 패치 버전 증가와 달리, 덱코랜드는 **검토하여 올린 소스 버전만 자동으로 태그**로 만듭니다. 게임 변경마다 새 버전을 만들거나 iOS 버전을 자동 수정하지 않습니다. 태그 자동 생성과 별개로 `DESKTOP_AUTO_PUBLISH_ENABLED`가 꺼져 있으면 검증이 성공해도 GitHub에는 초안만 남습니다.

## 일반 GitHub 다운로드 (인앱 업데이트와 별도)

`DESKTOP_DOWNLOADS_ENABLED=true`를 승인한 경우에만 **Publish desktop GitHub downloads**가 작동합니다. 쓰기 작업은 보호된 main만 허용하는 `desktop-downloads` 환경에서 실행합니다. 이 기능이 main에 들어간 시점 이후의 실제 PR 병합 커밋을 첫 부모 기록에서 찾습니다. 마지막 공개판 이후 데스크톱 소스가 바뀌었고 정확한 보호된 main CI를 통과한 가장 새 커밋을 고르므로, 연달아 병합된 PR을 한 버전에 묶습니다. 문서만 바뀌면 버전을 만들지 않지만, 다른 데스크톱 변경과 같은 판에 포함될 수 있습니다. 웹 운영 배포 성공까지 요구하지 않습니다. 설치 파일을 빌드하는 중 더 새 커밋이 들어오면, 현재 후보가 보호된 main의 조상이고 원래 통과한 CI 및 버전 예약이 유효할 때만 현재 판을 마저 공개합니다. 새 변경은 다음 검사에서 처리합니다. 더 새 판이 이미 공개됐다면 이전 빌드는 Latest를 덮지 못합니다.

CI 완료, 예약 실행, 수동 실행 중 어떤 경우든 마지막 공개판부터 다시 확인합니다. 병합 큐가 중간 커밋의 정확한 CI를 생략했다면 그 커밋을 따로 릴리즈하지 않고, 나중에 같은 변경을 포함한 정확한 보호된 main 검사 통과본으로 묶습니다. 기존 릴리즈에 `latest.json`이 있으면 이 경로로 Latest를 변경하지 않습니다. 서명 업데이트 환경과 키는 공유하지 않습니다.

빌드 번호는 검토된 소스 버전과 GitHub 태그·릴리즈 중 가장 높은 정식 SemVer의 다음 패치입니다. 태그는 검토된 소스 커밋을 가리킵니다. CI는 별도 체크아웃에서 `bun scripts/desktop-download-version.ts stamp <sourceVersion> <desktopVersion>`으로 package/Cargo/Cargo.lock/Tauri의 데스크톱 버전을 맞춘 뒤 빌드합니다. main이나 iOS 버전은 수정하지 않습니다. 같은 바이너리 버전을 재현하려면 태그를 체크아웃하고 `BUILD-INFO.json`의 두 버전으로 위 명령을 실행하세요. 소스와 설치 파일 체크섬은 릴리즈에 포함됩니다.

`Deckoland vX.Y.Z` Latest는 초기에는 **미서명 Windows x64 수동 다운로드**만 제공합니다. Windows SmartScreen 경고가 나올 수 있습니다. Mac은 서명·공증한 동일 버전의 DMG를 기존 Mac Studio 경로로 별도 검증하기 전까지 올리지 않습니다. 공증을 마쳤을 때 담당자가 해당 릴리즈에 Mac 파일과 체크섬을 별도로 첨부합니다. 서명된 업데이트 매니페스트나 자동 업데이트는 이 경로에서 발행하지 않습니다. 다운로드 워크플로는 아직 공개되지 않은 초안에 소스·기준 릴리즈·CI·원본 빌드 번호와 파일 해시를 먼저 기록합니다. 업로드나 공개 단계가 끊겨도 다음 실행에서 기존 원본 아티팩트를 다시 받아 검증하고, 정상적으로 올라간 파일은 재사용하며 누락된 파일만 올립니다. 원본 아티팩트가 만료됐거나 GitHub에 불완전한 파일 항목이 남았거나, 다른 작성자의 초안 또는 기존 태그와 충돌하면 그대로 중단합니다. 운영자가 확인하기 전에는 태그, 초안, 파일을 삭제하거나 덮어쓰지 않습니다.
