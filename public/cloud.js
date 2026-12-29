// Firebase 연결. 설정값은 Firebase Hosting이 /__/firebase/init.json 으로 자동 제공합니다.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const KEY = 'todo-note-firebase';
const WIPE = 'todo-note-wipe'; // 로그아웃했으니 이 기기의 사본을 지우라는 표시

async function fetchConfig() {
  try {
    const r = await fetch('/__/firebase/init.json');
    if (!r.ok) return null;
    const c = await r.json();
    if (!c.apiKey) return null;
    localStorage.setItem(KEY, JSON.stringify(c));
    return c;
  } catch { return null; }
}

// 사본은 Firestore를 쓰기 전에만 지울 수 있습니다. 다른 탭이 아직 닫는 중이면 잠시 뒤 다시 시도합니다.
async function wipe(fs, db) {
  for (let i = 0; i < 10; i++) {
    try {
      await fs.clearIndexedDbPersistence(db);
      for (const k of Object.keys(localStorage)) if (k === WIPE || k.startsWith('firestore_')) localStorage.removeItem(k);
      return;
    }
    catch (e) { if (i === 9) console.error(e); else await new Promise(ok => setTimeout(ok, 300)); }
  }
}

// 설정이 없으면 null (이 기기에만 저장하는 상태)
export async function connect() {
  const saved = localStorage.getItem(KEY);
  const fresh = fetchConfig();
  const config = saved ? JSON.parse(saved) : await fresh;
  if (!config) return null;
  const [app, auth, fs] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(`${SDK}/firebase-${n}.js`)));
  const fb = app.initializeApp(config);
  const db = fs.initializeFirestore(fb, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  if (localStorage.getItem(WIPE)) await wipe(fs, db);
  const a = auth.getAuth(fb);
  return {
    fs, db,
    onUser: cb => auth.onAuthStateChanged(a, cb),
    // 서버에 아직 올라가지 않은 글이 없으면 true
    allSent: () => Promise.race([fs.waitForPendingWrites(db).then(() => true, () => false), new Promise(ok => setTimeout(ok, 4000, false))]),
    async signOut() {
      localStorage.setItem(WIPE, '1');
      try { await auth.signOut(a); } catch (e) { localStorage.removeItem(WIPE); throw e; }
    },
    wiping: () => !!localStorage.getItem(WIPE),
    keep: () => localStorage.removeItem(WIPE),
    close: () => fs.terminate(db),
    async signIn() {
      const p = new auth.GoogleAuthProvider();
      try { await auth.signInWithPopup(a, p); }
      catch (e) {
        if (e.code === 'auth/popup-blocked') return auth.signInWithRedirect(a, p);
        if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') throw e;
      }
    },
  };
}
