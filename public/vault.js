// 노트 잠금. 무작위로 만든 노트 열쇠로 제목과 내용을 암호화하고,
// 그 열쇠를 비밀번호·복구 코드·지문으로 각각 감싸 둡니다. 비밀번호와 열쇠 원본은 어디에도 저장하지 않습니다.
const ROUNDS = 600000;
const FINGER = 'todo-note-finger'; // 이 기기의 지문으로 감싼 열쇠
export const COVER = '잠긴 노트'; // 암호화한 노트의 제목 자리에 적어 두는 말
export const MIN = 6;

const bytes = s => new TextEncoder().encode(s);
const random = n => crypto.getRandomValues(new Uint8Array(n));
const b64 = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/* ---------- 암호화 ---------- */
const aes = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, use);
async function seal(key, data, tag) {
  const iv = random(12);
  return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(tag) }, key, data)) };
}
const unseal = (key, box, tag) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: bytes(tag) }, key, unb64(box.ct));

// 같은 글자라도 기기마다 다르게 저장될 수 있어(한글 자모 등) 하나로 맞춥니다.
export const cleanPassword = s => s.normalize('NFKC').trim();
async function stretch(secret, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', bytes(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrap(raw, secret, tag) {
  const salt = random(16);
  return { salt: b64(salt), rounds: ROUNDS, ...await seal(await stretch(secret, salt, ROUNDS), raw, tag) };
}
// 비밀번호가 틀리면 null
async function unwrap(box, secret, tag) {
  const key = await stretch(secret, unb64(box.salt), box.rounds);
  try { return new Uint8Array(await unseal(key, box, tag)); } catch { return null; }
}

// 복구 코드: 헷갈리는 글자(I, L, O, U)를 뺀 32자 중 28자 (140비트)
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => [...random(28)].map(b => ABC[b & 31]).join('').match(/.{4}/g).join('-');
const cleanCode = s => s.normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');

export async function createVault(password, code) {
  const raw = random(32), kid = b64(random(9)), t = Date.now();
  const [pw, rc] = await Promise.all([wrap(raw, cleanPassword(password), 'pw|' + kid), wrap(raw, cleanCode(code), 'rc|' + kid)]);
  return { raw, doc: { v: 1, kid, pw, rc, created: t, updated: t } };
}
export const openWithPassword = (doc, password) => unwrap(doc.pw, cleanPassword(password), 'pw|' + doc.kid);
export const openWithCode = (doc, code) => unwrap(doc.rc, cleanCode(code), 'rc|' + doc.kid);
export const withPassword = async (doc, raw, password) => ({ ...doc, pw: await wrap(raw, cleanPassword(password), 'pw|' + doc.kid), updated: Date.now() });
export const withCode = async (doc, raw, code) => ({ ...doc, rc: await wrap(raw, cleanCode(code), 'rc|' + doc.kid), updated: Date.now() });

/* ---------- 지문 (모바일) ---------- */
// 패스키의 PRF 기능으로 받은 값으로 열쇠를 감쌉니다. 지문을 확인해야만 그 값이 나오므로, 저장된 파일만으로는 열 수 없습니다.
export const finger = {
  get(kid) { try { const f = JSON.parse(localStorage.getItem(FINGER)); return f?.kid === kid ? f : null; } catch { return null; } },
  clear() { localStorage.removeItem(FINGER); },
  async usable() { try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } },
  async ask(id, salt) {
    const c = await navigator.credentials.get({ publicKey: { challenge: random(32), userVerification: 'required', timeout: 60000,
      allowCredentials: [{ type: 'public-key', id: unb64(id), transports: ['internal'] }], extensions: { prf: { eval: { first: unb64(salt) } } } } });
    return c.getClientExtensionResults().prf?.results?.first;
  },
  // 지문을 등록합니다. 이 폰에서 쓸 수 없으면 'unsupported' 오류
  async add(kid, raw) {
    const salt = b64(random(32));
    const c = await navigator.credentials.create({ publicKey: {
      challenge: random(32), rp: { name: '할 일과 노트' }, user: { id: random(16), name: '노트 잠금', displayName: '노트 잠금' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60000,
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
      extensions: { prf: { eval: { first: unb64(salt) } } } } });
    const id = b64(c.rawId), prf = c.getClientExtensionResults().prf;
    const secret = prf?.results?.first || (prf?.enabled && await finger.ask(id, salt));
    if (!secret) throw new Error('unsupported');
    const box = await seal(await aes(secret, ['encrypt']), raw, 'fp|' + kid);
    localStorage.setItem(FINGER, JSON.stringify({ kid, id, salt, ...box }));
  },
  async open(kid) {
    const f = finger.get(kid), secret = await finger.ask(f.id, f.salt);
    if (!secret) throw new Error('unsupported');
    return new Uint8Array(await unseal(await aes(secret, ['decrypt']), f, 'fp|' + kid));
  },
};

