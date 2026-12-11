# 덱코랜드 iPhone 앱

Capacitor와 Swift Package Manager를 사용하는 iPhone 타깃이다. 게임과 에셋을 앱에 포함한다. 혼자 마을은 네트워크 없이 만들고 열 수 있다. 공유 마을은 인터넷을 사용하며, 운영 빌드는 `https://land.decko.party`의 같은 서버로 접속한다. 초대 링크 복사와 별도로 iOS 시스템 공유창을 제공한다.

## 빌드와 테스트

```sh
bun install --frozen-lockfile
bun run check
bun test
bun run build:ios
open ios/App/App.xcodeproj
```

Xcode에서 iPhone 시뮬레이터를 선택해서 실행한다. `DECKO_IOS_TEST_PORT`를 지정하지 않은 빌드가 운영 서버를 향한다. 로컬 접속 검증이 필요할 때만 `DECKO_IOS_TEST_PORT`로 시뮬레이터 빌드를 만들고, 같은 포트의 로컬 Wrangler를 `--infer-origin-from-routes=false --ip 127.0.0.1 --var IOS_SIMULATOR:1`로 실행한다. 이 변수와 로컬 주소가 들어간 빌드를 배포하지 않는다. 앱 아이콘과 첫 부팅 색상은 `swift scripts/ios-art.swift ios/App/App/Assets.xcassets`로 다시 만들 수 있다.

`deckoland://invite?space=CODE`는 기기 테스트용이며 인증 자격이나 세션을 전달하지 않는다. 공유되는 초대 링크는 기존 HTTPS 주소다. 배포 팀이 정해지면 앱에 Associated Domains를 추가하고 서버에서 실제 팀 ID와 번들 ID를 연결한 AASA를 제공한 뒤, Safari/메시지에서 앱을 닫은 상태와 연 상태를 모두 검증한다.

## TestFlight와 App Store 제출 전

- 배포자 Apple Developer 팀을 확인하고 Xcode 서명과 App Store Connect 앱 레코드를 준비한다. 예정 번들 ID는 `party.decko.land`이며 아직 배포 팀에 등록되었다고 가정하지 않는다. 시뮬레이터 빌드는 TestFlight에 올릴 수 있는 배포용 아카이브가 아니다.
- 이 앱의 저장소는 Safari와 분리되어 있다. Safari의 브라우저 저장이나 게스트 자격을 자동으로 가져오지 않는다. 이미 웹에 있는 주민을 다시 만들지 않고 이어 하도록, 계정 연결 또는 별도 기기 이동 절차를 운영 서버와 실기기에서 검증한 뒤 제공한다. Google 로그인은 내장 웹뷰에서 열지 않는다. 소셜 로그인을 앱에서 제공할 때 Apple 심사 지침 4.8도 적용 여부를 확인한다.
- 공유 마을의 채팅과 우편은 이용자 작성 콘텐츠다. 공개 심사 전 신고·차단·부적절한 콘텐츠 처리와 운영 연락처를 실제로 갖춘다. 앱 계정 생성 기능을 제공할 때는 앱 안에서 삭제를 신청할 수 있도록 한다. 개인정보 처리방침, App Privacy 응답, 연령 등급, 지원 URL과 iPhone 스크린샷을 사실에 맞게 준비한다.
- 기기에서 로그인/재접속, 웹과 앱 간 같은 주민 확인, 기존 마을 초대, 공유창 취소, 앱 복귀, 느린 연결, 세로와 가로 레이아웃을 확인한다. 서명된 배포 아카이브로 TestFlight 내부 검증을 거쳐 제출한다.

### 암호화 사용 신고

iPhone 번들의 HTTPS·WSS 전송과 브라우저 인증은 Apple WebKit/운영체제 기능에 맡긴다. 클라이언트의 SimpleWebAuthn은 자격 증명 API를 호출하는 래퍼이며 자체 암호화 구현이 아니다. `jose` 등 서버 인증 코드는 iPhone 번들에 포함되지 않는다. 따라서 `Info.plist`의 `ITSAppUsesNonExemptEncryption`은 `false`다. 네이티브 SDK 또는 암호화 의존성을 새로 추가할 경우 이 판정을 다시 확인한다. [Apple의 신고 기준](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/)을 참고한다.

