// 안드로이드 앱을 시험·빌드해서 Firebase App Distribution으로 폰에 보냅니다.
// 사용법: npm run app -- "바뀐 점"      (올리지 않고 빌드만: npm run app -- --build-only)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), android = join(root, 'android');
const notes = process.argv.slice(2).join(' ').trim(), buildOnly = notes === '--build-only';
const stop = msg => { console.error(msg); process.exit(1); };

if (!notes) stop('바뀐 점을 적어 주세요. 예: npm run app -- "위젯 글자를 키웠어요"');
// 다른 키로 서명하면 폰에 덮어서 설치할 수 없습니다.
if (!existsSync(join(homedir(), '.android/todo-note-widget.properties'))) stop('서명 키가 없어요. README의 "안드로이드 앱과 위젯"을 확인하세요.');

const env = { ...process.env, ANDROID_HOME: process.env.ANDROID_HOME || join(homedir(), 'Android/Sdk') };
const tasks = ['--console=plain', '-q', 'testDebugUnitTest', 'assembleRelease'];
const [cmd, ...args] = process.platform === 'win32' ? ['cmd.exe', '/c', '.\\gradlew.bat', ...tasks] : ['./gradlew', ...tasks];
try { execFileSync(cmd, args, { cwd: android, env, stdio: 'inherit' }); }
catch { stop('시험이나 빌드에 실패해서 올리지 않았어요. 위의 내용을 확인하세요.'); }

const gradle = readFileSync(join(android, 'app/build.gradle'), 'utf8');
console.log(`빌드 완료: ${gradle.match(/versionName = '(.+)'/)[1]} (${gradle.match(/versionCode = (\d+)/)[1]})`);
if (buildOnly) process.exit();

const app = JSON.parse(readFileSync(join(android, 'app/google-services.json'), 'utf8')).client[0].client_info.mobilesdk_app_id;
execFileSync(process.execPath, [join(root, 'node_modules/firebase-tools/lib/bin/firebase.js'), 'appdistribution:distribute',
  join(android, 'app/build/outputs/apk/release/app-release.apk'), '--app', app, '--groups', 'me', '--release-notes', notes], { cwd: root, stdio: 'inherit' });