/* ---------- 잠긴 노트 읽고 쓰기 ---------- */
export class Vault {
  // getStore: 지금 저장소, changed: 화면 다시 그리기, failed: 저장 실패 알림
  constructor(getStore, changed, failed) {
    Object.assign(this, { getStore, changed, failed });
    this.key = null;
    this.opened = new Set(); // 연 것들: 노트는 'n:id', 폴더는 'f:이름'. 하나를 열어도 나머지는 닫혀 있습니다.
    this.plain = new Map(); // 열어 둔 동안만 메모리에 있는 원문
    this.jobs = Promise.resolve(); // 저장 순서가 뒤바뀌지 않게 한 줄로 처리
  }
  get open() { return this.opened.size > 0; }
  get doc() { return this.getStore()?.data.vault?.get('main'); }
  get canUse() { return !!this.getStore()?.putVault; }
  note(id) { return this.getStore().data.notes.get(id); }
  folderLocked(name) { return !!name && !!this.getStore()?.data.folders.get('f_' + encodeURIComponent(name))?.locked; }
  secret(n) { return !!(n.enc || n.lock || this.folderLocked(n.folder)); }

  // 이 노트를 보려면 열어야 하는 것. 따로 잠근 노트는 폴더가 열려 있어도 따로 엽니다.
  scope(id, n) { return n.lock !== 'self' && this.folderLocked(n.folder) ? 'f:' + n.folder : 'n:' + id; }
  isOpen(id, n) { return !!this.key && this.opened.has(this.scope(id, n)); }
  folderOpen(name) { return !this.folderLocked(name) || (!!this.key && this.opened.has('f:' + name)); }

  // 비밀번호나 지문으로 얻은 열쇠를 잠시 들고 있습니다. 이것만으로는 아무것도 열리지 않습니다.
  async hold(raw) {
    await this.jobs;
    this.key ||= await aes(raw, ['encrypt', 'decrypt']);
  }
  async openScope(scope) {
    this.opened.add(scope);
    await this.settle();
    this.changed();
  }
  // 닫혀 있는 노트의 원문을 지우고, 열어 둔 것이 없으면 열쇠도 버립니다.
  release(closing = []) {
    for (const s of closing) this.opened.delete(s);
    if (!this.opened.size) this.key = null;
    for (const id of this.plain.keys()) { const n = this.note(id); if (!n || !this.isOpen(id, n)) this.plain.delete(id); }
  }
  lock() { this.key = null; this.opened.clear(); this.plain.clear(); }
  // 폴더를 열어 보던 노트가 폴더 밖으로 나가도 계속 열려 있게 합니다.
  keepOpen(ids) { for (const id of ids) { const n = this.note(id); if (n && this.secret(n) && this.isOpen(id, n)) this.opened.add('n:' + id); } }

  // 화면에 보여 줄 모습. 닫혀 있거나 아직 못 푼 노트는 hidden
  see(id, n) {
    if (!n || !this.secret(n)) return n;
    const open = this.isOpen(id, n), p = open && this.plain.get(id);
    if (p && !p.bad) return { ...n, title: p.title, body: p.body, secret: true };
    if (open && !n.enc) return { ...n, secret: true };
    return { ...n, title: '', body: '', secret: true, hidden: true, bad: !!(p && p.bad) };
  }

  // 서버에서 온 새 내용을 풀고, 잠겨야 하는데 원문으로 남은 글은 다시 잠급니다.
  // 열어 둔 노트와 ids만 풉니다.
  settle(ids = []) {
    const store = this.getStore(), key = this.key;
    if (!key) return Promise.resolve();
    const waits = [];
    for (const [id, n] of store.data.notes) {
      const p = this.plain.get(id);
      if (p?.loading) waits.push(p.loading);
      if (p?.busy || p?.loading) continue;
      if (!n.enc) {
        if (this.folderLocked(n.folder) && (n.title || n.body)) waits.push(this.write(id, { title: n.title, body: n.body }));
        continue;
      }
      if (!ids.includes(id) && !this.isOpen(id, n)) continue;
      const stray = n.body || n.title !== COVER;
      if (p && p.iv === n.enc.iv && (p.bad || !stray)) continue;
      // 내가 방금 저장한 글의 이전 모습이 잠시 돌아온 경우
      if (p && p.iv !== n.enc.iv && p.mine.has(n.enc.iv) && store.meta?.notes?.pending) continue;
      const e = { title: '', body: '', iv: '', mine: new Set(), ...p, busy: 0 };
      if (!p) e.bad = true; // 풀릴 때까지는 숨김
      this.plain.set(id, e);
      e.loading = unseal(key, n.enc, 'note|' + id).then(buf => {
        const [title, body] = JSON.parse(new TextDecoder().decode(buf));
        if (e.busy) return; // 푸는 동안 새로 쓴 글이 우선
        Object.assign(e, { title, body, iv: n.enc.iv, bad: false });
        // 예전 버전의 앱에서 잠긴 노트에 쓴 글이 있으면 잃지 않게 합칩니다.
        if (stray && this.key === key) this.write(id, { title: n.title !== COVER ? n.title : title, body: n.body || body });
      }).catch(err => { console.error(err); Object.assign(e, { bad: true, iv: n.enc.iv }); }).finally(() => { e.loading = null; });
      waits.push(e.loading);
    }
    return Promise.all(waits);
  }
  // 저장소가 바뀔 때마다 부릅니다.
  watch() {
    if (!this.key) return;
    const before = [...this.plain.values()].filter(p => p.loading).length;
    const p = this.settle();
    if ([...this.plain.values()].filter(x => x.loading).length > before) p.then(this.changed);
  }