공식 참고: [Capacitor iOS](https://capacitorjs.com/docs/ios), [iOS 앱 업로드](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/), [Apple 심사 지침](https://developer.apple.com/app-store/review/guidelines/).


## GitHub Actions

관련 파일을 변경한 PR과 일반 Native app builds는 서명 없이 iPhone 시뮬레이터 앱을 빌드한다. main 웹 배포 성공 뒤에는 CI가 iPhone app을 최상위 워크플로로 따로 실행해 시뮬레이터를 검사한다. 웹 배포에는 이 잡의 성공을 요구하지 않는다. Deckoland-iPhone-simulator-not-installable-on-device 아티팩트는 시뮬레이터에서만 실행된다. 웹 배포와 모바일 아카이브는 별개다.

서명된 내부 TestFlight 업로드는 main 웹 배포 성공 뒤 같은 커밋의 iPhone 시뮬레이터 검사를 통과하면 자동 실행한다. PR과 Native app builds 수동 단독 실행에는 서명 권한이 없다. 필요할 때는 main의 iPhone app 워크플로우에서 업로드를 직접 요청할 수 있다. 자동 경로는 CI 실행 번호와 SHA를 대조하고 deploy와 Queue iPhone TestFlight가 모두 성공한 경우에만 서명한다. 두 경로 모두 app-store-production 환경의 main 제한과 환경 변수 IOS_TESTFLIGHT_ENABLED=true가 필요하다. 끄면 자동 실행은 서명을 건너뛴다. 업로드는 한 번에 하나만 진행하고 이미 뒤처진 main 커밋은 올리지 않는다. 환경 시크릿 APPLE_TEAM_ID, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8_BASE64는 해당 배포 팀이 관리한다. 시크릿이 누락되면 값을 노출하지 않고 누락된 이름만 기록하고 번들링 전에 중단한다. 키는 일회용 러너의 임시 경로에서만 사용한다. 필요한 인증서·권한, App Store Connect 앱 레코드 및 최신 계약 동의가 없으면 이 잡은 성공할 수 없다. 기본 업로드 빌드는 TestFlight 내부 테스트 전용이며, 외부 테스터나 App Store에 배포할 수 없다.

### 서명 실패 시 복구

`Choose a certificate to revoke` 또는 `No profiles for 'party.decko.land'`가 나오면 웹 배포를 다시 실행하지 않습니다. iPhone 워크플로의 archive 단계가 Apple 서명에서 중단된 것이며, 같은 설정으로 재시도해도 해결되지 않을 수 있습니다.

1. Apple Developer 팀 관리자와 `party.decko.land`에 쓰는 인증서·프로파일의 소유자와 만료일을 확인합니다. 사용처를 모르는 인증서는 폐기하지 않고, 다른 앱의 프로파일도 재사용하지 않습니다.
2. 일회용 CI 러너에서 매번 새 인증서를 만들지 않도록 해당 팀의 승인된 배포 인증서와 개인 키, 이 번들 ID의 App Store Connect 프로비저닝 프로파일을 CI에서 재사용하는 방식을 준비합니다. 자격은 `app-store-production` 환경에만 등록하고 PR이나 로그로 옮기지 않습니다.
3. 설정을 고친 뒤 현재 `main`의 `iPhone app`을 `upload_testflight=true`로 실행합니다. 서명·업로드 성공과 App Store Connect의 내부 테스트 빌드 표시를 모두 확인한 뒤 복구 완료로 기록합니다. 외부 배포는 아래 절차로 따로 진행합니다.

### External beta builds (manual only)

The first external beta is a separate **offline solo** iPhone bundle. It saves
and resumes villages locally. There are no shared villages, invitations,
multiplayer chat, mail, or online sign-in in this bundle; native invite links
are ignored and a Content Security Policy blocks browser connections. This
is the same limitation for the reviewer and every tester. The normal internal
iPhone build still supports online villages.

After verifying that the review information accurately describes this offline
scope and provides working contact details, an authorized maintainer can set
`IOS_EXTERNAL_TESTFLIGHT_ENABLED=true` in the protected `app-store-production`
environment and manually run `iPhone app` on main with both `upload_testflight`
and `external_testflight` enabled. The existing `IOS_TESTFLIGHT_ENABLED` gate
still applies. Automated uploads and ordinary manual uploads stay internal-only
and all signing jobs use the same build-number sequence and upload queue.

An externally eligible upload does not add a build to an external group, submit
it for Beta App Review, or activate a public link. Do these separately in App
Store Connect, and do not share the link until the first externally eligible
build is approved. See [Apple's external testing guide](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers).
