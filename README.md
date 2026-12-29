# 할 일과 노트

안드로이드 폰과 PC에 설치해 쓰는 개인용 웹앱입니다. 데이터는 본인의 Firebase 프로젝트(`todo-note-45340`, 서울 리전)에 저장됩니다.

앱 주소: https://todo-note-45340.firebaseapp.com

## 기기에 설치
Chrome에서 앱 주소를 열고, 메뉴에서 같은 Google 계정으로 로그인한 다음 설치합니다.
- 안드로이드: Chrome 메뉴(⋮) → 홈 화면에 추가 → 설치
- PC: 주소창 오른쪽의 설치 아이콘

## 새 PC에서 받기
Node.js를 설치한 뒤 PowerShell에서 차례로 실행합니다.
```powershell
gh repo clone bkj1021-kr/todo-note
```
```powershell
cd todo-note; npm.cmd install; npm.cmd run login
```

## 코드를 고친 뒤 다시 배포
이 폴더에서 PowerShell로 실행합니다. `node_modules` 폴더가 없으면 먼저 `npm.cmd install` 을 실행하세요.
```powershell
npm.cmd run deploy
```
로그인이 만료됐다고 나오면 `npm.cmd run login` 을 먼저 실행합니다.

## 알아둘 점
- 오프라인에서도 쓸 수 있고, 연결되면 자동으로 동기화됩니다. 같은 항목의 같은 칸을 두 기기에서 동시에 고치면 나중에 저장된 쪽이 남습니다.
- 로그아웃하면 그 기기에 저장된 사본도 지워집니다. 아직 서버에 올라가지 않은 내용이 있으면 먼저 묻습니다.
- 각 계정은 자기 데이터만 읽고 쓸 수 있습니다(`firestore.rules`). 주소를 아는 다른 사람도 자기 계정으로 로그인해 빈 앱을 쓸 수는 있습니다.
- Google 로그인은 Firebase 콘솔의 Authentication에서 켜져 있습니다. 새 Firebase 프로젝트로 옮기면 거기서 다시 켜고 `.firebaserc` 의 프로젝트 ID를 바꾸세요.
