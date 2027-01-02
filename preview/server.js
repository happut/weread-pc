// preview/server.js — 本地可视化预览：用真实模块 + 真实 CSS + 代表数据装配页面，无需连接微信读书。
// 运行：npm run preview  →  http://localhost:4173/ （统计+侧栏）  /settings （设置面板）
// 仅用于看视觉效果；数据为代表样例，非真实账号数据。
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function between(src, a, b) {
  const i = src.indexOf(a); const j = src.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('preview marker not found: ' + a);
  return src.slice(i, j);
}

function cover(color, ch) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='60' height='80'><rect width='60' height='80' fill='${color}'/><text x='30' y='48' font-size='26' fill='white' text-anchor='middle' font-family='sans-serif'>${ch}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
const BOOKS = [
  { bookId: 'b1', title: '百年孤独', author: '加西亚·马尔克斯', cover: cover('#2f7de1', '百') },
  { bookId: 'b2', title: '人类简史', author: '尤瓦尔·赫拉利', cover: cover('#b8860b', '人') },
  { bookId: 'b3', title: '活着', author: '余华', cover: cover('#d1495b', '活') },
  { bookId: 'b4', title: '三体', author: '刘慈欣', cover: cover('#3a7a5c', '三') },
  { bookId: 'b5', title: '思考，快与慢', author: '丹尼尔·卡尼曼', cover: cover('#7a5af5', '思') }
];

function sampleData() {
  const openBooks = [
    Object.assign({ pinned: false }, BOOKS[0], { vm: BOOKS[0] }),
    Object.assign({ pinned: false }, BOOKS[1], { vm: BOOKS[1] }),
    Object.assign({ pinned: true }, BOOKS[2], { vm: BOOKS[2] })
  ];
  const daily = {}, weekDaily = {}, monthBuckets = {}, history = {};
  let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let d = 1; d <= 18; d++) { const k = `2026-09-${String(d).padStart(2, '0')}`; const s = rnd() < 0.2 ? 0 : Math.round(600 + rnd() * 6600); daily[k] = s; history[k] = s; }
  for (let d = 14; d <= 18; d++) { const k = `2026-09-${String(d).padStart(2, '0')}`; weekDaily[k] = daily[k]; }
  [[2025, 10], [2025, 11], [2025, 12], [2026, 1], [2026, 2], [2026, 3], [2026, 4], [2026, 5], [2026, 6], [2026, 7], [2026, 8], [2026, 9]]
    .forEach(([y, m]) => { monthBuckets[`${y}-${String(m).padStart(2, '0')}`] = Math.round((18 + rnd() * 45) * 3600); });
  const cur = new Date(2025, 8, 19);
  while (cur <= new Date(2026, 8, 18)) {
    const k = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    if (!(k in history)) history[k] = rnd() < 0.28 ? 0 : Math.round(300 + rnd() * 6900);
    cur.setDate(cur.getDate() + 1);
  }
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const cnt = (o) => Object.values(o).filter(x => x > 0).length;
  const bundle = {
    ok: true, source: 'agent', fetchedAt: new Date(2026, 8, 18, 9, 30).getTime(),
    totals: {
      week: { seconds: sum(weekDaily), dayAvgSeconds: Math.round(sum(weekDaily) / 7), compare: 0.18, readDays: cnt(weekDaily) },
      month: { seconds: sum(daily), dayAvgSeconds: Math.round(sum(daily) / 18), compare: -0.06, readDays: cnt(daily) },
      year: { seconds: sum(monthBuckets), dayAvgSeconds: Math.round(sum(monthBuckets) / 365), compare: null, readDays: 140 },
      overall: { seconds: 3600 * 1180, dayAvgSeconds: 2600, compare: null, readDays: 420 }
    },
    daily, weekDaily, monthBuckets, readDays: 140,
    share: {
      week: { hadReadingCount: 4, finishReadingCount: 0, readingWordCount: 48000, finishReadingWordCount: 0, notesCount: 9 },
      month: { hadReadingCount: 14, finishReadingCount: 3, readingWordCount: 276048, finishReadingWordCount: 90000, notesCount: 56 },
      year: { hadReadingCount: 62, finishReadingCount: 12, readingWordCount: 3200000, finishReadingWordCount: 1500000, notesCount: 240, finishReadingBookIds: ['b3', 'b4', 'b2'] }
    },
    preference: [
      { category: '文学', seconds: 72000 }, { category: '历史', seconds: 54000 }, { category: '科幻', seconds: 36000 },
      { category: '心理', seconds: 21600 }, { category: '经济', seconds: 14400 }
    ],
    topBooks: BOOKS.map((b, i) => Object.assign({}, b, { seconds: [36000, 25200, 18000, 14400, 10800][i] })),
    medals: [{ title: '21天阅读挑战' }, { title: '世界读书日' }, { title: '21天阅读挑战' }, { title: '阅读达人' }]
  };
  const yearBooks = { year: 2026, loading: false, total: 3, wordText: '150万字', books: [BOOKS[2], BOOKS[3], BOOKS[1]] };
  return { bundle, history, openBooks, yearBooks };
}

