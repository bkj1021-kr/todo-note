// Firebase 연결. 설정값은 Firebase Hosting이 /__/firebase/init.json 으로 자동 제공합니다.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const KEY = 'todo-note-firebase';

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

// 설정이 없으면 null (이 기기에만 저장하는 상태)
export async function connect() {
  const saved = localStorage.getItem(KEY);
  const fresh = fetchConfig();
  const config = saved ? JSON.parse(saved) : await fresh;
  if (!config) return null;
  const [app, auth, fs] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(`${SDK}/firebase-${n}.js`)));
  const fb = app.initializeApp(config);
  const db = fs.initializeFirestore(fb, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  const a = auth.getAuth(fb);
  return {
    fs, db,
    onUser: cb => auth.onAuthStateChanged(a, cb),
    signOut: () => auth.signOut(a),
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
