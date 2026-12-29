// 날짜·반복·태그 계산. 날짜는 모두 기기 현지 시간 기준 'YYYY-MM-DD' 문자열입니다.
const pad = n => String(n).padStart(2, '0');
export const toStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => toStr(new Date());
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return toStr(d); };
export const dayOf = s => Number(s.slice(8));

export const REPEATS = { '': '반복 안 함', daily: '매일', weekdays: '평일마다', weekly: '매주', monthly: '매월' };

function addMonth(s, anchorDay) {
  const [y, m] = s.split('-').map(Number);
  const last = new Date(y, m + 1, 0).getDate(); // 다음 달의 마지막 날
  return toStr(new Date(y, m, Math.min(anchorDay, last)));
}
function step(s, repeat, anchorDay) {
  if (repeat === 'monthly') return addMonth(s, anchorDay);
  if (repeat === 'weekly') return addDays(s, 7);
  let n = addDays(s, 1);
  if (repeat === 'weekdays') while ([0, 6].includes(toDate(n).getDay())) n = addDays(n, 1);
  return n;
}
// 밀린 반복 일정은 건너뛰고, 오늘 이후의 첫 날짜를 돌려줍니다.
export function nextDue(due, repeat, now = today(), anchorDay = dayOf(due)) {
  let n = step(due, repeat, anchorDay);
  while (n <= now) n = step(n, repeat, anchorDay);
  return n;
}

export function fmtDay(s, now = today()) {
  if (s === now) return '오늘';
  if (s === addDays(now, 1)) return '내일';
  if (s === addDays(now, -1)) return '어제';
  const d = toDate(s);
  const year = s.slice(0, 4) === now.slice(0, 4) ? '' : `${d.getFullYear()}년 `;
  return `${year}${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`;
}

export const cleanTag = t => t.trim().replace(/^#+/, '').replace(/[\s,#]+/g, '');
// "장보기 #집" → { title: '장보기', tags: ['집'] }
export function parseQuick(text) {
  const tags = [];
  const title = text.replace(/(^|\s)#([^\s#]+)/g, (_, sp, t) => { const c = cleanTag(t); if (c && !tags.includes(c)) tags.push(c); return sp; })
    .replace(/\s+/g, ' ').trim();
  return { title, tags };
}
