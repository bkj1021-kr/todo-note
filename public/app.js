import { today, addDays, dayOf, nextDue, fmtDay, parseQuick, cleanTag, toStr, REPEATS } from './logic.js';
import { LocalStore, CloudStore } from './store.js';
import { connect } from './cloud.js';

const $ = id => document.getElementById(id);
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
}

/* ---------- 상태 ---------- */
let store, cloud = null, user = null, booting = true, cloudError = '', denied = false;
let route = { view: 'today', arg: '', open: null };
const VIEWS = { all: '전체', today: '오늘', upcoming: '예정', todos: '모든 할 일', notes: '노트', done: '완료한 일' };
const get = (kind, id) => store.data[kind].get(id);
const all = kind => [...store.data[kind]].map(([id, v]) => ({ id, kind, ...v }));
const now = () => Date.now();

/* ---------- 데이터 변경 ---------- */
function addTodo(fields) {
  const id = crypto.randomUUID(), t = now();
  store.write([{ type: 'set', kind: 'todos', id, data: { title: '', done: false, doneAt: null, due: '', repeat: '', anchorDay: 0, folder: '', tags: [], noteIds: [], created: t, updated: t, ...fields } }]);
  return id;
}
function addNote(fields) {
  const id = crypto.randomUUID(), t = now();
  store.write([{ type: 'set', kind: 'notes', id, data: { title: '', body: '', folder: '', tags: [], created: t, updated: t, ...fields } }]);
  return id;
}
const patch = (kind, id, data) => get(kind, id) && store.write([{ type: 'patch', kind, id, data: { ...data, updated: now() } }]);

function setDone(id, done) {
  flush();
  const t = get('todos', id);
  if (!t || t.done === done) return;
  const ops = [], change = { done, doneAt: done ? now() : null, updated: now() };
  if (done && t.repeat && t.due) {
    const due = nextDue(t.due, t.repeat, today(), t.anchorDay || dayOf(t.due));
    const series = t.series || id;
    // 같은 반복 일정은 id가 같으므로 두 기기에서 완료해도 하나만 생깁니다.
    const next = `${series}_${due}`;
    if (!get('todos', next)) {
      const c = now();
      ops.push({ type: 'set', kind: 'todos', id: next, data: { ...t, due, series, done: false, doneAt: null, nextId: '', created: c, updated: c } });
      change.nextId = next;
    }
  } else if (!done && t.nextId) {
    const n = get('todos', t.nextId);
    if (n && !n.done && n.created === n.updated) ops.push({ type: 'delete', kind: 'todos', id: t.nextId });
    change.nextId = '';
  }
  ops.push({ type: 'patch', kind: 'todos', id, data: change });
  store.write(ops);
  if (done) toast(change.nextId ? `완료했어요. 다음은 ${fmtDay(get('todos', change.nextId)?.due || nextDue(t.due, t.repeat))}` : '완료했어요', '되돌리기', () => setDone(id, false));
}

function removeItem(kind, id) {
  flush();
  const saved = get(kind, id);
  if (!saved) return;
  closeDetail();
  store.write([{ type: 'delete', kind, id }]);
  toast('삭제했어요', '되돌리기', () => store.write([{ type: 'set', kind, id, data: saved }]));
}

