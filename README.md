# 할 일과 노트

할 일과 노트를 한곳에서 쓰고, 안드로이드 폰과 PC가 서로 동기화되는 개인용 웹앱입니다. 공책처럼 생겼고, 설치해서 앱처럼 쓸 수 있습니다.

- 할 일: 마감일, 반복(매일·평일·매주·매월), 완료와 되돌리기
- 노트: 자동 저장, 책갈피, 할 일과 서로 연결
- 폴더와 태그, 검색, 여러 개 한꺼번에 옮기기·지우기
- 다크 모드, 오프라인 사용
- 안드로이드 앱과 홈 화면 위젯 (`android/`)

만든 도구: HTML·CSS·JavaScript(빌드 도구 없음), Firebase(Hosting, Firestore, Google 로그인)

## 다른 분이 이 앱을 쓰려면

**[지금 배포된 앱](https://todo-note-45340.firebaseapp.com)은 만든 사람의 계정만 쓸 수 있습니다.** 다른 계정으로 로그인하면 내용을 저장할 수 없습니다. 아래 순서대로 자기 Firebase에 올리면 자기만의 앱이 생깁니다. Firebase 무료 요금제(Spark)로 충분하고 카드 등록은 필요 없습니다.

준비물: Google 계정, [Node.js LTS](https://nodejs.org), [Git](https://git-scm.com)

### 1. 코드 받기
```
git clone https://github.com/bkj1021-kr/todo-note.git
cd todo-note
npm install
npm run login
```
Windows PowerShell에서 실행이 막히면 `npm` 대신 `npm.cmd`, `npx` 대신 `npx.cmd` 를 쓰세요.

### 2. Firebase 프로젝트 만들기
1. [Firebase 콘솔](https://console.firebase.google.com)에서 새 프로젝트를 만듭니다. Google 애널리틱스는 꺼도 됩니다.
2. 프로젝트 설정에서 **프로젝트 ID**를 확인합니다. (예: `my-todo-1a2b3`)
3. **Authentication → 시작하기 → 로그인 방법**에서 **Google**을 켭니다.

### 3. 프로젝트 ID 바꾸기
아래 두 파일의 `todo-note-45340` 을 자기 프로젝트 ID로 바꿉니다.

| 파일 | 바꿀 곳 |
|---|---|
| `.firebaserc` | `"default": "todo-note-45340"` |
| `firebase.json` | `frame-src` 뒤의 `https://todo-note-45340.firebaseapp.com` |

데이터베이스 위치는 서울(`asia-northeast3`)입니다. 다른 곳을 원하면 배포하기 전에 `firebase.json` 의 `location` 을 바꾸세요. 한 번 만들면 바꿀 수 없습니다.

### 4. 웹 앱 등록하고 배포하기
```
npx firebase apps:create WEB todo-note
npm run deploy
```
처음 배포할 때 Firestore를 켜는 중이라 403 오류가 날 수 있습니다. 1~2분 뒤 `npm run deploy` 를 다시 실행하세요.

### 5. 내 계정만 허용하기
1. `https://내-프로젝트-ID.firebaseapp.com` 을 열고 Google로 로그인합니다. 아직은 "이 계정은 이 앱을 쓸 수 없어요"라고 나오는 것이 정상입니다.
2. Firebase 콘솔 **Authentication → 사용자**에서 방금 로그인한 계정의 **사용자 UID**를 복사합니다.
3. `firestore.rules` 의 `owner()` 안에 있는 값을 그 UID로 바꿉니다.
4. `npm run deploy` 를 다시 실행하고 앱을 새로 엽니다.

UID는 비밀번호가 아니라서 공개 저장소에 올라가도 다른 사람이 로그인할 수 없습니다.

## 기기에 설치
Chrome에서 앱 주소를 열고, 메뉴에서 같은 Google 계정으로 로그인한 다음 설치합니다.
- 안드로이드: Chrome 메뉴(⋮) → 홈 화면에 추가 → 설치
- PC: 주소창 오른쪽의 설치 아이콘

## 안드로이드 앱과 위젯
웹앱은 홈 화면 위젯을 만들 수 없어서 `android/` 에 안드로이드 앱이 따로 있습니다. 앱을 열면 웹앱의 "전체" 화면(폴더, 할 일, 노트)이 바로 나옵니다. 위젯은 끝내지 않은 할 일만 모두 보여 주고, 위젯에서 바로 완료할 수 있습니다. 위젯 설정과 로그아웃은 앱 아이콘을 길게 누르면 나옵니다. 약 15분마다 새로 받고, 새로고침 버튼을 누르면 바로 받습니다.

자기 Firebase로 쓰려면 직접 빌드해야 합니다. JDK 17 이상과 Android SDK가 필요합니다.
1. 서명 키를 만듭니다. 비밀번호는 직접 정하세요. 키를 잃어버리면 앱을 업데이트할 수 없으니 저장소 밖에 잘 보관합니다.
   ```
   keytool -genkeypair -keystore todo-note-widget.jks -alias widget -keyalg RSA -keysize 3072 -validity 12000
   keytool -list -v -keystore todo-note-widget.jks -alias widget
   ```
2. 사용자 폴더의 `.android/todo-note-widget.properties` 에 `storeFile=키 파일 경로` 와 `password=비밀번호` 를 한 줄씩 적습니다. 경로는 `/` 로 구분합니다.
3. Firebase 콘솔의 프로젝트 설정에서 Android 앱을 추가합니다. 패키지 이름은 `com.todonote.widget`, SHA-1은 1번에서 나온 값입니다. 받은 `google-services.json` 을 `android/app/` 에 넣습니다.
4. `public/.well-known/assetlinks.json` 의 지문을 1번에서 나온 SHA-256으로 바꾸고 `npm run deploy` 를 실행합니다. 맞지 않으면 앱 위에 주소창이 보입니다.
5. `ANDROID_HOME` 에 Android SDK 경로를 지정하고 `android` 폴더에서 `./gradlew assembleRelease` 를 실행합니다.
6. `android/app/build/outputs/apk/release/app-release.apk` 를 폰에 설치하고 로그인한 뒤 위젯을 추가합니다.

### 폰에서 알림으로 업데이트받기
Firebase App Distribution을 쓰면 파일을 폰으로 옮기지 않아도 됩니다. Firebase 콘솔의 App Distribution에서 별칭이 `me` 인 테스터 그룹을 만들고 자기 이메일을 넣습니다. 그다음부터는 `android/app/build.gradle` 의 `versionCode` 를 올리고 실행합니다.
```
npm run app -- "바뀐 점"
```

## 코드를 고친 뒤 다시 배포
```
npm run deploy
```
로그인이 만료됐다고 나오면 `npm run login` 을 먼저 실행합니다. 배포한 뒤 앱을 완전히 닫았다가 열면 새 버전이 보입니다.

## 알아둘 점
- 오프라인에서도 쓸 수 있고, 연결되면 자동으로 동기화됩니다. 같은 항목의 같은 칸을 두 기기에서 동시에 고치면 나중에 저장된 쪽이 남습니다.
- 노트와 폴더를 잠글 수 있습니다. 잠근 노트의 제목과 내용은 비밀번호로 암호화해 저장하므로 Firebase 콘솔에서도 읽을 수 없습니다. 폴더 이름, 태그, 날짜, 할 일은 암호화하지 않습니다. **비밀번호와 복구 코드를 모두 잃으면 잠근 노트는 되살릴 수 없습니다.**
- 폰에서는 지문으로도 열 수 있습니다. 브라우저가 패스키의 PRF 기능을 지원해야 하고, 폰의 화면 잠금(PIN 등)으로도 확인될 수 있습니다.
- 로그아웃하면 그 기기에 저장된 사본도 지워집니다. 아직 서버에 올라가지 않은 내용이 있으면 먼저 묻습니다.
- 로그인하지 않고 쓰면 그 기기에만 저장됩니다.
- 푸시 알림과 데이터 내보내기 기능은 없습니다.
- `CLAUDE.md` 는 만든 사람이 Claude Code로 작업할 때 쓰는 지침입니다. 지우거나 자기에게 맞게 바꿔도 됩니다.
