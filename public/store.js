// 저장소. LocalStore(이 기기)와 CloudStore(Firestore)는 같은 메서드를 가집니다.
export const KINDS = ['todos', 'notes', 'folders', 'vault'];
const KEY = 'todo-note-data';

function apply(data, ops) {
  for (const o of ops) {
    const m = data[o.kind];
    if (o.type === 'set') m.set(o.id, o.data);
    else if (o.type === 'patch') { if (m.has(o.id)) m.set(o.id, { ...m.get(o.id), ...o.data }); }
    else m.delete(o.id);
  }
}

export class LocalStore {
  constructor(onChange) {
    this.onChange = onChange;
    this.ready = true;
    this.load();
    this.onStorage = e => { if (e.key === KEY) { this.load(); onChange(); } };
    addEventListener('storage', this.onStorage);
  }
  load() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 저장된 내용 없음 */ }
    this.data = Object.fromEntries(KINDS.map(k => [k, new Map(Object.entries(raw[k] || {}))]));
  }
  write(ops) {
    apply(this.data, ops);
    const raw = Object.fromEntries(KINDS.map(k => [k, Object.fromEntries(this.data[k])]));
    localStorage.setItem(KEY, JSON.stringify(raw));
    this.onChange();
  }
  status() { return 'local'; }
  isEmpty() { return KINDS.every(k => this.data[k].size === 0); }
  clear() { localStorage.removeItem(KEY); this.load(); }
  close() { removeEventListener('storage', this.onStorage); }
}

export class CloudStore {
  constructor(fs, db, uid, onChange, onError) {
    Object.assign(this, { fs, db, uid, onChange, onError });
    this.data = Object.fromEntries(KINDS.map(k => [k, new Map()]));
    this.meta = {};
    this.fresh = new Map(); // 방금 만들어 아직 스냅샷에 나오지 않은 항목
    this.unsub = KINDS.map(kind => fs.onSnapshot(this.col(kind), { includeMetadataChanges: true }, snap => {
      this.data[kind] = new Map(snap.docs.map(d => [d.id, d.data()]));
      for (const [key, o] of this.fresh) {
        if (o.kind !== kind) continue;
        if (this.data[kind].has(o.id)) this.fresh.delete(key); else this.data[kind].set(o.id, o.data);
      }
      this.meta[kind] = { pending: snap.metadata.hasPendingWrites, cached: snap.metadata.fromCache };
      this.onChange();
    }, onError));
  }
  col(kind) { return this.fs.collection(this.db, 'users', this.uid, kind); }
  get ready() { return KINDS.every(k => this.meta[k]); }
  write(ops) {
    if (ops.length > 400) { this.write(ops.slice(0, 400)); return this.write(ops.slice(400)); } // Firestore 묶음 한도
    const batch = this.fs.writeBatch(this.db);
    for (const o of ops) {
      const ref = this.fs.doc(this.col(o.kind), o.id);
      if (o.type === 'set') batch.set(ref, o.data);
      else if (o.type === 'patch') batch.update(ref, o.data);
      else batch.delete(ref);
    }
    for (const o of ops) {
      const key = o.kind + '/' + o.id;
      if (o.type === 'set' && !this.data[o.kind].has(o.id)) this.fresh.set(key, o);
      else if (o.type === 'delete') this.fresh.delete(key);
    }
    // 오프라인이면 연결된 뒤 자동으로 전송됩니다.
    batch.commit().catch(e => { for (const o of ops) this.fresh.delete(o.kind + '/' + o.id); this.onError(e); });
    // 스냅샷을 기다리지 않고 바로 화면에 반영합니다. 새 노트가 곧바로 열리려면 필요합니다.
    apply(this.data, ops);
    this.onChange();
  }
  // 잠금 정보. 다른 기기에서 만든 것을 덮어쓰면 노트를 열 수 없게 되므로 서버의 것을 확인하고 저장합니다.
  async putVault(data, isNew) {
    const ref = this.fs.doc(this.col('vault'), 'main');
    await this.fs.runTransaction(this.db, async t => {
      const old = await t.get(ref);
      if (isNew ? old.exists() : old.data()?.kid !== data.kid) throw new Error('changed');
      t.set(ref, data);
    });
    this.data.vault.set('main', data);
    this.onChange();
  }
  status() {
    const m = Object.values(this.meta);
    if (!navigator.onLine) return 'offline';
    return !this.ready || m.some(x => x.pending || x.cached) ? 'syncing' : 'synced';
  }
  // 로그인 전에 쓴 내용을 올립니다. 이미 서버에 있는 항목은 덮어쓰지 않습니다.
  async importFrom(local) {
    const ops = [];
    for (const kind of KINDS) {
      const have = new Set((await this.fs.getDocsFromServer(this.col(kind))).docs.map(d => d.id));
      for (const [id, data] of local.data[kind]) if (!have.has(id)) ops.push([kind, id, data]);
    }
    for (let i = 0; i < ops.length; i += 400) {
      const batch = this.fs.writeBatch(this.db);
      for (const [kind, id, data] of ops.slice(i, i + 400)) batch.set(this.fs.doc(this.col(kind), id), data);
      await batch.commit();
    }
    return ops.length;
  }
  close() { this.unsub.forEach(f => f()); }
}