/* 폴더: 항목에는 폴더 이름을 적고, 빈 폴더도 남도록 folders에 따로 기록합니다. */
const folderId = name => 'f_' + encodeURIComponent(name);
const folderNames = () => [...new Set([...all('folders').map(f => f.name), ...all('todos').map(t => t.folder), ...all('notes').map(n => n.folder)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
const folderSet = name => ({ type: 'set', kind: 'folders', id: folderId(name), data: { name, created: now() } });
const inFolder = name => [...all('todos'), ...all('notes')].filter(x => x.folder === name);
const refile = (items, folder) => items.filter(x => get(x.kind, x.id)).map(x => ({ type: 'patch', kind: x.kind, id: x.id, data: { folder } }));

let askDone = null;
function askFolder(title, ok, initial = '') {
  $('askTitle').textContent = title; $('askOk').textContent = ok; $('askName').value = initial; $('askError').textContent = '';
  $('ask').showModal();
  $('askName').select();
  return new Promise(done => { askDone = { done, initial }; });
}
function closeAsk(value) { const a = askDone; askDone = null; $('ask').close(); a?.done(value); }
$('ask').querySelector('form').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('askName').value.replace(/\s+/g, ' ').trim();
  if (name === askDone?.initial && name) return closeAsk(null);
  const error = !name ? '폴더 이름을 적어 주세요.' : folderNames().includes(name) ? '같은 이름의 폴더가 이미 있어요.' : '';
  if (error) { $('askError').textContent = error; $('askName').focus(); } else closeAsk(name);
});
$('askCancel').addEventListener('click', () => closeAsk(null));
$('ask').addEventListener('cancel', e => { e.preventDefault(); closeAsk(null); });

async function createFolder() {
  closeMenu();
  const name = await askFolder('새 폴더', '만들기');
  if (name) store.write([folderSet(name)]);
  return name;
}
function goFolder(name, replace) {
  const url = hashOf(name ? { view: 'folder', arg: name } : { view: 'notes', arg: '' });
  if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
  onRoute();
}
async function renameFolder() {
  const old = route.arg, name = await askFolder('폴더 이름 변경', '변경', old);
  if (!name) return;
  flush();
  store.write([folderSet(name), { type: 'delete', kind: 'folders', id: folderId(old) }, ...refile(inFolder(old), name)]);
  goFolder(name, true);
}
function deleteFolder() {
  flush();
  const name = route.arg, items = inFolder(name);
  store.write([{ type: 'delete', kind: 'folders', id: folderId(name) }, ...refile(items, '')]);
  goFolder('', true);
  toast(items.length ? `폴더를 지웠어요. 안에 있던 ${items.length}개는 남아 있어요` : '폴더를 지웠어요', '되돌리기', () => store.write([folderSet(name), ...refile(items, name)]));
}
// 폴더 모음은 전체와 노트 화면의 맨 위에 나옵니다.
const hasShelf = () => ['all', 'notes'].includes(route.view) && !$('search').value.trim();
function shelf() {
  if (picking) return h('div', { className: 'shelf' }, folderNames().map(f => { const key = 'folders/' + f; return h('label', { className: 'folder' + (picking.has(key) ? ' picked' : '') }, h('b', {}, f), h('span', {}, `노트 ${all('notes').filter(n => n.folder === f).length}개`), pickbox(key, f)); }));
  return h('div', { className: 'shelf' }, folderNames().map(f => h('a', { className: 'folder', 'data-pick': 'folders/' + f, href: hashOf({ view: 'folder', arg: f }), 'data-key': 's' + f },
    h('b', {}, f), h('span', {}, `노트 ${all('notes').filter(n => n.folder === f).length}개`))),
    h('button', { className: 'folder new', 'data-key': 'newFolder', onclick: createFolder }, '+ 새 폴더'));
}

/* 선택 모드: 목록 왼쪽 위 버튼이나 (터치 화면에서) 꾹 누르기로 켜고, 여러 개를 한꺼번에 지우거나 옮깁니다. */
let picking = null; // 켜져 있으면 '종류/id' 모음 (폴더는 id 대신 이름)
function startPick(key) {
  flush();
  const url = hashOf({ ...route, open: null });
  // 뒤로 가기로 선택 모드를 끌 수 있게 기록을 하나 둡니다.
  if (route.open || history.state?.pick) history.replaceState({ pick: true }, '', url); else history.pushState({ pick: true }, '', url);
  picking = new Set(key ? [key] : []);
  onRoute();
}
function endPick() {
  if (!picking) return;
  picking = null;
  if (history.state?.pick) history.back();
  render();
}
function togglePick(key) { if (!picking.delete(key)) picking.add(key); render(); }
const pickbox = (key, name) => h('input', { type: 'checkbox', className: 'pickbox', checked: picking.has(key), 'aria-label': `${name || '제목 없음'} 선택`, 'data-key': 'p' + key, onchange: () => togglePick(key) });
function pickable() {
  const keys = groups().flatMap(g => g[1]).map(x => `${x.kind}/${x.id}`);
  return hasShelf() ? [...folderNames().map(f => 'folders/' + f), ...keys] : keys;
}
function picked() {
  const out = { items: [], folders: [] };
  for (const key of picking) {
    const i = key.indexOf('/'), kind = key.slice(0, i), id = key.slice(i + 1);
    if (kind === 'folders') out.folders.push(id); else if (get(kind, id)) out.items.push({ kind, id, data: get(kind, id) });
  }
  return out;
}
function deletePicked() {
  const { items, folders } = picked(), gone = new Set(items.map(x => x.id));
  const kept = folders.map(f => [f, inFolder(f).filter(x => !gone.has(x.id))]);
  store.write([...items.map(x => ({ type: 'delete', kind: x.kind, id: x.id })),
    ...kept.flatMap(([f, xs]) => [{ type: 'delete', kind: 'folders', id: folderId(f) }, ...refile(xs, '')])]);
  endPick();
  toast(`${items.length + folders.length}개를 삭제했어요${kept.some(k => k[1].length) ? '. 폴더 안의 항목은 남아 있어요' : ''}`, '되돌리기', () => store.write([
    ...items.map(x => ({ type: 'set', kind: x.kind, id: x.id, data: x.data })), ...kept.flatMap(([f, xs]) => [folderSet(f), ...refile(xs, f)])]), 10000);
}
function movePicked(folder) {
  const { items } = picked();
  store.write([...(folder ? [folderSet(folder)] : []), ...refile(items, folder)]);
  endPick();
  toast(folder ? `${items.length}개를 ‘${folder}’ 폴더로 옮겼어요` : `${items.length}개를 폴더에서 뺐어요`, '되돌리기', () => store.write(items.flatMap(x => refile([x], x.data.folder))), 10000);
}
function openMove() {
  const choose = (label, fn) => h('button', { type: 'button', onclick: () => { $('move').close(); fn(); } }, label);
  $('moveList').replaceChildren(choose('폴더 없음', () => movePicked('')), ...folderNames().map(f => choose(f, () => movePicked(f))),
    choose('+ 새 폴더 만들기', async () => { const name = await askFolder('새 폴더', '만들고 옮기기'); if (name && picking) movePicked(name); }));
  $('move').showModal();
}
const pickToggle = () => h('button', { className: 'pickToggle', 'data-key': 'pickToggle', 'aria-pressed': String(!!picking), 'aria-label': '체크박스로 여러 개 선택', title: picking ? '체크박스 끄기' : '체크박스로 여러 개 선택', onclick: () => picking ? endPick() : startPick() }, $('pickIcon').content.cloneNode(true));
function renderPick(waiting) {
  const keys = waiting ? [] : pickable();
  if (picking) for (const k of picking) if (!waiting && !keys.includes(k)) picking.delete(k);
  const on = !!picking, n = picking?.size || 0, hasFolder = on && picked().folders.length > 0;
  document.body.classList.toggle('picking', on);
  $('pickAll').hidden = $('pickCancel').hidden = $('pickBar').hidden = !on;
  if (!on) return;
  $('title').textContent = n ? `${n}개 선택` : '항목 선택';
  $('quick').hidden = $('newNote').hidden = $('searchBtn').hidden = $('folderBar').hidden = true;
  $('pickAll').textContent = n && n === keys.length ? '선택 해제' : '전체 선택';
  $('pickDelete').disabled = !n;
  $('pickMove').disabled = !n || hasFolder;
  $('pickHint').textContent = hasFolder ? '폴더는 다른 폴더로 옮길 수 없어요' : '';
}
let press = null, swallow = false, touching = false;
const stopPress = () => { clearTimeout(press?.timer); press = null; };
$('list').addEventListener('pointerdown', e => {
  stopPress();
  swallow = false;
  touching = e.pointerType === 'touch';
  const key = !picking && e.pointerType !== 'mouse' && e.target.closest('[data-pick]')?.dataset.pick;
  if (!key) return;
  press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { press = null; swallow = true; navigator.vibrate?.(15); startPick(key); }, 480) };
});
addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) stopPress(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, stopPress);
// 꾹 누른 손을 뗄 때 항목이 열리거나 선택이 풀리지 않게 합니다.
$('list').addEventListener('click', e => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
$('list').addEventListener('contextmenu', e => { if (touching) e.preventDefault(); });
$('pickCancel').addEventListener('click', endPick);
$('pickAll').addEventListener('click', () => { const keys = pickable(); picking = new Set(picking.size === keys.length ? [] : keys); render(); });
$('pickDelete').addEventListener('click', deletePicked);
$('pickMove').addEventListener('click', openMove);
$('moveCancel').addEventListener('click', () => $('move').close());

// 입력 중인 글은 잠시 모았다가 저장합니다.
let pending = null, timer;
function queue(kind, id, fields) {
  if (pending && (pending.id !== id || pending.kind !== kind)) flush();
  pending = { kind, id, fields: { ...pending?.fields, ...fields } };
  clearTimeout(timer);
  timer = setTimeout(flush, 600);
}
function flush() {
  clearTimeout(timer);
  const p = pending;
  pending = null;
  if (p) patch(p.kind, p.id, p.fields);
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else render(); });