const DATE_OVERRIDE = `(function(){const RD=Date;function FD(...a){if(a.length)return new RD(...a);return new RD(2026,8,18,10,0,0);}FD.now=()=>new RD(2026,8,18,10,0,0).getTime();FD.parse=RD.parse;FD.UTC=RD.UTC;FD.prototype=RD.prototype;window.Date=FD;})();`;

function shell(style, body, extra) {
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8">${style}
<style>html,body{margin:0;padding:0;}${extra || ''}
.preview-tag{position:fixed;top:6px;right:10px;z-index:999;font:11px sans-serif;color:#888;background:rgba(255,255,255,.85);padding:2px 8px;border-radius:8px;}
</style></head><body><div class="preview-tag" style="position:fixed;top:6px;right:10px;left:auto;z-index:999;">代表数据预览 · 2026-09-18 · 真实代码渲染</div>${body}</body></html>`;
}

function mainPage() {
  const html = read('index.html');
  const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>') + 8);
  const aside = html.slice(html.indexOf('<aside id="readSide"'), html.indexOf('</aside>') + 8);
  const r = read('renderer.js');
  const updHighlight = between(r, 'function updateSidebarHighlight()', '// 继续阅读卡片');
  const continueBlock = between(r, "const rsContinueEl = document.getElementById('rsContinue');", 'function paintReadSide()');
  const paintReadSide = between(r, 'function paintReadSide()', 'function rememberOpenBook(');
  const paintSideReadTime = between(r, 'function paintSideReadTime(vm) {', 'async function refreshSideReadTime(');
  const data = sampleData();
  const body = `${aside}<div id="stats" class="show"></div>
<script>${DATE_OVERRIDE}</script>
<script>${read('stats-data.js')}</script>
<script>${read('stats-view.js')}</script>
<script>${read('settings-view.js')}</script>
<script>
const DATA=${JSON.stringify(data)};
const readSideListEl=document.getElementById('readSideList');
const sideRtEl=document.getElementById('sideReadTime');
const LAST_READ_BOOK_KEY='wereadpc.lastReadBookId';
let openBooks=DATA.openBooks; let currentOpenBookId='b1'; let mode='shelf';
function openBook(vm){currentOpenBookId=String(vm.bookId);updateSidebarHighlight();paintReadSide();}
function openSideMenu(){} function closeOpenBook(){}
localStorage.setItem('wereadpc.dailyGoal','30');
function dailyGoalMinutes(){return window.SettingsView.normalizeDailyGoal(localStorage.getItem('wereadpc.dailyGoal'));}
${updHighlight}
${continueBlock}
${paintReadSide}
${paintSideReadTime}
const SD=window.StatsData, SV=window.StatsView;
let vm=SD.buildStatsViewModel(DATA.bundle,null,2026,'month');
function mount(){
  vm.yearCalendar=SD.buildYearCalendar(DATA.history,SD.localDay(new Date()));
  vm.yearBookYears=[2026,2025,2024];
  vm.yearBooks=DATA.yearBooks;
  SV.render(document.getElementById('stats'),vm,{onDim:(d)=>{vm=SD.withDim(vm,d);mount();},onOpenBook:()=>{},onYearChange:()=>{},onSettings:()=>{location.href='/settings';}});
}
mount();
paintReadSide();
paintSideReadTime(vm);
document.getElementById('navShelf').classList.remove('active');
document.getElementById('navStats').classList.add('active');
</script>`;
  return shell(style, body, '#stats{position:static !important;display:block !important;margin-left:var(--side-w);width:calc(100% - var(--side-w);min-height:100vh;box-sizing:border-box;}#readSide{position:fixed;height:900px;}');
}

function settingsPage() {
  const html = read('index.html');
  const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>') + 8);
  const body = `<div id="stgBox" style="max-width:560px;margin:24px auto;"></div>
<script>${read('settings-view.js')}</script>
<script>
window.SettingsView.render(document.getElementById('stgBox'),{
  mode:'key',source:'auto',maskedKey:'wrk-****abcd',manualKey:'',manualCookie:'',
  theme:'system',syncReaderTheme:true,rtInterval:30,dailyGoal:30,
  update:{current:'${JSON.parse(read('package.json')).version}',state:'latest'}
},{onClose:()=>{location.href='/';}});
</script>`;
  return shell(style, body, 'body{background:var(--bg-page);}');
}

const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  let page;
  try {
    if (url === '/' || url === '/index.html') page = mainPage();
    else if (url === '/settings') page = settingsPage();
    else { res.writeHead(404); res.end('not found'); return; }
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('preview build error: ' + e.message); return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(page);
});
const PORT = Number(process.env.PORT) || 4173;
server.listen(PORT, () => {
  console.log('预览已启动（代表数据，非真实账号）：');
  console.log('  统计 + 侧栏  http://localhost:' + PORT + '/');
  console.log('  设置面板     http://localhost:' + PORT + '/settings');
});