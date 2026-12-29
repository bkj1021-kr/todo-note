// 화면이 그려지기 전에 밝기를 정합니다. 선택은 기기마다 따로 저장됩니다.
function applyTheme() {
  const t = localStorage.getItem('todo-note-theme') || 'auto';
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#18211d' : '#3d5a4c';
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