/* ---------- 이동 ---------- */
const hashOf = r => `#${r.view}${r.arg ? '/' + encodeURIComponent(r.arg) : ''}${r.open ? `?open=${r.open.kind}:${r.open.id}` : ''}`;
function parseHash() {
  const [path, q = ''] = location.hash.slice(1).split('?');
  const [view, arg = ''] = path.split('/');
  const m = q.match(/^open=(todos|notes):(.+)$/);
  const ok = VIEWS[view] || ((view === 'folder' || view === 'tag') && arg);
  let name = '';
  try { name = decodeURIComponent(arg); } catch { /* 잘못된 주소 */ }
  return { view: ok ? view : 'today', arg: ok ? name : '', open: m ? { kind: m[1], id: m[2] } : null };
}
function openItem(kind, id) {
  const inDetail = !!route.open;
  const url = hashOf({ ...route, open: { kind, id } });
  if (inDetail) history.replaceState(history.state, '', url); else history.pushState({ detail: true }, '', url);
  onRoute();
}
function closeDetail() {
  if (!route.open) return;
  if (history.state?.detail) history.back();
  else { history.replaceState(null, '', hashOf({ ...route, open: null })); onRoute(); }
}
function onRoute() {
  flush();
  const before = route;
  route = parseHash();
  if (!history.state?.pick) picking = null;
  if (before.view !== route.view || before.arg !== route.arg) { $('search').value = ''; $('search').hidden = true; $('main').scrollTop = 0; $('quickDue').value = route.view === 'today' ? today() : ''; }
  closeMenu();
  // 아무것도 쓰지 않은 새 노트는 남기지 않습니다.
  const o = before.open;
  if (o?.kind === 'notes' && o.id !== route.open?.id) {
    const n = get('notes', o.id);
    if (n && !n.title.trim() && !n.body.trim() && !linkedTodos(o.id).length) store.write([{ type: 'delete', kind: 'notes', id: o.id }]);
  }
  render();
}
addEventListener('popstate', onRoute);

