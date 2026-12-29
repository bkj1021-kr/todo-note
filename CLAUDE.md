# 할 일과 노트 앱

- 작업을 시작할 때마다 노션 허브 "할 일과 노트 앱 · 제작 기록"(https://app.notion.com/p/4457e5b1d09d8116a9e0daa4fe571b0c)을 먼저 읽고, 관련 하위 페이지(2 기능, 3 구조, 5 의사결정, 6 트러블슈팅)를 참고한다. 노션과 코드가 다르면 코드를 기준으로 삼고 사용자에게 알린다.
- 앱을 고치면 노션의 해당 페이지에 이어서 기록한다. 기존 내용은 덮어쓰지 않고, 이메일 주소와 토큰은 적지 않는다.
- 로그인한 상태(Firestore)와 PC·폰 화면을 모두 확인한 뒤 `npm.cmd run deploy` 로 배포한다. 로그인 전 상태만 시험하면 버그를 놓친다.
- 사용자에게는 한국어로 답한다.
- 코드를 고치고 배포한 뒤에는 GitHub 공개 저장소(https://github.com/bkj1021-kr/todo-note)에 커밋해 올리고, 노션 "9. 전체 코드"의 해당 코드 블록도 같은 내용으로 고친다. 저장소가 공개이므로 이메일, 토큰, 개인 경로가 파일이나 커밋에 들어가지 않게 한다.
- 위젯 앱은 `android/` 에 있다. Android SDK와 가상 폰(widget)은 사용자 폴더의 `Android/`, 서명 키는 `.android/todo-note-widget.*` 에 있다. 서명 키와 `google-services.json` 은 커밋하지 않는다. 고치면 `versionCode` 를 올리고 가상 폰에서 시험한 뒤 `npm.cmd run app -- "바뀐 점"` 으로 사용자의 폰에 보낸다(App Distribution, 테스터 그룹 `me`). `public/` 만 고쳤으면 웹 배포만으로 앱에도 반영되므로 새 APK는 필요 없다. `public/logic.js` 의 날짜·반복 계산이나 할 일의 완료 방식을 바꾸면 위젯의 `Logic.java` 도 함께 고친다.