  // 잠긴 노트의 제목이나 내용을 바꿉니다. 화면에는 바로 보이고, 암호화한 뒤 저장됩니다.
  write(id, fields, rest = {}) {
    const store = this.getStore(), key = this.key, n = this.note(id);
    if (!key || !n) return Promise.resolve();
    let e = this.plain.get(id);
    // 아직 풀지 못한 노트에 덮어쓰면 나머지 글을 잃으므로 막습니다.
    if (n.enc && (!e || e.bad)) { this.failed(new Error('unreadable')); return Promise.resolve(); }
    if (!e) this.plain.set(id, e = { title: n.title, body: n.body, iv: '', mine: new Set(), busy: 0 });
    Object.assign(e, fields);
    e.busy++;
    const data = this.pack(id, e, key);
    const job = this.jobs.then(async () => {
      const enc = await data, now = store.data.notes.get(id);
      if (!now) return;
      e.iv = enc.iv; e.mine.add(enc.iv);
      store.write([{ type: 'patch', kind: 'notes', id, data: { ...rest, title: COVER, body: '', enc, lock: now.lock || (this.folderLocked(now.folder) ? 'folder' : 'self') } }]);
    }).catch(err => { console.error(err); this.failed(err); }).finally(() => { e.busy--; });
    this.jobs = job;
    return job;
  }
  // 암호화한 것이 다시 풀리는지 확인하고 나서야 저장에 씁니다.
  async pack(id, { title, body }, key) {
    const text = JSON.stringify([title, body]), tag = 'note|' + id;
    const enc = await seal(key, bytes(text), tag);
    if (enc.ct.length > 900000) throw new Error('too-long');
    if (new TextDecoder().decode(await unseal(key, enc, tag)) !== text) throw new Error('verify');
    return enc;
  }

  // 여러 노트를 한꺼번에 잠급니다. extra는 같이 저장할 다른 변경
  async lockNotes(ids, change, extra = []) {
    const store = this.getStore(), key = this.key;
    await this.jobs;
    for (;;) {
      const list = ids.map(id => [id, this.note(id)]).filter(([, n]) => n && !n.enc);
      const done = await Promise.all(list.map(async ([id, n]) => [id, n, await this.pack(id, n, key)]));
      if (this.getStore() !== store || this.key !== key) throw new Error('closed');
      // 암호화하는 사이에 글이 바뀌었으면 처음부터 다시
      if (done.some(([id, n]) => { const now = this.note(id); return now && (now.title !== n.title || now.body !== n.body || now.enc); })) continue;
      const live = done.filter(([id]) => this.note(id));
      for (const [id, n, enc] of live) this.plain.set(id, { title: n.title, body: n.body, iv: enc.iv, mine: new Set([enc.iv]), busy: 0 });
      store.write([...extra, ...live.map(([id, , enc]) => ({ type: 'patch', kind: 'notes', id, data: { ...(typeof change === 'function' ? change(id) : change), title: COVER, body: '', enc } }))]);
      return;
    }
  }
  // 잠금을 없애고 원문으로 되돌립니다. 풀지 못한 노트가 있으면 아무것도 바꾸지 않습니다.
  async unlockNotes(ids, change = {}, extra = []) {
    const store = this.getStore(), key = this.key;
    await this.jobs; await this.settle(ids); await this.jobs;
    if (this.getStore() !== store || !key || this.key !== key) throw new Error('closed');
    const list = ids.map(id => [id, this.note(id), this.plain.get(id)]).filter(([, n]) => n && this.secret(n));
    if (list.some(([, n, p]) => n.enc && (!p || p.bad || p.loading))) throw new Error('unreadable');
    store.write([...extra, ...list.map(([id, n, p]) => ({ type: 'patch', kind: 'notes', id, data: { ...(typeof change === 'function' ? change(id) : change), title: p ? p.title : n.title, body: p ? p.body : n.body, enc: null, lock: '' } }))]);
    for (const [id] of list) this.plain.delete(id);
  }
}