// 폰에서는 화면을 옮겨 다녀도 기록을 쌓지 않아서, 목록에서 뒤로 가기를 누르면 앱이 닫힙니다.
// 열린 노트와 선택 모드는 기록을 하나 두므로 뒤로 가기로 그것만 닫힙니다.
function goView(url) {
  if (history.state?.detail || history.state?.pick) {
    addEventListener('popstate', () => goView(url), { once: true });
    history.back();
    return;
  }
  history.replaceState(null, '', url);
  onRoute();
}
document.addEventListener('click', e => {
  const url = e.target.closest('a')?.getAttribute('href');
  if (!url?.startsWith('#') || e.defaultPrevented || !matchMedia('(pointer: coarse)').matches) return;
  e.preventDefault();
  goView(url);
});

/* ---------- 목록 ---------- */
const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.created - b.created;
const byNew = (a, b) => b.updated - a.updated;
const linkedTodos = noteId => all('todos').filter(t => t.noteIds?.includes(noteId));

function groups() {
  const todos = all('todos'), notes = all('notes').sort(byNew);
  const open = todos.filter(t => !t.done).sort(byDue), done = todos.filter(t => t.done).sort((a, b) => b.doneAt - a.doneAt);
  const d = today(), q = $('search').value.trim().toLowerCase();
  const split = list => [
    ['지난 일', list.filter(t => t.due && t.due < d), 'late'], ['오늘', list.filter(t => t.due === d)],
    ['예정', list.filter(t => t.due > d)], ['날짜 없음', list.filter(t => !t.due)],
  ];
  if (q) {
    const hit = x => [x.title, x.body, x.folder, ...(x.tags || []).map(t => '#' + t)].some(s => s?.toLowerCase().includes(q));
    return [['할 일', open.filter(hit)], ['노트', notes.filter(hit)], ['완료한 일', done.filter(hit)]];
  }
  switch (route.view) {
    case 'today': return [...split(open).slice(0, 2), ['최근 노트', notes.slice(0, 4)]];
    case 'upcoming': {
      const days = new Map();
      for (const t of open) if (t.due > d) days.set(t.due, [...(days.get(t.due) || []), t]);
      return [...days].map(([k, v]) => [fmtDay(k), v]);
    }
    case 'todos': return split(open);
    case 'all': return [...split(open), ['노트', notes]];
    case 'notes': return [['모든 노트', notes]];
    case 'done': return [['완료한 일', done]];
    default: {
      const f = route.view === 'folder' ? x => x.folder === route.arg : x => x.tags?.includes(route.arg);
      return [['할 일', open.filter(f)], ['노트', notes.filter(f)], ['완료한 일', done.filter(f)]];
    }
  }
}
const EMPTY = {
  all: '아직 할 일과 노트가 없어요. 위에서 하나 추가해 보세요.',
  today: '오늘 할 일이 없어요. 위에서 하나 추가해 보세요.', upcoming: '예정된 일이 없어요.', todos: '할 일이 없어요. 위에서 하나 추가해 보세요.',
  notes: '아직 노트가 없어요. ‘새 노트’를 눌러 시작하세요.', done: '완료한 일이 여기에 모여요.', folder: '이 폴더는 비어 있어요.', tag: '이 태그를 쓴 항목이 없어요.',
};

function checkbox(t) {
  return h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: t.done, 'aria-label': `${t.title || '제목 없음'} 완료`, 'data-key': 'c' + t.id, onchange: e => setDone(t.id, e.target.checked) }));
}
// 책갈피는 노트 순서가 바뀌지 않도록 수정 시각(updated)을 건드리지 않습니다.
const bookmark = n => h('button', { className: 'mark', 'data-key': 'm' + n.id, 'aria-pressed': String(!!n.marked), 'aria-label': `${n.title || '제목 없음'} 책갈피`, title: n.marked ? '책갈피 빼기' : '책갈피 꽂기',
  onclick: () => get('notes', n.id) && store.write([{ type: 'patch', kind: 'notes', id: n.id, data: { marked: !n.marked } }]) });
function row(x, extra, pick) {
  const isNote = x.kind === 'notes', d = today(), meta = [];
  if (!isNote) {
    if (x.due) meta.push(h('span', { className: !x.done && x.due < d ? 'late' : '' }, fmtDay(x.due)));
    if (x.repeat) meta.push(h('span', {}, REPEATS[x.repeat]));
    const n = (x.noteIds || []).filter(id => get('notes', id)).length;
    if (n) meta.push(h('span', {}, `노트 ${n}`));
  } else meta.push(h('span', {}, fmtDay(toStr(new Date(x.updated)))));
  if (x.folder) meta.push(h('span', {}, x.folder));
  for (const t of x.tags || []) meta.push(h('span', {}, '#' + t));
  const body = isNote ? x.body.trim().replace(/\s+/g, ' ').slice(0, 140) : '';
  const key = `${x.kind}/${x.id}`;
  return h('li', { className: `${pick ? 'choosing' : ''} ${pick && picking.has(key) ? 'picked' : ''} ${isNote ? 'note' : ''} ${x.done ? 'done' : ''} ${route.open?.id === x.id ? 'sel' : ''}` },
    pick ? h('label', { className: 'check' }, pickbox(key, x.title)) : isNote ? bookmark(x) : checkbox(x),
    h('button', { className: 'row', 'data-key': 'r' + x.id, 'data-pick': extra ? null : key, 'aria-pressed': pick ? String(picking.has(key)) : null, onclick: () => pick ? togglePick(key) : openItem(x.kind, x.id) },
      h('b', {}, x.title || (isNote && body ? body.slice(0, 40) : '제목 없음')), body && x.title && h('span', { className: 'snip' }, body), meta.length ? h('span', { className: 'meta' }, meta) : null),
    extra);
}
const rows = (items, extra) => h('ul', { className: 'rows' + (items[0].kind === 'notes' ? ' notes' : '') }, items.map(x => row(x, extra?.(x), picking && !extra)));

function keepFocus(box, draw) {
  const key = box.contains(document.activeElement) && document.activeElement.dataset.key;
  draw();
  if (key) box.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus();
}

function render() {
  if (!store) return;
  const waiting = booting || !store.ready;
  document.body.dataset.view = route.view;
  $('title').textContent = VIEWS[route.view] || (route.view === 'tag' ? '#' : '') + route.arg;
  // 할 일 화면에는 할 일 입력만, 노트 화면에는 새 노트만, 전체 화면에는 둘 다 보여 줍니다.
  $('quick').hidden = !$('search').hidden || !['all', 'today', 'upcoming', 'todos', 'tag'].includes(route.view);
  $('newNote').hidden = !['all', 'notes', 'folder'].includes(route.view);
  $('searchBtn').hidden = false;
  $('searchBtn').setAttribute('aria-expanded', String(!$('search').hidden));
  $('folderBar').hidden = route.view !== 'folder' || waiting;
  renderPick(waiting);
  $('newNote').disabled = $('quickText').disabled = waiting;
  renderNav();
  renderAccount();
  keepFocus($('list'), () => {
    if (waiting) return $('list').replaceChildren(h('p', { className: 'empty' }, denied ? '이 앱은 주인의 계정만 쓸 수 있어요. 메뉴에서 로그아웃한 뒤 다른 계정으로 로그인해 주세요.' : '불러오는 중…'));
    let gs = groups().filter(g => g[1].length);
    if (!gs.length && hasShelf() && folderNames().length) gs = [[route.view === 'all' ? '노트' : '모든 노트', []]]; // 폴더만 있을 때도 선택 버튼이 보이게
    const todayEmpty = route.view === 'today' && !$('search').value.trim() && !gs.some(g => g[1][0].kind === 'todos');
    const empty = h('p', { className: 'empty' }, $('search').value.trim() ? '검색 결과가 없어요.' : EMPTY[route.view]);
    const top = hasShelf() ? [shelf()] : [];
    $('list').replaceChildren(...top, ...(todayEmpty || !gs.length ? [empty] : []), ...gs.flatMap(([name, items, cls], i) => [h('h2', { className: 'group ' + (cls || '') }, !i && pickToggle(), `${name} ${items.length}`), items.length ? rows(items) : h('p', { className: 'empty' }, EMPTY.notes)]));
  });
  renderDetail(waiting);
}

function tally(key) {
  const m = new Map();
  for (const x of [...all('todos').filter(t => !t.done), ...all('notes')]) for (const v of [x[key]].flat()) if (v) m.set(v, (m.get(v) || 0) + 1);
  if (key === 'folder') for (const f of folderNames()) if (!m.has(f)) m.set(f, 0);
  if (route.view === (key === 'tags' ? 'tag' : 'folder') && !m.has(route.arg)) m.set(route.arg, 0);
  return [...m].sort((a, b) => a[0].localeCompare(b[0], 'ko'));
}
function renderNav() {
  const d = today(), open = all('todos').filter(t => !t.done);
  const n = { today: open.filter(t => t.due && t.due <= d).length, upcoming: open.filter(t => t.due > d).length, todos: open.length, notes: store.data.notes.size };
  const link = (view, arg, label, count) => h('a', { href: hashOf({ view, arg }), 'data-key': view + arg, 'data-view': view, 'aria-current': route.view === view && route.arg === arg ? 'page' : null }, h('span', {}, label), count ? h('span', { className: 'n' }, String(count)) : null);
  const folders = tally('folder'), tags = tally('tags');
  keepFocus($('nav'), () => $('nav').replaceChildren(
    ...Object.entries(VIEWS).map(([v, l]) => link(v, '', l, n[v])),
    h('div', { className: 'navh' }, h('h2', {}, '폴더'), h('button', { 'data-key': 'navNew', 'aria-label': '새 폴더 만들기', onclick: createFolder }, '+ 추가')),
    ...folders.map(([f, c]) => link('folder', f, f, c)),
    ...(tags.length ? [h('h2', {}, '태그'), ...tags.map(([t, c]) => link('tag', t, '#' + t, c))] : [])));
  keepFocus($('tabs'), () => $('tabs').replaceChildren(link('all', '', '전체'), link('today', '', '오늘'), link('todos', '', '할 일'), link('notes', '', '노트')));
}
function renderAccount() {
  const s = { local: '이 기기에만 저장돼요', offline: '오프라인 · 연결되면 동기화돼요', syncing: denied ? '저장할 수 없음' : '동기화 중…', synced: '동기화됨' }[store.status()];
  $('account').replaceChildren(h('strong', {}, booting ? '연결 확인 중…' : s),
    ...(cloudError ? [h('span', {}, cloudError)] : []),
    ...(user ? [h('span', {}, user.email || ''), h('button', { className: 'btn', disabled: leaving, onclick: logOut }, leaving ? '로그아웃 중…' : '로그아웃')]
      : cloud && !booting ? [h('button', { className: 'btn primary', onclick: signIn }, 'Google로 로그인')] : []));
}

/* ---------- 상세 ---------- */
let shown = null; // { key, sync }
function renderDetail(waiting) {
  const o = route.open, item = o && get(o.kind, o.id);
  if (o && !item && !waiting) { // 다른 기기에서 삭제됨
    history.replaceState(null, '', hashOf({ ...route, open: null }));
    route.open = null;
  }
  document.body.classList.toggle('open', !!item);
  if (!item) { shown = null; $('detail').replaceChildren(); return; }
  const key = o.kind + o.id;
  if (shown?.key !== key) { shown = { key, sync: buildDetail(o.kind, o.id) }; $('detail').scrollTop = 0; }
  shown.sync(item);
}
const setValue = (el, field, v) => { if (el !== document.activeElement && !(pending?.fields && field in pending.fields) && el.value !== v) el.value = v; };

function buildDetail(kind, id) {
  const isNote = kind === 'notes';
  const title = h('textarea', { className: 'ttl', rows: 1, placeholder: '제목', 'aria-label': '제목', oninput: e => queue(kind, id, { title: e.target.value.replace(/\n/g, ' ') }), onblur: flush,
    onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); (body || title).focus(); if (!body) title.blur(); } } });
  const body = isNote && h('textarea', { className: 'body', placeholder: '내용을 적어 보세요', 'aria-label': '내용', oninput: e => queue(kind, id, { body: e.target.value }), onblur: flush });
  const check = h('div');
  const due = h('input', { type: 'date', id: 'fDue', onchange: e => {
    const v = e.target.value;
    patch(kind, id, { due: v, anchorDay: v ? dayOf(v) : 0, ...(v ? {} : { repeat: '' }) });
  } });
  const repeat = h('select', { id: 'fRepeat', onchange: e => {
    const t = get(kind, id), d = t.due || today();
    patch(kind, id, e.target.value ? { repeat: e.target.value, due: d, anchorDay: t.anchorDay || dayOf(d) } : { repeat: '' });
  } }, Object.entries(REPEATS).map(([v, l]) => h('option', { value: v }, l)));
  const NEW = '\n'; // 폴더 이름에는 들어갈 수 없는 값
  const folder = h('select', { id: 'fFolder', onchange: async () => {
    if (folder.value !== NEW) return patch(kind, id, { folder: folder.value });
    folder.value = get(kind, id).folder;
    const name = await createFolder();
    if (name) patch(kind, id, { folder: name });
  } });
  let drawn = '';
  const tagInput = h('input', { id: 'fTag', placeholder: '태그 추가', autocomplete: 'off', enterkeyhint: 'done', onchange: addTag, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addTag(); } } });
  function addTag() {
    const v = cleanTag(tagInput.value), tags = get(kind, id)?.tags || [];
    tagInput.value = '';
    if (v && !tags.includes(v)) patch(kind, id, { tags: [...tags, v] });
  }
  const chips = h('div', { className: 'chips' }, tagInput);

  // 할 일 ↔ 노트 연결
  const other = isNote ? 'todos' : 'notes';
  const linked = h('div'), pick = h('div', { className: 'pick', hidden: true });
  const setLink = (otherId, on) => {
    const todoId = isNote ? otherId : id, noteId = isNote ? id : otherId;
    const ids = (get('todos', todoId)?.noteIds || []).filter(x => x !== noteId);
    patch('todos', todoId, { noteIds: on ? [...ids, noteId] : ids });
  };
  const isLinked = x => isNote ? x.noteIds?.includes(id) : get(kind, id)?.noteIds?.includes(x.id);
  const finder = h('input', { placeholder: isNote ? '할 일을 찾거나 새로 만들기' : '노트를 찾거나 새로 만들기', 'aria-label': isNote ? '연결할 할 일' : '연결할 노트', autocomplete: 'off', oninput: drawPick, onfocus: drawPick,
    onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (finder.value.trim()) createLinked(); } } });
  function createLinked() {
    const { title: t, tags } = parseQuick(finder.value), f = get(kind, id).folder;
    if (!t) return;
    if (isNote) addTodo({ title: t, tags, folder: f, noteIds: [id] }); else setLink(addNote({ title: t, tags, folder: f }), true);
    finder.value = ''; pick.hidden = true;
  }
  function drawPick() {
    const q = finder.value.trim().toLowerCase();
    const hits = all(other).filter(x => !x.done && !isLinked(x) && (x.title || x.body || '').toLowerCase().includes(q)).sort(byNew).slice(0, 5);
    pick.replaceChildren(...hits.map(x => h('button', { type: 'button', onclick: () => { setLink(x.id, true); finder.value = ''; pick.hidden = true; } }, x.title || x.body?.slice(0, 40) || '제목 없음')),
      ...(q ? [h('button', { type: 'button', onclick: createLinked }, `‘${finder.value.trim()}’ 새로 만들기`)] : []));
    pick.hidden = !pick.children.length;
  }
  const links = h('div', { className: 'links', onfocusout: e => { if (!links.contains(e.relatedTarget)) setTimeout(() => { if (!links.contains(document.activeElement)) pick.hidden = true; }, 150); } },
    h('span', { className: 'lab' }, isNote ? '연결된 할 일' : '연결된 노트'), linked, finder, pick);

  const field = (label, el, forId) => [h('label', { htmlFor: forId }, label), el];
  $('detail').replaceChildren(
    h('div', { className: 'bar' }, h('button', { className: 'icon', 'aria-label': '목록으로 돌아가기', onclick: closeDetail }, '←'), h('button', { className: 'btn danger', onclick: () => removeItem(kind, id) }, '삭제'),
      isNote && h('button', { className: 'btn primary', onclick: closeDetail }, '완료')),
    h('div', { className: 'headline' }, !isNote && check, title), ...(body ? [body] : []), ...(isNote ? [links] : []),
    h('div', { className: 'fields' }, ...(isNote ? [] : [...field('마감일', due, 'fDue'), ...field('반복', repeat, 'fRepeat')]), ...field('폴더', folder, 'fFolder'), ...field('태그', chips, 'fTag')),
    ...(isNote ? [] : [links]));

  return item => {
    setValue(title, 'title', item.title);
    if (body) setValue(body, 'body', item.body);
    if (!isNote) {
      keepFocus(check, () => check.replaceChildren(checkbox({ id, ...item })));
      setValue(due, 'due', item.due); repeat.value = item.repeat;
    }
    const names = folderNames();
    if (drawn !== JSON.stringify(names)) {
      drawn = JSON.stringify(names);
      folder.replaceChildren(h('option', { value: '' }, '폴더 없음'), ...names.map(n => h('option', { value: n }, n)), h('option', { value: NEW }, '+ 새 폴더 만들기'));
    }
    folder.value = item.folder;
    [...chips.querySelectorAll('.chip')].forEach(c => c.remove());
    tagInput.before(...item.tags.map(t => h('button', { className: 'chip', 'aria-label': `태그 ${t} 삭제`, onclick: () => patch(kind, id, { tags: get(kind, id).tags.filter(x => x !== t) }) }, `#${t} ×`)));
    const xs = all(other).filter(isLinked);
    keepFocus(linked, () => linked.replaceChildren(...(xs.length ? [rows(xs, x => h('button', { className: 'icon', 'aria-label': '연결 해제', onclick: () => setLink(x.id, false) }, '×'))] : [])));
  };
}

/* ---------- 입력 ---------- */
$('quick').addEventListener('submit', e => {
  e.preventDefault();
  const { title, tags } = parseQuick($('quickText').value);
  if (!title) return $('quickText').focus();
  const due = $('quickDue').value;
  if (route.view === 'tag' && !tags.includes(route.arg)) tags.push(route.arg);
  addTodo({ title, tags, due, anchorDay: due ? dayOf(due) : 0, folder: route.view === 'folder' ? route.arg : '' });
  $('quickText').value = '';
  $('quickDue').value = route.view === 'today' ? today() : '';
  $('quickText').focus();
  if (route.view === 'today' && due !== today()) toast(due ? `${fmtDay(due)} 할 일로 추가했어요` : '모든 할 일에 추가했어요');
  if (route.view === 'upcoming' && !(due > today())) toast('모든 할 일에 추가했어요');
});
$('newNote').addEventListener('click', () => {
  openItem('notes', addNote({ folder: route.view === 'folder' ? route.arg : '', tags: route.view === 'tag' ? [route.arg] : [] }));
  $('detail').querySelector('.ttl').focus();
});
$('search').addEventListener('input', render);
function toggleSearch() {
  $('search').hidden = !$('search').hidden;
  $('search').value = '';
  render();
  $($('search').hidden ? 'searchBtn' : 'search').focus();
}
$('searchBtn').addEventListener('click', toggleSearch);
$('renameFolder').addEventListener('click', renameFolder);
$('deleteFolder').addEventListener('click', deleteFolder);
$('theme').addEventListener('change', e => { localStorage.setItem('todo-note-theme', e.target.value); applyTheme(); });
$('theme').querySelector(`[value=${localStorage.getItem('todo-note-theme') || 'auto'}]`).checked = true;
let menuWatch = null;
$('menu').addEventListener('click', () => {
  document.body.classList.add('menu');
  // 메뉴가 열려 있을 때 뒤로 가기를 누르면 메뉴만 닫습니다.
  if (window.CloseWatcher && !menuWatch) { menuWatch = new CloseWatcher(); menuWatch.onclose = () => { menuWatch = null; closeMenu(); }; }
});
function closeMenu() {
  document.body.classList.remove('menu');
  menuWatch?.destroy();
  menuWatch = null;
}
$('scrim').addEventListener('click', () => closeMenu());
$('side').addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.isComposing || $('ask').open || $('move').open) return;
  if (document.body.classList.contains('menu')) closeMenu();
  else if (picking) endPick();
  else if (document.activeElement === $('search')) toggleSearch();
  else closeDetail();
});

let toastTimer;
function toast(msg, action, fn, ms = 6000) {
  clearTimeout(toastTimer);
  $('toast').replaceChildren(h('span', {}, msg), ...(action ? [h('button', { onclick: () => { $('toast').replaceChildren(); fn(); } }, action)] : []));
  toastTimer = setTimeout(() => $('toast').replaceChildren(), ms);
}

/* ---------- 시작 ---------- */
async function signIn() {
  try { await cloud.signIn(); }
  catch (e) { console.error(e); toast(e.code === 'auth/network-request-failed' ? '인터넷 연결을 확인해 주세요' : `로그인하지 못했어요 (${e.code || e.message})`); }
}
// 로그아웃하면 이 기기에 저장된 사본도 지웁니다. 서버에 없는 글이 있으면 먼저 묻습니다.
let leaving = false;
async function logOut() {
  flush();
  leaving = true; render();
  const local = new LocalStore(() => {});
  local.close();
  try {
    const sent = denied || (await cloud.allSent() && local.isEmpty());
    if (!sent && !confirm('아직 서버에 올라가지 않은 내용이 있어요. 지금 로그아웃하면 그 내용은 사라져요. 그래도 로그아웃할까요?')) return;
    const keep = denied; // 허용되지 않은 계정이면 이 기기에만 있는 글은 남겨 둡니다.
    await cloud.signOut();
    if (!keep) local.clear();
  } catch (e) { console.error(e); toast('로그아웃하지 못했어요. 다시 시도해 주세요'); }
  finally { leaving = false; render(); }
}
function useStore(next) { store?.close(); store = next; }
function cloudFail(e) {
  console.error(e);
  if (e.code === 'permission-denied') denied = true;
  cloudError = denied ? '이 계정은 이 앱을 쓸 수 없어요.' : `동기화 오류 (${e.code || e.message})`;
  render();
}
async function moveLocal(target) {
  const local = new LocalStore(() => {});
  local.close();
  if (local.isEmpty()) return;
  try { const n = await target.importFrom(local); local.clear(); if (n) toast(`이 기기의 항목 ${n}개를 옮겼어요`); }
  catch (e) { if (e.code === 'permission-denied') return; console.error(e); toast('이 기기의 기존 항목은 다음 접속 때 옮길게요'); }
}
async function start() {
  route = parseHash();
  $('quickDue').value = route.view === 'today' ? today() : '';
  store = new LocalStore(render);
  booting = !!localStorage.getItem('todo-note-signed-in');
  render();
  try { cloud = await connect(); }
  catch (e) { console.error(e); cloudError = 'Firebase에 연결하지 못했어요. 인터넷을 확인하고 새로고침해 주세요.'; }
  // 로그인한 적이 있는데 연결이 안 되면, 빈 로컬 화면 대신 대기 상태로 둡니다.
  if (!cloud) { if (!booting || !cloudError) booting = false; return render(); }
  cloud.onUser(u => {
    flush();
    const left = !u && user && cloud.wiping();
    user = u; booting = false; cloudError = ''; denied = false;
    if (u) {
      cloud.keep();
      localStorage.setItem('todo-note-signed-in', '1');
      const c = new CloudStore(cloud.fs, cloud.db, u.uid, render, cloudFail);
      useStore(c);
      moveLocal(c);
    } else {
      localStorage.removeItem('todo-note-signed-in');
      useStore(new LocalStore(render));
    }
    render();
    // 열려 있는 탭마다 연결을 닫고 새로 열면, 시작할 때 사본이 지워집니다.
    if (left) cloud.close().catch(console.error).finally(() => { history.replaceState(null, '', './'); location.reload(); });
  });
}
addEventListener('online', render);
addEventListener('offline', render);
let lastDay = today();
setInterval(() => { if (today() !== lastDay) { if ($('quickDue').value === lastDay) $('quickDue').value = today(); lastDay = today(); render(); } }, 30000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
start();
