// renderer.js — 控制条逻辑：字号缩放 / 自动翻页 / 快捷键
const webview = document.getElementById('weread');   // 服务 webview：书架取数 / 登录 / 自动 Key
const wrapEl = document.getElementById('wrap');
const fontLabel = document.getElementById('fontLabel');
const fontMinus = document.getElementById('fontMinus');
const fontPlus = document.getElementById('fontPlus');
const intervalInput = document.getElementById('interval');
const autoToggle = document.getElementById('autoToggle');
const rerenderBtn = document.getElementById('rerenderBtn');
const singlePageBtn = document.getElementById('singlePageBtn');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const statusEl = document.getElementById('status');
const shelfEl = document.getElementById('shelf');
const loadingEl = document.getElementById('loading');
const navShelfBtn = document.getElementById('navShelf');
const navDiscoverBtn = document.getElementById('navDiscover');
const navNotesBtn = document.getElementById('navNotes');
const navStatsBtn = document.getElementById('navStats');
const settingsBtn = document.getElementById('settingsBtn');
const statsEl = document.getElementById('stats');
const discoverEl = document.getElementById('discover');
const notesEl = document.getElementById('notes');
const detailEl = document.getElementById('detail');
const settingsEl = document.getElementById('settings');
const floatTurnEl = document.getElementById('floatTurn');
const floatPrevBtn = document.getElementById('floatPrevBtn');
const floatNextBtn = document.getElementById('floatNextBtn');

let mode = 'shelf';         // 'shelf' | 'reader'
let shelfBooted = false;    // 首次取数是否已发起
let currentVM = null;       // 当前视图模型
let pendingOpen = false;    // 正在打开某本书：等 reader 正文就绪再撤 loading
let pendingOpenBookId = null;
let libTab = 'shelf';       // 'shelf' | 'discover' | 'notes' | 'stats'，仅 mode==='shelf' 时有意义
let bubbleEl = null;      // 首次引导气泡节点
let widthBeforeSinglePage = null;  // 单栏 toggle 前记录的双栏窗口宽度，用于再点还原

// ---- 多 book webview 保活：切换书不重载 ----
// 每本书一个 webview，隐藏（display:none）但不销毁，阅读进度/滚动/画布均保留
const bookWebviews = new Map(); // bookId -> webview element
function activeWv() {
  const wv = currentOpenBookId ? bookWebviews.get(currentOpenBookId) : null;
  return wv || webview;
}
function activeGuestId() {
  try { return activeWv().getWebContentsId(); } catch (_) { return null; }
}
function showOnlyBookWebview(bookId) {
  for (const [id, wv] of bookWebviews) {
    wv.classList.toggle('is-hidden', id !== String(bookId));
  }
  // 服务 webview 仅在首页/统计时露出；阅读时藏起来，避免与 book webview 叠加
  webview.classList.toggle('is-hidden', !!bookId);
  if (!bookId) {
    for (const wv of bookWebviews.values()) wv.classList.add('is-hidden');
    webview.classList.remove('is-hidden');
  }
}
function destroyBookWebview(bookId) {
  const wv = bookWebviews.get(String(bookId));
  if (!wv) return;
  bookWebviews.delete(String(bookId));
  try { wv.remove(); } catch (_) {}
}

let fontSize = 1.0;       // 缩放系数：1.0 = 100%，即网页版当前档位字号（最小档 18px）
let autoTimer = null;
let domReady = false;     // 由 webview dom-ready 事件维护，比 readyState 属性可靠

// ---- 字号（缩放）----
// 2026-09 网页版正文是 canvas 渲染（.wr_canvasContainer > canvas），CSS font-size 对它无效，
// 网页版字号滑块最小一级 = 18px，只能靠浏览器级缩放把正文进一步缩小。
// 有效字号 ≈ 网页版当前档位字号 × zoom（按最小档 18px 估算）
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.05;
const BASE_PX = 18; // 网页版最小一级的字号

// ---- 用户偏好持久化：缩放比例与自动翻页间隔，重启后恢复 ----
const FONT_SIZE_KEY = 'wereadpc.fontSize';
const AUTO_INTERVAL_KEY = 'wereadpc.autoInterval';
try {
  const savedZoom = parseFloat(localStorage.getItem(FONT_SIZE_KEY));
  if (isFinite(savedZoom)) fontSize = clampZoom(savedZoom);
  const savedSec = parseInt(localStorage.getItem(AUTO_INTERVAL_KEY), 10);
  if (isFinite(savedSec) && savedSec >= 3 && savedSec <= 600) intervalInput.value = savedSec;
} catch (_) {}
applyFont();   // 立即刷新工具条上的缩放标签（domReady 前不注入 guest）

// ---- 外观：三选持久化，启动即下发 main 进程 nativeTheme ----
const THEME_KEY = 'wereadpc.theme';
function currentTheme() {
  try { return window.SettingsView.normalizeTheme(localStorage.getItem(THEME_KEY)); } catch (_) { return 'system'; }
}
window.wereadPC.setTheme(currentTheme()).catch(() => {});

// ---- 阅读器夜间模式同步：写 guest 自带的 wr_theme（white/dark），不注入 CSS ----
const SYNC_READER_THEME_KEY = 'wereadpc.syncReaderTheme';
function syncReaderThemeOn() {
  try { return localStorage.getItem(SYNC_READER_THEME_KEY) !== '0'; } catch (_) { return true; }
}
function systemDarkNow() {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (_) { return false; }
}
function wrThemeWant() {
  return window.SettingsView.wrThemeFor(currentTheme(), systemDarkNow());
}
function readerThemeSyncJs(want) {
  const w = JSON.stringify(want);
  // 站点主题键 wr_theme 是 cookie（bundle 常量 COOKIE_THEME），localStorage 只是镜像；
  // 比对 cookie，不一致则写 cookie + 镜像并 reload 一次（自限）。
  // 写入前必须把 host 级和 domain 级旧 cookie 都清掉再统一写 domain 级：
  // 站点原 cookie 带 domain=.weread.qq.com，若只写 host 级会出现同名双 cookie，
  // document.cookie 按创建时间排序站点旧的永远在前，首值比对永不收敛 → 无限重载。
  // 阅读页判断放在 guest 内做（location.pathname）：宿主 getURL 在 reload 后可能拿到变化中的地址
  return '(function(){try{if(location.pathname.indexOf("/web/reader/")===-1)return "skip";'
    + 'var m=document.cookie.match(/(?:^|;\\s*)wr_theme=([^;]*)/);'
    + 'var cur=m?m[1]:"";'
    + 'if(cur!==' + w + '){'
    + 'var ex="; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";'
    + 'document.cookie="wr_theme="+ex;'
    + 'document.cookie="wr_theme=; domain=.weread.qq.com"+ex;'
    + 'document.cookie="wr_theme="+' + w + '+"; path=/; domain=.weread.qq.com; max-age=31536000";'
    + 'try{localStorage.setItem("wr_theme",' + w + ');}catch(e){}'
    + 'location.reload();return "reloaded";}'
    + 'return "ok";}catch(e){return "err:"+e.message;}})()';
}
// 每个 webview 对同一目标值只注入一次（reload 后 dom-ready 重置），
// 避免 onThemeChange 与 dom-ready 等路径并发注入触发重复 reload
const readerThemeApplied = new WeakMap();
function applyReaderThemeSync(wv) {
  if (!wv || !syncReaderThemeOn()) return;
  const want = wrThemeWant();
  if (readerThemeApplied.get(wv) === want) return;
  readerThemeApplied.set(wv, want);
  wv.executeJavaScript(readerThemeSyncJs(want))
    .then((r) => {
      if (r === 'skip' || r === 'ok') return;
      console.info('[theme-sync] wr_theme →', want, '(' + r + ')');
    })
    .catch(() => { readerThemeApplied.delete(wv); });
}
function applyReaderThemeSyncAll() {
  for (const wv of bookWebviews.values()) applyReaderThemeSync(wv);
  applyReaderThemeSync(webview);
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (currentTheme() === 'system') applyReaderThemeSyncAll();
});


// ---- 翻页：优先点新版底部分页按钮，否则模拟方向键 + 滚动兜底 ----
const TURN_JS = `
(function () {
  const btns = [...document.querySelectorAll('.renderTarget_pager_button')];
  const next = btns.length > 1 ? btns[btns.length - 1] : btns[0];
  if (next && next.offsetParent !== null) { next.click(); return 'click'; }
  const oldBtn = document.querySelector('.readerFooter_button');
  if (oldBtn && oldBtn.offsetParent !== null) { oldBtn.click(); return 'click-old'; }
  const ev = new KeyboardEvent('keydown', {
    key: 'ArrowRight', code: 'ArrowRight',
    keyCode: 39, which: 39, bubbles: true, cancelable: true
  });
  (document.activeElement || document.body).dispatchEvent(ev);
  document.dispatchEvent(ev);
  window.scrollBy({ top: Math.round(window.innerHeight * 0.85), behavior: 'smooth' });
  return 'key+scroll';
})();
`;

const TURN_PREV_JS = `
(function () {
  const btns = [...document.querySelectorAll('.renderTarget_pager_button')];
  const prev = btns[0];
  if (btns.length > 1 && prev && prev.offsetParent !== null) { prev.click(); return 'click'; }
  const ev = new KeyboardEvent('keydown', {
    key: 'ArrowLeft', code: 'ArrowLeft',
    keyCode: 37, which: 37, bubbles: true, cancelable: true
  });
  (document.activeElement || document.body).dispatchEvent(ev);
  document.dispatchEvent(ev);
  return 'ok';
})();
`;

// ---- 阅读模式（上下滚动 / 翻页）----
// 该模式由微信读书服务端按账号保存，本地存储里没有可改的键；
// 唯一稳妥路径是"点阅读页内那个模式切换控件"（等价用户点击，走官方逻辑）。
// 控件选择器未知且易变，故按"可见 + 短文本命中模式字样"动态定位，不写死 class。
const MODE_LABEL_RE = '上下滚动|翻页阅读|左右翻页|仿真翻页';
// 真实控件：阅读页工具栏里的 <div class="wr_tooltip_container">，文案即当前/目标模式。
// 合成 .click() 打不动它（监听的是 pointer/mouse 事件序列，或绑在子节点上），
// 所以定位后派发完整的 pointerdown→mousedown→pointerup→mouseup→click，并兜底点子节点。
const MODE_FIND_JS = `
(function () {
  var re = /${MODE_LABEL_RE}/;
  var boxes = [].slice.call(document.querySelectorAll('.wr_tooltip_container'));
  for (var i = 0; i < boxes.length; i++) {
    var t = (boxes[i].textContent || '').replace(/\\s/g, '');
    var r = boxes[i].getBoundingClientRect();
    if (re.test(t) && r.width > 0 && r.height > 0) return boxes[i].textContent.trim();
  }
  return null;
})();
`;
const MODE_CLICK_JS = `
(function () {
  var re = /${MODE_LABEL_RE}/;
  var boxes = [].slice.call(document.querySelectorAll('.wr_tooltip_container'));
  for (var i = 0; i < boxes.length; i++) {
    var t = (boxes[i].textContent || '').replace(/\\s/g, '');
    var r = boxes[i].getBoundingClientRect();
    if (re.test(t) && r.width > 0 && r.height > 0) {
      return { label: boxes[i].textContent.trim(), x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
  }
  return null;
})();
`;

// 读阅读页当前模式控件文案，镜像到外壳按钮；找不到则回落到"模式"
async function refreshModeLabel() { /* 模式按钮已移除 */ }

// 临时探针：dump 阅读页模式相关 DOM 候选到 .userdata/modeprobe.json，用于定位真实选择器
// 注意：模式控件常在阅读器自带设置弹层里，弹层没开时节点可能 display:none，
// 所以这里不要求可见，连隐藏节点一并抓，并标注可见性与 display，一次抓全。
const MODE_PROBE_JS = `
(function () {
  var out = { url: location.href, bodyClass: document.body.className, iframes: [], candidates: [] };
  var ifr = [].slice.call(document.querySelectorAll('iframe'));
  for (var f = 0; f < ifr.length; f++) {
    out.iframes.push({ src: String(ifr[f].src || '').slice(0, 120), id: ifr[f].id, cls: String(ifr[f].className).slice(0, 60) });
  }
  var re = /滚动|翻页|模式|仿真|上下|自动|设置/;
  var els = [].slice.call(document.querySelectorAll('*'));
  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    var t = (el.textContent || '').replace(/\\s/g, '');
    if (!t || t.length > 14 || !re.test(t)) continue;
    var r = el.getBoundingClientRect();
    var disp = '';
    try { disp = getComputedStyle(el).display; } catch (_) {}
    out.candidates.push({
      tag: el.tagName, cls: String(el.className).slice(0, 80),
      text: (el.textContent || '').trim().slice(0, 24),
      kids: el.children.length, w: Math.round(r.width), h: Math.round(r.height),
      vis: (r.width > 0 && r.height > 0), disp: disp
    });
    if (out.candidates.length >= 150) break;
  }
  var rc = document.querySelector('.readerContainer, .wr_reader, .renderTarget, [class*=reader]');
  out.readerCls = rc ? String(rc.className).slice(0, 120) : null;
  out.total = els.length;
  // 针对模式控件本体：看中心点最上层是谁、pointer-events 是否被关、子节点结构
  var re2 = /${MODE_LABEL_RE}/;
  var box = null;
  var all = [].slice.call(document.querySelectorAll('.wr_tooltip_container'));
  for (var b = 0; b < all.length; b++) {
    var bt = (all[b].textContent || '').replace(/\\s/g, '');
    var br = all[b].getBoundingClientRect();
    if (re2.test(bt) && br.width > 0 && br.height > 0) { box = all[b]; break; }
  }
  if (box) {
    var r2 = box.getBoundingClientRect();
    var cx2 = r2.left + r2.width / 2, cy2 = r2.top + r2.height / 2;
    var top = null;
    try { top = document.elementFromPoint(cx2, cy2); } catch (_) {}
    var cs = getComputedStyle(box);
    out.modeCtl = {
      cls: String(box.className).slice(0, 80),
      pe: cs.pointerEvents, pos: cs.position, z: cs.zIndex,
      rect: [Math.round(r2.left), Math.round(r2.top), Math.round(r2.width), Math.round(r2.height)],
      topAtCenter: top ? { tag: top.tagName, cls: String(top.className).slice(0, 80) } : null,
      children: [].slice.call(box.children).map(function (k) {
        var ks = getComputedStyle(k);
        return { tag: k.tagName, cls: String(k.className).slice(0, 60), pe: ks.pointerEvents };
      })
    };
  }
  return JSON.stringify(out);
})();
`;
async function dumpModeProbe() { /* 调试探针已随模式按钮移除 */ }

function clampZoom(z) {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) * 100) / 100;
}

// CSS zoom 只作用于 canvas 页容器：位图整体等比缩小（2x DPR 降采样，清晰），
// 不改 devicePixelRatio，阅读器自身 UI 保持原大小。已验证无字形错位。
const zoomJs = (z) => `
(function () {
  const id = 'wb-canvas-zoom';
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('style');
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = '.wr_canvasContainer { zoom: ' + ${z} + ' !important; }';
})();
`;

function applyFont() {
  fontSize = clampZoom(fontSize);
  try { localStorage.setItem(FONT_SIZE_KEY, String(fontSize)); } catch (_) {}
  const approxPx = Math.round(BASE_PX * fontSize);
  fontLabel.textContent = Math.round(fontSize * 100) + '% ≈ ' + approxPx + 'px';
  if (domReady) {
    activeWv().executeJavaScript(zoomJs(fontSize)).catch(() => {});
  }
}

function setStatus(text, on) {
  statusEl.textContent = text || '';
  statusEl.className = on ? 'on' : '';
}

// ---- 书库层显隐（书架 / 统计 双 Tab 互斥；进阅读时整层撤下）----
function setReaderMode(on) {
  document.body.classList.toggle('reader-mode', !!on);
}
function setFloatTurn(on) { floatTurnEl.classList.toggle('show', !!on); }

// ---- 常驻左侧栏（类微信左右结构）：本地「书桌」（打开过的书），点侧栏只换右侧 ----
const readSideListEl = document.getElementById('readSideList');
let openBooks = [];            // [{ bookId, title, author, cover, vm }]，本地持久化
let shelfLiveOk = null;        // null=未知/乐观，true=在线已登录，false=在线未登录；不能只看缓存
let awaitingLogin = false;     // 「去登录」后等待扫码，成功则收回 webview 回原生书架
let currentOpenBookId = null;

const OPEN_BOOKS_KEY = 'wereadpc.openBooks';
const LAST_READ_BOOK_KEY = 'wereadpc.lastReadBookId';
const LOGGED_OUT_KEY = 'wereadpc.loggedOut';
function loadOpenBooks() {
  try {
    const raw = JSON.parse(localStorage.getItem(OPEN_BOOKS_KEY) || '[]');
    if (Array.isArray(raw)) {
      openBooks = raw.filter(x => x && x.bookId && x.vm).map(x => ({
        bookId: String(x.bookId),
        title: x.title || '',
        author: x.author || '',
        cover: x.cover || '',
        pinned: !!x.pinned,
        vm: x.vm
      }));
    }
  } catch (_) { openBooks = []; }
}
function saveOpenBooks() {
  try { localStorage.setItem(OPEN_BOOKS_KEY, JSON.stringify(openBooks)); } catch (_) {}
}

// 侧栏折叠：导航收成图标，书收成封面小图；右缘有显著把手
const SIDEBAR_COLLAPSED_KEY = 'wereadpc.sideCollapsed';
const rsCollapseBtn = document.getElementById('rsCollapse');
const rsHandleBtn = document.getElementById('rsHandle');
function setSideCollapsed(on) {
  document.body.classList.toggle('side-collapsed', !!on);
  const arrow = on ? '⟩' : '⟨';
  const title = on ? '展开侧栏' : '折叠侧栏';
  if (rsCollapseBtn) { rsCollapseBtn.textContent = arrow; rsCollapseBtn.title = title; }
  if (rsHandleBtn) { rsHandleBtn.textContent = arrow; rsHandleBtn.title = title; }
  try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, on ? '1' : '0'); } catch (_) {}
  if (window.wereadPC && window.wereadPC.setSideWidth && window.ReaderLayout) {
    window.wereadPC.setSideWidth(on ? window.ReaderLayout.SIDE_COLLAPSED_WIDTH : window.ReaderLayout.SIDE_WIDTH);
  }
  syncSinglePageBtn();   // 侧栏宽度变了，阅读区宽度跟着变：刷新「单页」按钮高亮
  // 主区 left 随 --side-w 瞬时变化，强制一次重绘，避免合成层残影
  requestAnimationFrame(() => {
    shelfEl.style.display = shelfEl.style.display;
    if (statsEl) statsEl.style.opacity = '0.999';
    requestAnimationFrame(() => { if (statsEl) statsEl.style.opacity = ''; });
  });
}
function toggleSideCollapsed() {
  setSideCollapsed(!document.body.classList.contains('side-collapsed'));
}
if (rsCollapseBtn) rsCollapseBtn.addEventListener('click', toggleSideCollapsed);
if (rsHandleBtn) rsHandleBtn.addEventListener('click', toggleSideCollapsed);
try {
  if (localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1') setSideCollapsed(true);
} catch (_) {}

// 只切高亮，不整表重绘（左栏不重载）
function updateSidebarHighlight() {
  if (!readSideListEl) return;
  for (const row of readSideListEl.querySelectorAll('.rs-item')) {
    row.classList.toggle('current', row.getAttribute('data-book-id') === currentOpenBookId);
  }
  paintRsContinue();
}

// 继续阅读卡片：当前在读 > 上次读 > 置顶优先第一本；点击回到阅读（与书桌行同一守卫）
const rsContinueEl = document.getElementById('rsContinue');
const rcCoverEl = document.getElementById('rcCover');
const rcLetterEl = document.getElementById('rcLetter');
const rcTitleEl = document.getElementById('rcTitle');
let continueBook = null;
function pickContinueBook() {
  if (!openBooks.length) return null;
  const byId = (id) => id && openBooks.find(x => x.bookId === String(id) && x.vm);
  let hit = byId(currentOpenBookId);
  if (!hit) { try { hit = byId(localStorage.getItem(LAST_READ_BOOK_KEY)); } catch (_) {} }
  if (!hit) {
    const ordered = openBooks.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    hit = ordered.find(x => x.vm) || null;
  }
  return hit || null;
}
function rcFallbackLetter() {
  rcCoverEl.hidden = true; rcLetterEl.hidden = false;
  rcLetterEl.textContent = ((continueBook && continueBook.title) || '书').trim().charAt(0) || '书';
}
function paintRsContinue() {
  if (!rsContinueEl) return;
  continueBook = pickContinueBook();
  if (!continueBook) { rsContinueEl.hidden = true; return; }
  rsContinueEl.hidden = false;
  rcTitleEl.textContent = continueBook.title || '未命名';
  rsContinueEl.title = '继续阅读：' + (continueBook.title || '') + (continueBook.author ? ' · ' + continueBook.author : '');
  if (continueBook.cover) {
    rcCoverEl.src = continueBook.cover; rcCoverEl.hidden = false; rcLetterEl.hidden = true;
  } else {
    rcFallbackLetter();
  }
}
if (rcCoverEl) rcCoverEl.addEventListener('error', rcFallbackLetter);
if (rsContinueEl) rsContinueEl.addEventListener('click', () => {
  if (!continueBook || !continueBook.vm) return;
  const id = String(continueBook.bookId);
  if (id === currentOpenBookId && mode === 'reader') return;
  openBook(continueBook.vm);
});

function paintReadSide() {
  if (!readSideListEl) return;
  paintRsContinue();
  readSideListEl.textContent = '';
  if (!openBooks.length) {
    const em = document.createElement('div');
    em.className = 'rs-empty';
    em.textContent = '书桌空空如也';
    readSideListEl.appendChild(em);
    return;
  }
  // 置顶书排前，组内保持原顺序（sort 稳定）
  const ordered = openBooks.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  for (const item of ordered) {
    const id = String(item.bookId);
    const row = document.createElement('div');
    row.className = 'rs-item' + (id === currentOpenBookId ? ' current' : '');
    row.setAttribute('data-book-id', id);
    row.title = item.title + (item.author ? ' · ' + item.author : '');
    if (item.cover) {
      const img = document.createElement('img');
      img.className = 'rs-cover';
      img.src = item.cover;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
      row.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'rs-cover';
      row.appendChild(ph);
    }
    const meta = document.createElement('div');
    meta.className = 'rs-meta';
    const t = document.createElement('div');
    t.className = 'rs-title';
    if (item.pinned) {
      const pin = document.createElement('span');
      pin.className = 'rs-pin';
      pin.textContent = '▲';
      pin.title = '已置顶';
      t.appendChild(pin);
    }
    t.appendChild(document.createTextNode(item.title || '未命名'));
    meta.appendChild(t);
    if (item.author) {
      const a = document.createElement('div');
      a.className = 'rs-author';
      a.textContent = item.author;
      a.title = item.author;
      meta.appendChild(a);
    }
    row.appendChild(meta);
    const x = document.createElement('button');
    x.className = 'rs-close';
    x.title = '从列表移除';
    x.textContent = '✕';
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      closeOpenBook(id);
    });
    row.appendChild(x);
    row.addEventListener('click', () => {
      // 仅在已在读这本书时忽略；从书架/统计点回同一本也要切右侧进阅读
      if (id === currentOpenBookId && mode === 'reader') return;
      openBook(item.vm);
    });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openSideMenu(item, e.clientX, e.clientY);
    });
    readSideListEl.appendChild(row);
  }
}

function rememberOpenBook(vm) {
  if (!vm || !vm.bookId) return;
  const id = String(vm.bookId);
  try { localStorage.setItem(LAST_READ_BOOK_KEY, id); } catch (_) {}
  const item = {
    bookId: id,
    title: vm.title || '',
    author: vm.author || '',
    cover: vm.cover || '',
    vm: { bookId: vm.bookId, title: vm.title, author: vm.author, cover: vm.cover,
          deepLink: vm.deepLink, readerUrl: vm.readerUrl }
  };
  // 位置固定：新书追加到末尾；再点已有书只换高亮，列表不跳动；置顶状态跨更新保留
  const idx = openBooks.findIndex(x => x.bookId === id);
  if (idx === -1) {
    openBooks.push(item);
    saveOpenBooks();
    currentOpenBookId = id;
    paintReadSide();
  } else {
    item.pinned = !!openBooks[idx].pinned;
    openBooks[idx] = item;
    saveOpenBooks();
    currentOpenBookId = id;
    updateSidebarHighlight();
  }
}

// 启动时要恢复阅读的书：上次读的那本；无记录（旧版本升级）取置顶优先的第一本；
// 主动退出登录后不自动开书，避免右侧阅读页直接落到登录页
function lastReadDeskBook() {
  if (!openBooks.length) return null;
  try { if (localStorage.getItem(LOGGED_OUT_KEY) === '1') return null; } catch (_) {}
  let lastId = null;
  try { lastId = localStorage.getItem(LAST_READ_BOOK_KEY); } catch (_) {}
  const hit = lastId && openBooks.find(x => x.bookId === String(lastId));
  if (hit && hit.vm) return hit;
  const ordered = openBooks.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  return ordered[0] && ordered[0].vm ? ordered[0] : null;
}

// 书桌置顶：置顶书排前（组内保持原顺序），右键菜单切换
function togglePin(bookId) {
  const b = openBooks.find(x => x.bookId === String(bookId));
  if (!b) return;
  b.pinned = !b.pinned;
  saveOpenBooks();
  paintReadSide();
}

// 书桌右键菜单（复用 .book-menu 样式，一次一个）
let sideMenuEl = null;
function closeSideMenu() { if (sideMenuEl) { sideMenuEl.remove(); sideMenuEl = null; } }
function openSideMenu(item, x, y) {
  closeSideMenu();
  const menu = document.createElement('div');
  menu.className = 'book-menu';
  const mk = (t, fn) => {
    const mi = document.createElement('div');
    mi.className = 'book-menu-item';
    mi.textContent = t;
    mi.addEventListener('click', (e) => { e.stopPropagation(); closeSideMenu(); fn(); });
    menu.appendChild(mi);
  };
  mk(item.pinned ? '取消置顶' : '置顶', () => togglePin(item.bookId));
  mk('查看详情', () => openDetail(item.vm));
  mk('从书桌移除', () => closeOpenBook(item.bookId));
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  document.body.appendChild(menu);
  sideMenuEl = menu;
  const r = menu.getBoundingClientRect();
  if (r.right > window.innerWidth) menu.style.left = (x - r.width) + 'px';
  if (r.bottom > window.innerHeight) menu.style.top = (y - r.height) + 'px';
}
document.addEventListener('click', closeSideMenu);

// 从本地列表移除：销毁保活 webview；若关的是当前，切到下一本或回书架
function closeOpenBook(bookId) {
  const id = String(bookId);
  const wasCurrent = id === currentOpenBookId;
  openBooks = openBooks.filter(x => x.bookId !== id);
  saveOpenBooks();
  destroyBookWebview(id);
  paintReadSide();
  if (!wasCurrent) return;
  currentOpenBookId = null;
  if (openBooks.length) {
    openBook(openBooks[0].vm);
  } else {
    showShelf();
    refreshShelf();
    updateSidebarHighlight();
  }
}

function setNavActive(which) {
  navShelfBtn.classList.toggle('active', which === 'shelf');
  navDiscoverBtn.classList.toggle('active', which === 'discover');
  navNotesBtn.classList.toggle('active', which === 'notes');
  navStatsBtn.classList.toggle('active', which === 'stats');
}

function showShelf() {
  mode = 'shelf'; libTab = 'shelf';
  setReaderMode(false);
  setFloatTurn(false);
  showOnlyBookWebview(null);   // 露出服务 webview；book webview 保活但隐藏
  if (authGuideEl) authGuideEl.classList.remove('show');
  authGuideVisible = false;
  shelfEl.classList.add('show');
  statsEl.classList.remove('show');
  discoverEl.classList.remove('show');
  notesEl.classList.remove('show');
  setNavActive('shelf');
  // 书架在 display:none 时可能已绘制虚拟网格（clientWidth=0 → 单元格 0 宽），
  // 显示后必须重排，否则「全部藏书」只剩竖条碎字（假残影）
  if (shelfEl._grid) requestAnimationFrame(() => shelfEl._grid.reflow());
}
function showStats() {
  mode = 'shelf'; libTab = 'stats';
  setReaderMode(false);
  setFloatTurn(false);
  showOnlyBookWebview(null);
  if (authGuideEl) authGuideEl.classList.remove('show');
  authGuideVisible = false;
  shelfEl.classList.remove('show');
  discoverEl.classList.remove('show');
  notesEl.classList.remove('show');
  statsEl.classList.add('show');
  setNavActive('stats');
  loadStats();
}
function showDiscover() {
  mode = 'shelf'; libTab = 'discover';
  setReaderMode(false);
  setFloatTurn(false);
  showOnlyBookWebview(null);
  if (authGuideEl) authGuideEl.classList.remove('show');
  authGuideVisible = false;
  shelfEl.classList.remove('show');
  statsEl.classList.remove('show');
  notesEl.classList.remove('show');
  discoverEl.classList.add('show');
  setNavActive('discover');
  enterDiscover();
}
function showNotes() {
  mode = 'shelf'; libTab = 'notes';
  setReaderMode(false);
  setFloatTurn(false);
  showOnlyBookWebview(null);
  if (authGuideEl) authGuideEl.classList.remove('show');
  authGuideVisible = false;
  shelfEl.classList.remove('show');
  statsEl.classList.remove('show');
  discoverEl.classList.remove('show');
  notesEl.classList.add('show');
  setNavActive('notes');
  enterNotes();
}
function hideShelf() {          // 进阅读：主区改显示 webview
  mode = 'reader';
  setReaderMode(true);
  shelfEl.classList.remove('show');
  statsEl.classList.remove('show');
  discoverEl.classList.remove('show');
  notesEl.classList.remove('show');
  setFloatTurn(true);
}

// ---- 全屏 loading（不透明盖住 webview，官方网页界面永不露出）----
function showLoading() { loadingEl.classList.add('show'); }
function hideLoading() { loadingEl.classList.remove('show'); }

// 轮询 reader 正文 canvas 是否就绪；就绪或超时后回调（超时兜底，绝不卡死）
function waitReaderReady(cb, timeoutMs, wv) {
  const target = wv || activeWv();
  const limit = timeoutMs || 6000;
  const start = Date.now();
  const timer = setInterval(async () => {
    let ready = false;
    try {
      ready = await target.executeJavaScript("!!document.querySelector('.wr_canvasContainer canvas')");
    } catch (_) { ready = false; }
    if (ready || Date.now() - start > limit) { clearInterval(timer); cb(ready); }
  }, 120);
}

// 正文就绪：撤 loading 露出已渲染好的 reader（侧栏始终不动）
function revealReader(ready) {
  hideShelf();
  hideLoading();
  setFloatTurn(true);   // 阅读视图才露出右下角悬浮翻页钮
  if (ready === false) setStatus('正文加载超时：网络较慢，或微信读书改版导致识别失败，可点 ⟳ 重绘');
  setTimeout(refreshModeLabel, 800);   // 正文就绪后回读阅读页模式控件
  setTimeout(dumpModeProbe, 1200);     // 临时探针：dump 模式控件 DOM
}

// 加载失败分级提示：区分断网、被打断与其他错误，不再一律「打开失败，请重试」
const NET_FAIL_CODES = new Set([-7, -100, -101, -102, -103, -104, -105, -106, -109, -110, -112, -137]);
function loadFailMessage(code, desc) {
  if (code === -3) return '';   // ERR_ABORTED：导航被打断（如重定向），非错误
  if (NET_FAIL_CODES.has(code)) return '网络连接失败，请检查网络后重试';
  return '打开失败' + (desc ? '（' + desc + '）' : '') + '，请重试';
}

function openBook(vm) {
  closeDetail();
  closeBubble();
  const id = String(vm && vm.bookId);
  if (!id) return;
  rememberOpenBook(vm);

  // 已有保活 webview：热切换，右侧内容不重载、侧栏也不重绘
  const existing = bookWebviews.get(id);
  if (existing) {
    currentOpenBookId = id;
    showOnlyBookWebview(id);
    updateSidebarHighlight();
    domReady = true;
    applyFont();
    hideLoading();
    if (mode !== 'reader') revealReader();
    else setFloatTurn(true);
    return;
  }

  const url = window.ShelfView.readerUrlFor(vm);
  // 新书：独立 webview 首次加载。右侧立刻切到阅读区（左栏不动），
  // loading 只盖主区，等正文 canvas 就绪再撤
  const wv = document.createElement('webview');
  wv.className = 'book-wv';
  wv.setAttribute('partition', 'persist:weread');
  wv.setAttribute('allowpopups', 'false');
  wv.setAttribute('data-book-id', id);
  wrapEl.appendChild(wv);
  bookWebviews.set(id, wv);

  currentOpenBookId = id;
  hideShelf();                 // 右侧立即进入阅读布局，避免“整页刷新”错觉
  showOnlyBookWebview(id);
  pendingOpen = true;
  pendingOpenBookId = id;
  showLoading();

  wv.addEventListener('dom-ready', () => {
    if (currentOpenBookId !== id) return;
    domReady = true;
    applyFont();
    if (pendingOpen && pendingOpenBookId === id) {
      waitReaderReady((ready) => {
        if (pendingOpen && pendingOpenBookId === id) {
          pendingOpen = false;
          pendingOpenBookId = null;
        }
        if (currentOpenBookId !== id) return;
        revealReader(ready);
      }, 6000, wv);
    }
  });
  wv.addEventListener('dom-ready', () => { readerThemeApplied.delete(wv); applyReaderThemeSync(wv); });
  wv.addEventListener('did-fail-load', (e) => {
    if (e && e.isMainFrame === false) return;   // 子帧失败不打扰
    if (currentOpenBookId !== id) return;
    if (pendingOpen && pendingOpenBookId === id) {
      pendingOpen = false;
      pendingOpenBookId = null;
      hideLoading();
      setStatus(loadFailMessage(e && e.errorCode, e && e.errorDescription));
    }
  });
  // 阅读中登录过期：页面会被重定向到官方登录页（自带扫码），更新状态并提示就地重登
  wv.addEventListener('did-navigate', (e) => {
    if (!LOGIN_URL_RE.test(String((e && e.url) || ''))) return;
    shelfLiveOk = false;
    refreshConnStatus();
    if (currentOpenBookId === id) setStatus('登录已过期，请在页面中扫码重新登录后继续阅读');
  });
  wv.addEventListener('did-navigate-in-page', (e) => {
    if (!LOGIN_URL_RE.test(String((e && e.url) || ''))) return;
    shelfLiveOk = false;
    refreshConnStatus();
    if (currentOpenBookId === id) setStatus('登录已过期，请在页面中扫码重新登录后继续阅读');
  });

  // 用 src 触发加载（动态 webview 需挂载后设置）
  wv.src = url;
}

// 渲染书架；vm 为空则显示空态
function paintShelf(vm, hintErr) {
  if (!vm) {
    window.ShelfView.renderEmpty(shelfEl, hintErr ? '加载失败，请重试' : '书架为空', () => refreshShelf());
    return;
  }
  currentVM = vm;
  window.ShelfView.render(shelfEl, vm, {
    onOpen: openBook,
    onDetail: openDetail,
    onRefresh: () => refreshShelf()
  });
  showBubbleOnce();   // 首次提示：单击即读、右键看详情
}

// 取数并渲染：先缓存秒开，再后台刷新
async function refreshShelf() {
  const r = await window.ShelfFetch.loadShelf(webview, window.wereadPC);
  // 仅在线拉取成功才算「已登录」；缓存只用于展示，不代表登录态（退出后缓存还在）
  shelfLiveOk = !!r.fresh;
  if (r.fresh) { try { localStorage.removeItem(LOGGED_OUT_KEY); } catch (_) {} }
  const vm = r.fresh || r.cached;
  if (vm) {
    paintShelf(vm);
    // 启动自动开书时正文还没就绪：不能被书架刷新提前撤掉 loading 露出网页
    if (!pendingOpen) hideLoading();
    if (!r.fresh && r.cached && mode !== 'reader') setStatus('离线/未登录，展示本地缓存');
    refreshConnStatus();
    if (shelfLiveOk && (authGuideVisible || awaitingLogin)) {
      awaitingLogin = false;
      setAuthGuide(false);
      showShelf();
      setStatus('书架已连接');
    }
    // 在线失败 → 拉回向导；但「去登录」扫码过程中不能盖住二维码
    if (!shelfLiveOk && !r.fresh && !awaitingLogin) {
      if (!authGuideVisible && !currentOpenBookId) setAuthGuide(true);
    }
    return;
  }
  // 无数据（多半未登录）：仅当还停在书架页时才让位给 webview 登录页
  if (!pendingOpen) hideLoading();
  if (mode === 'shelf' && libTab === 'shelf') hideShelf();
}

// 统计看板取数：缓存秒开 → 后台刷新 → 派生视图模型 → 渲染 → 写缓存
let statsCurDim = 'month';
let statsVm = null;

// ---- 年度读完书单（/readdata/detail mode=annually + baseTime，按年缓存）----
const YEAR_BOOK_MIN = 2018;   // 官方阅读档案从 2018 年起
const yearBooksCache = {};    // year -> 已构建的 yb VM
let yearBooksYear = null;
let yearBooksLoading = false;
let yearBooksError = '';
let yearBooksSeq = 0;
function statsYearList() {
  const cur = new Date().getFullYear();
  const out = [];
  for (let y = cur; y >= YEAR_BOOK_MIN; y--) out.push(y);
  return out;
}
function shelfBooksById() {
  const map = {};
  if (currentVM && Array.isArray(currentVM.allBooks)) {
    for (const b of currentVM.allBooks) if (b && b.bookId) map[String(b.bookId)] = b;
  }
  return map;
}
function currentYearBooksVM() {
  const years = statsYearList();
  const y = yearBooksYear || years[0];
  if (yearBooksLoading && yearBooksYear === y) return { year: y, loading: true, books: [] };
  if (yearBooksError && yearBooksYear === y) return { year: y, loading: false, error: yearBooksError, books: [] };
  const cached = yearBooksCache[y];
  if (cached) return Object.assign({ loading: false, error: '' }, cached);
  return { year: y, loading: true, books: [] };
}
// 阅读日历逐日历史：网关单次只回本月/本周逐日，跨次累积到本地，日历随使用逐渐填满
const DAILY_HISTORY_KEY = 'wereadpc.dailyHistory';
function readDailyHistory() {
  try { const m = JSON.parse(localStorage.getItem(DAILY_HISTORY_KEY) || '{}'); return (m && typeof m === 'object') ? m : {}; } catch (_) { return {}; }
}
function accumulateDailyHistory(bundle) {
  if (!bundle || !bundle.ok) return;
  const hist = readDailyHistory();
  let changed = false;
  for (const src of [bundle.daily, bundle.weekDaily]) {
    for (const k of Object.keys(src || {})) {
      const v = Number(src[k]) || 0;
      if (v > 0 && hist[k] !== v) { hist[k] = v; changed = true; }
    }
  }
  if (changed) { try { localStorage.setItem(DAILY_HISTORY_KEY, JSON.stringify(hist)); } catch (_) {} }
}
// 历史为主（最新累积），当前 vm 的月/周格只补历史尚未覆盖的日（首次缓存渲染时）
function currentDailyHistory() {
  const daily = readDailyHistory();
  const byDim = (statsVm && statsVm.cellsByDim) || {};
  for (const c of (byDim.month || [])) if (c.seconds > 0 && !(c.key in daily)) daily[c.key] = c.seconds;
  for (const c of (byDim.week || [])) if (c.seconds > 0 && !(c.key in daily)) daily[c.key] = c.seconds;
  return daily;
}
function renderStatsView() {
  if (!statsVm) return;
  const vm = Object.assign({}, statsVm, {
    yearBookYears: statsYearList(),
    yearBooks: currentYearBooksVM(),
    yearCalendar: window.StatsData.buildYearCalendar(currentDailyHistory(), window.StatsData.localDay(new Date()))
  });
  window.StatsView.render(statsEl, vm, statsHandlers());
}
async function ensureYearBooks(year, force) {
  const y = Number(year) || new Date().getFullYear();
  if (!force && yearBooksLoading && yearBooksYear === y) { renderStatsView(); return; }
  yearBooksYear = y;
  if (!force && yearBooksCache[y]) { yearBooksError = ''; renderStatsView(); return; }
  const seq = ++yearBooksSeq;
  yearBooksLoading = true;
  yearBooksError = '';
  renderStatsView();
  let r = null;
  try { r = await window.wereadPC.fetchYearBooks(y); } catch (_) { r = null; }
  if (seq !== yearBooksSeq) return;
  if (!r || !r.ok) {
    yearBooksLoading = false;
    yearBooksError = (r && r.message) || (r && r.reason === 'no-key' ? '未配置 API Key' : '网络异常');
    renderStatsView();
    return;
  }
  const share = r.share || {};
  const ids = Array.isArray(share.finishReadingBookIds) ? share.finishReadingBookIds.map(String) : [];
  const infos = {};
  const missing = [];
  const queued = {};
  const shelfMap = shelfBooksById();
  for (const id of ids) {
    if (!id || queued[id]) continue;
    queued[id] = true;
    const b = shelfMap[id];
    if (b) infos[id] = { title: b.title || '', author: b.author || '', cover: b.cover || '' };
    else missing.push(id);
  }
  if (missing.length) {
    let bi = null;
    try { bi = await window.wereadPC.fetchBookInfos(missing); } catch (_) { bi = null; }
    if (seq !== yearBooksSeq) return;
    const map = (bi && bi.ok && bi.infos) || {};
    for (const id of Object.keys(map)) {
      const info = map[id] || {};
      infos[id] = { title: info.title || '', author: info.author || '', cover: info.cover || '' };
    }
  }
  yearBooksCache[y] = window.StatsData.buildYearBooksVM(share, infos, y);
  yearBooksLoading = false;
  yearBooksError = '';
  renderStatsView();
}

function statsHandlers() {
  return {
    onSettings: () => openSettings(),
    onOpenBook: (id) => openDetailById(id),
    // 切维度不重新请求：缓存 vm 带全三维度数据，本地派生
    onDim: (d) => {
      statsCurDim = d;
      if (!statsVm) return;
      statsVm = window.StatsData.withDim(statsVm, d);
      renderStatsView();
    },
    onYearChange: (y) => { ensureYearBooks(y, false); }
  };
}
async function loadStats() {
  let cached = null;
  try { cached = await window.wereadPC.readStatsCache(); } catch (_) { cached = null; }
  if (cached) {
    statsVm = window.StatsData.withDim(cached, statsCurDim);
    renderStatsView();
    paintSideReadTime(statsVm);
    ensureYearBooks(yearBooksYear || new Date().getFullYear(), false);
  } else {
    statsVm = window.StatsData.buildStatsViewModel({ ok: false }, currentVM, new Date().getFullYear(), statsCurDim);
    renderStatsView();
  }
  let bundle = null;
  try { bundle = await window.wereadPC.fetchStats(); } catch (_) { bundle = null; }
  const year = new Date().getFullYear();
  statsVm = window.StatsData.buildStatsViewModel(bundle || { ok: false }, currentVM, year, statsCurDim);
  accumulateDailyHistory(bundle);
  renderStatsView();
  paintSideReadTime(statsVm);
  if (bundle && bundle.ok) { try { await window.wereadPC.writeStatsCache(statsVm); } catch (_) {} }
  ensureYearBooks(yearBooksYear || year, false);
}

// ---- 侧栏阅读时长（今日/本周/本月）：复用统计缓存，间隔到期才拉网络；⟳ 手动强制刷新 ----
const RT_INTERVAL_KEY = 'wereadpc.rtInterval';
const sideRtEl = document.getElementById('sideReadTime');
const rtRefreshBtn = document.getElementById('rtRefresh');
let sideRtFetching = false;
let sideRtTimer = null;
function rtIntervalMinutes() {
  try { return window.SettingsView.normalizeRtInterval(localStorage.getItem(RT_INTERVAL_KEY)); } catch (_) { return 30; }
}
const DAILY_GOAL_KEY = 'wereadpc.dailyGoal';
function dailyGoalMinutes() {
  try { return window.SettingsView.normalizeDailyGoal(localStorage.getItem(DAILY_GOAL_KEY)); } catch (_) { return 30; }
}
function startSideRtTimer() {
  if (sideRtTimer) clearInterval(sideRtTimer);
  sideRtTimer = setInterval(refreshSideReadTime, rtIntervalMinutes() * 60 * 1000);
}
function paintSideReadTime(vm) {
  if (!sideRtEl) return;
  const rt = window.StatsData.buildSideReadTime(vm);
  if (!rt) { sideRtEl.hidden = true; return; }
  sideRtEl.hidden = false;
  const uz = window.StatsView.unitize;
  document.getElementById('rtToday').innerHTML = uz(rt.todayText);
  document.getElementById('rtWeek').innerHTML = uz(rt.weekText);
  document.getElementById('rtMonth').innerHTML = uz(rt.monthText);
  const streakEl = document.getElementById('rtStreak');
  if (streakEl) {
    const cur = (vm && vm.streak && vm.streak.current) || 0;
    streakEl.hidden = cur <= 0;
    const nEl = document.getElementById('rtStreakN');
    if (nEl) nEl.textContent = String(cur);
  }
  const goalEl = document.getElementById('rtGoal');
  if (goalEl) {
    const gp = window.StatsData.buildGoalProgress(rt.todaySeconds, dailyGoalMinutes());
    if (!gp) {
      goalEl.hidden = true;
    } else {
      goalEl.hidden = false;
      goalEl.classList.toggle('done', gp.done);
      document.getElementById('rtGoalFill').style.width = gp.percent + '%';
      document.getElementById('rtGoalTxt').textContent = gp.done
        ? '今日目标已达成 · ' + gp.todayMinutes + '/' + gp.goalMinutes + ' 分钟'
        : '今日 ' + gp.todayMinutes + '/' + gp.goalMinutes + ' 分钟 · 还差 ' + gp.remaining + ' 分钟';
    }
  }
  sideRtEl.title = rt.fetchedAt
    ? '阅读时长 · 更新于 ' + new Date(rt.fetchedAt).toLocaleString()
    : '阅读时长';
}
async function refreshSideReadTime(force) {
  refreshSideIdentity(force).catch(() => {});   // 身份条独立 TTL，只共用这一个刷新入口
  if (sideRtFetching) return;
  let cached = null;
  try { cached = await window.wereadPC.readStatsCache(); } catch (_) { cached = null; }
  if (cached) paintSideReadTime(cached);
  if (!force && cached && cached.fetchedAt && (Date.now() - cached.fetchedAt) < rtIntervalMinutes() * 60 * 1000) return;
  sideRtFetching = true;
  if (rtRefreshBtn) rtRefreshBtn.disabled = true;
  try {
    const bundle = await window.wereadPC.fetchStats();
    if (bundle && bundle.ok) {
      const vm = window.StatsData.buildStatsViewModel(bundle, currentVM, new Date().getFullYear(), statsCurDim);
      accumulateDailyHistory(bundle);
      paintSideReadTime(vm);
      try { await window.wereadPC.writeStatsCache(vm); } catch (_) {}
    }
  } catch (_) {}
  sideRtFetching = false;
  if (rtRefreshBtn) rtRefreshBtn.disabled = false;
}
if (rtRefreshBtn) rtRefreshBtn.addEventListener('click', () => refreshSideReadTime(true));
startSideRtTimer();

// ---- 侧栏身份条：昵称/头像/资深会员标记，几乎不变 → 缓存 7 天，跟 ⟳ 一起强制刷新 ----
const ID_TTL = 7 * 24 * 3600 * 1000;
const sideIdEl = document.getElementById('sideIdentity');
const idAvatarEl = document.getElementById('idAvatar');
const idLetterEl = document.getElementById('idLetter');
const idNameEl = document.getElementById('idName');
const idPillEl = document.getElementById('idPill');
function paintSideIdentity(vm) {
  if (!sideIdEl) return;
  const id = vm && vm.identity;
  if (!id || (!id.name && !id.avatar)) { sideIdEl.hidden = true; return; }
  sideIdEl.hidden = false;
  idNameEl.textContent = id.name || '';
  idLetterEl.textContent = (id.name || '').trim().charAt(0) || '书';
  idAvatarEl.hidden = !id.avatar;
  idLetterEl.hidden = !!id.avatar;
  if (id.avatar) idAvatarEl.src = id.avatar;
  idPillEl.hidden = !id.deepV;
  idPillEl.textContent = id.deepVTitle || '资深会员';
  sideIdEl.title = id.name + (id.deepV ? ' · ' + (id.deepVTitle || '资深会员') : '') + (id.signature ? '\n' + id.signature : '');
}
// 微信头像走 thirdwx.qlogo.cn，取不到时退回昵称首字
if (idAvatarEl) idAvatarEl.addEventListener('error', () => {
  idAvatarEl.hidden = true; idLetterEl.hidden = false;
});
async function refreshSideIdentity(force) {
  let cached = null;
  try { cached = await window.wereadPC.readIdentityCache(); } catch (_) { cached = null; }
  if (cached) paintSideIdentity(cached);
  if (!force && cached && cached.fetchedAt && (Date.now() - cached.fetchedAt) < ID_TTL) return;
  try {
    const r = await window.wereadPC.fetchIdentity();
    if (r && r.ok && r.identity) {
      paintSideIdentity(r);
      try { await window.wereadPC.writeIdentityCache(r); } catch (_) {}
    }
  } catch (_) {}
}

// ---- 详情侧栏 ----
const DETAIL_TTL = 7 * 24 * 3600 * 1000;   // 7 天
let currentDetailBookId = null;   // 当前详情侧栏对应的 bookId，用于异步竞态守卫
let currentDetailVm = null;       // 当前详情视图模型（Tab 切换/章节筛选/相似加载后重渲染）
let currentDetailReadVM = null;   // 点「开始阅读」用的书架 book VM
let currentDetailTab = 'overview';
let detailHotChapter = 0;
let detailHotLoading = false;
let detailHotSeq = 0;
let detailSimilar = { status: 'idle', error: '', books: [], hasMore: false, loadingMore: false, lastIdx: 0, sessionId: '' };
let detailSimilarSeq = 0;

function resetDetailTransient() {
  detailHotChapter = 0;
  detailHotLoading = false;
  detailHotSeq++;
  detailSimilar = { status: 'idle', error: '', books: [], hasMore: false, loadingMore: false, lastIdx: 0, sessionId: '' };
  detailSimilarSeq++;
}
function detailViewVM() {
  if (!currentDetailVm) return {};
  return Object.assign({}, currentDetailVm, { similar: detailSimilar });
}
function detailHandlers() {
  return {
    onClose: closeDetail,
    onRead: () => { if (currentDetailReadVM) openBook(currentDetailReadVM); },
    initialTab: currentDetailTab,
    onTab: (key) => {
      currentDetailTab = key;
      if (key === 'similar' && detailSimilar.status === 'idle') loadDetailSimilar(false);
    },
    onHotChapter: (uid) => selectHotMarksChapter(uid),
    onLoadSimilarMore: (retry) => loadDetailSimilar(!!retry),
    onOpenSimilarBook: (bookId) => openDetailById(bookId)
  };
}
function renderDetail() {
  window.DetailView.render(detailEl, detailViewVM(), detailHandlers());
}
// vm = 书架 book VM（含 bookId/title/cover/deepLink/readerUrl）；tab: 'overview'|'reviews'|'stats'|'hotmarks'|'similar'
function openDetail(vm, tab) {
  if (!vm || !vm.bookId) return;
  closeBubble();
  currentDetailBookId = String(vm.bookId);
  currentDetailReadVM = vm;
  currentDetailTab = tab || 'overview';
  resetDetailTransient();
  detailEl.classList.add('show');
  // 先用书架 VM 画占位（封面/书名立即可见），再后台补详情
  currentDetailVm = window.BookDetailData.buildDetailViewModel({
    ok: false, info: { bookId: vm.bookId, title: vm.title, author: vm.author, cover: vm.cover }
  });
  renderDetail();
  loadDetail(currentDetailBookId);
}
// 书架 VM 里找该书（含 bookId/title/cover 等）；找不到退化为最小信息
function shelfBookInfo(bookId) {
  if (currentVM && currentVM.allBooks) {
    const b = currentVM.allBooks.filter(x => String(x.bookId) === String(bookId))[0];
    if (b) return b;
  }
  return { bookId: String(bookId) };
}
// 从统计/发现/笔记点开：先在书架 VM 里找，找不到用最小信息
function openDetailById(bookId) {
  openDetail(shelfBookInfo(bookId));
}
async function loadDetail(bookId) {
  const id = String(bookId);
  let cached = null;
  try { cached = await window.wereadPC.readBookCache(id); } catch (_) { cached = null; }
  if (currentDetailBookId !== id) return;   // 已切到别的书/已关闭，丢弃过期结果
  // 旧版缓存无 readStats/hotMarks 字段，视作过期重取
  const cacheCompatible = !!(cached && cached.vm && ('readStats' in cached.vm) && ('hotMarks' in cached.vm));
  if (cacheCompatible && cached.fetchedAt && (Date.now() - cached.fetchedAt) < DETAIL_TTL) {
    currentDetailVm = cached.vm;
    renderDetail();
    return;   // 命中未过期缓存，不再打网络
  }
  let bundle = null;
  try { bundle = await window.wereadPC.fetchBook(id); } catch (_) { bundle = null; }
  if (currentDetailBookId !== id) return;   // 已切到别的书/已关闭，丢弃过期结果
  // 取数失败（无 Key/离线）时用书架信息兜底，避免占位的书名/封面被冲成“未知书名”
  const vm = window.BookDetailData.buildDetailViewModel(
    (bundle && bundle.ok) ? bundle : { ok: false, info: shelfBookInfo(id) });
  currentDetailVm = vm;
  renderDetail();
  if (bundle && bundle.ok) {
    try { await window.wereadPC.writeBookCache(id, { fetchedAt: Date.now(), vm: vm }); } catch (_) {}
  }
}
// 热门划线按章节筛选：带 chapterUid 重新取该章节 Top 热门划线
async function selectHotMarksChapter(uid) {
  const bookId = currentDetailBookId;
  if (!bookId) return;
  const target = Number(uid) || 0;
  if (target === detailHotChapter || detailHotLoading) return;
  const seq = ++detailHotSeq;
  detailHotLoading = true;
  let r = null;
  try { r = await window.wereadPC.fetchBestBookmarks(bookId, target); } catch (_) { r = null; }
  if (seq !== detailHotSeq || currentDetailBookId !== bookId) return;
  detailHotLoading = false;
  if (!(r && r.ok && r.hotMarks) || !currentDetailVm) return;
  const prevChapters = (currentDetailVm.hotMarks && currentDetailVm.hotMarks.chapters) || [];
  const built = window.BookDetailData.buildHotMarks(r.hotMarks, target);
  if (!built) return;
  if (prevChapters.length > (built.chapters || []).length) built.chapters = prevChapters;
  detailHotChapter = target;
  currentDetailVm = Object.assign({}, currentDetailVm, { hotMarks: built });
  renderDetail();
}
// 相似书籍：首次进入「相似」Tab 按需加载，换一批沿用 sessionId + lastIdx
async function loadDetailSimilar(retry) {
  const bookId = currentDetailBookId;
  if (!bookId || !currentDetailVm) return;
  const cur = detailSimilar;
  if (cur.status === 'loading' || cur.loadingMore) return;
  const isMore = cur.status === 'ok' && !retry && cur.hasMore;
  if (cur.status === 'ok' && !retry && !cur.hasMore) return;
  const seq = ++detailSimilarSeq;
  const maxIdx = isMore ? cur.lastIdx : 0;
  const sessionId = isMore ? cur.sessionId : '';
  const prevBooks = isMore ? (cur.books || []).slice() : [];
  detailSimilar = {
    status: isMore ? 'ok' : 'loading', error: '', books: prevBooks,
    hasMore: isMore ? cur.hasMore : false, loadingMore: isMore,
    lastIdx: maxIdx, sessionId: sessionId
  };
  renderDetail();
  let r = null;
  try {
    r = await window.wereadPC.discoverSimilar({
      bookId,
      context: window.DiscoverData.contextForSimilar(currentDetailVm.title || ''),
      count: 12,
      maxIdx,
      sessionId
    });
  } catch (_) { r = null; }
  if (seq !== detailSimilarSeq || currentDetailBookId !== bookId) return;
  if (r && r.ok) {
    const incoming = (r.books || []).map(b => ({ bookId: b.bookId, title: b.title, author: b.author, cover: b.cover }));
    detailSimilar = {
      status: 'ok', error: '',
      books: isMore ? window.DiscoverData.appendUnique(prevBooks, incoming, 'bookId') : incoming,
      hasMore: !!r.hasMore,
      loadingMore: false,
      lastIdx: Number(r.lastIdx) || maxIdx,
      sessionId: r.sessionId || sessionId
    };
  } else if (isMore) {
    // 加载更多失败：保留已展示列表，恢复「换一批」按钮可重试
    detailSimilar = {
      status: 'ok', error: '', books: prevBooks,
      hasMore: cur.hasMore, loadingMore: false, lastIdx: cur.lastIdx, sessionId: cur.sessionId
    };
  } else {
    detailSimilar = {
      status: 'error', error: (r && (r.message || r.reason)) || '网络异常',
      books: [], hasMore: false, loadingMore: false, lastIdx: 0, sessionId: ''
    };
  }
  renderDetail();
}
function closeDetail() {
  detailEl.classList.remove('show');
  currentDetailBookId = null;
  currentDetailVm = null;
  currentDetailReadVM = null;
  resetDetailTransient();
}

// ---- 「我的笔记」视图：笔记本列表（分页 lastSort）+ 单书笔记详情 + Markdown 导出 ----
const notesState = {
  connected: true,
  overview: { loading: false, loadingMore: false, error: '', notice: '', books: [], totalBookCount: 0, totalNoteCount: 0, hasMore: false, lastSort: 0, loaded: false },
  detail: null   // null | { loading, error, notice, exporting, vm, book }
};
let notesSeq = 0;
let notesDetailSeq = 0;
function notesHandlers() {
  return {
    onSettings: () => openSettings(),
    onRefresh: () => { notesState.detail = null; notesDetailSeq++; loadNotebooks(true); },
    onLoadMore: () => loadNotebooks(false),
    onOpenBook: (book) => openNoteDetail(book),
    onBack: () => { notesState.detail = null; notesDetailSeq++; renderNotes(); },
    onExport: () => exportNoteMarkdown()
  };
}
function renderNotes() { window.NotesView.render(notesEl, notesState, notesHandlers()); }
function enterNotes() {
  const ov = notesState.overview;
  if (!notesState.detail && !ov.loaded && !ov.loading) { loadNotebooks(true); return; }
  renderNotes();
}
async function loadNotebooks(reset) {
  const ov = notesState.overview;
  if (ov.loading || ov.loadingMore) return;
  if (!reset && !ov.hasMore) return;
  const seq = ++notesSeq;
  if (reset) {
    ov.loading = true; ov.error = ''; ov.loaded = false;
    ov.books = []; ov.hasMore = false; ov.lastSort = 0;
  } else {
    ov.loadingMore = true; ov.error = '';
  }
  notesState.connected = true;
  renderNotes();
  const opts = { count: 30 };
  if (!reset && ov.lastSort > 0) opts.lastSort = ov.lastSort;
  let r = null;
  try { r = await window.wereadPC.fetchNotebooks(opts); } catch (_) { r = null; }
  if (seq !== notesSeq) return;
  ov.loading = false; ov.loadingMore = false;
  if (r && r.ok) {
    const page = window.NotesData.buildNotebooksVM(r);
    ov.books = reset ? page.books : window.DiscoverData.appendUnique(ov.books, page.books, 'bookId');
    ov.totalBookCount = page.totalBookCount;
    ov.totalNoteCount = page.totalNoteCount;
    ov.hasMore = !!page.hasMore;
    if (page.lastSort) ov.lastSort = page.lastSort;
    ov.loaded = true;
    ov.error = '';
  } else if (r && r.reason === 'no-key') {
    notesState.connected = false;
    ov.error = '';
    ov.loaded = false;
  } else {
    ov.error = (r && r.message) || '网络异常';
  }
  renderNotes();
}
function openNoteDetail(book) {
  if (!book || !book.bookId) return;
  const seq = ++notesDetailSeq;
  notesState.detail = { loading: true, error: '', notice: '', exporting: false, vm: null, book: book };
  renderNotes();
  window.wereadPC.fetchMyNotes(String(book.bookId)).then((r) => {
    if (seq !== notesDetailSeq || !notesState.detail) return;
    if (r && r.ok) {
      let vm = null;
      try { vm = window.NotesData.buildNotesDetailVM(book, r); } catch (_) { vm = null; }
      notesState.detail = { loading: false, error: vm ? '' : '笔记解析失败', notice: '', exporting: false, vm: vm, book: book };
    } else if (r && r.reason === 'no-key') {
      notesState.connected = false;
      notesState.detail = null;
    } else {
      notesState.detail = { loading: false, error: (r && r.message) || '网络异常', notice: '', exporting: false, vm: null, book: book };
    }
    renderNotes();
  }).catch((e) => {
    if (seq !== notesDetailSeq || !notesState.detail) return;
    notesState.detail = { loading: false, error: String((e && e.message) || e || '网络异常'), notice: '', exporting: false, vm: null, book: book };
    renderNotes();
  });
}
async function exportNoteMarkdown() {
  const d = notesState.detail;
  if (!d || !d.vm || d.exporting) return;
  d.exporting = true; d.notice = '';
  renderNotes();
  let r = null;
  try {
    r = await window.wereadPC.saveTextFile({
      name: window.NotesData.exportFileName(d.vm),
      content: window.NotesData.toMarkdown(d.vm, { exportedAt: new Date() }),
      title: '导出 Markdown'
    });
  } catch (e) { r = { ok: false, message: String((e && e.message) || e) }; }
  if (notesState.detail !== d) return;
  d.exporting = false;
  if (r && r.ok) d.notice = '已导出到：' + r.path;
  else if (r && r.canceled) d.notice = '';
  else d.notice = '导出失败：' + ((r && r.message) || '未知错误');
  renderNotes();
}

// ---- 「发现」视图：搜索 / 为你推荐 / 朋友在读 ----
const discoverState = {
  connected: true,
  searchDraft: { keyword: '', scope: 10 },
  search: { keyword: '', scope: 10, loading: false, loadingMore: false, error: '', searched: false, groups: [], hasMore: false, lastIdx: 0 },
  recommend: { loading: false, error: '', books: [], maxIdx: 0, loaded: false },
  friends: { loading: false, loadingMore: false, error: '', items: [], hasMore: false, nextMaxIdx: 0, synckey: 0, loaded: false }
};
let discoverSearchSeq = 0;
let discoverRecSeq = 0;
let discoverFrSeq = 0;
function syncDiscoverDraft() {
  const inp = discoverEl.querySelector('.dc-search-input');
  const sel = discoverEl.querySelector('.dc-scope');
  if (inp) discoverState.searchDraft.keyword = inp.value;
  if (sel) discoverState.searchDraft.scope = Number(sel.value) || 10;
}
function discoverOpenBook(vm) {
  if (!vm || !vm.bookId) return;
  if (vm.readerUrl) { openBook(vm); return; }
  openDetailById(vm.bookId);
}
function discoverHandlers() {
  return {
    onSettings: () => openSettings(),
    onSearch: (kw, scope) => startDiscoverSearch(kw, scope),
    onSearchMore: () => loadDiscoverSearchMore(),
    onRefreshRecommend: () => loadDiscoverRecommend(true),
    onRefreshFriends: () => loadDiscoverFriends('refresh'),
    onLoadMoreFriends: () => loadDiscoverFriends('more'),
    onOpenBook: (vm) => discoverOpenBook(vm)
  };
}
function renderDiscover() {
  syncDiscoverDraft();
  window.DiscoverView.render(discoverEl, discoverState, discoverHandlers());
}
function enterDiscover() {
  let started = false;
  if (!discoverState.recommend.loaded && !discoverState.recommend.loading) { loadDiscoverRecommend(false); started = true; }
  if (!discoverState.friends.loaded && !discoverState.friends.loading) { loadDiscoverFriends('init'); started = true; }
  if (!started) renderDiscover();
}
async function startDiscoverSearch(keyword, scope) {
  const kw = String(keyword || '').trim();
  if (!kw) return;
  const sc = Number(scope);
  const s = discoverState.search;
  const seq = ++discoverSearchSeq;
  s.keyword = kw;
  s.scope = isFinite(sc) ? sc : 10;
  s.loading = true; s.loadingMore = false; s.error = '';
  s.searched = true; s.groups = []; s.hasMore = false; s.lastIdx = 0;
  discoverState.searchDraft.keyword = kw;
  discoverState.searchDraft.scope = s.scope;
  discoverState.connected = true;
  renderDiscover();
  let r = null;
  try {
    r = await window.wereadPC.discoverSearch({
      keyword: kw,
      context: window.DiscoverData.contextForSearch(kw),
      scope: s.scope,
      maxIdx: 0
    });
  } catch (_) { r = null; }
  if (seq !== discoverSearchSeq) return;
  s.loading = false;
  if (r && r.ok) {
    s.groups = window.DiscoverData.mergeSearchGroups([], r.groups || []);
    s.hasMore = !!r.hasMore;
    s.lastIdx = Number(r.lastIdx) || 0;
    s.error = '';
  } else if (r && r.reason === 'no-key') {
    discoverState.connected = false;
  } else {
    s.error = (r && r.message) || '网络异常';
  }
  renderDiscover();
}
async function loadDiscoverSearchMore() {
  const s = discoverState.search;
  if (s.loading || s.loadingMore || !s.hasMore) return;
  const seq = discoverSearchSeq;
  s.loadingMore = true; s.error = '';
  renderDiscover();
  let r = null;
  try {
    r = await window.wereadPC.discoverSearch({
      keyword: s.keyword,
      context: window.DiscoverData.contextForSearch(s.keyword),
      scope: s.scope,
      maxIdx: s.lastIdx
    });
  } catch (_) { r = null; }
  if (seq !== discoverSearchSeq) return;
  s.loadingMore = false;
  if (r && r.ok) {
    s.groups = window.DiscoverData.mergeSearchGroups(s.groups, r.groups || []);
    s.hasMore = !!r.hasMore;
    if (Number(r.lastIdx) > s.lastIdx) s.lastIdx = Number(r.lastIdx);
    s.error = '';
  } else if (r && r.reason === 'no-key') {
    discoverState.connected = false;
  } else {
    s.error = (r && r.message) || '网络异常';
  }
  renderDiscover();
}
async function loadDiscoverRecommend(forceNew) {
  const rec = discoverState.recommend;
  if (rec.loading) return;
  const seq = ++discoverRecSeq;
  const reqMaxIdx = forceNew && rec.maxIdx > 0 ? rec.maxIdx : 0;
  rec.loading = true; rec.error = '';
  discoverState.connected = true;
  renderDiscover();
  let r = null;
  try {
    r = await window.wereadPC.discoverRecommend({
      context: window.DiscoverData.contextForRecommend(),
      count: 12,
      maxIdx: reqMaxIdx
    });
  } catch (_) { r = null; }
  if (seq !== discoverRecSeq) return;
  // 换一批翻到末尾返回空：回到开头重新拉一轮
  if (forceNew && reqMaxIdx > 0 && r && r.ok && !(r.books || []).length) {
    rec.loading = false;
    rec.maxIdx = 0;
    loadDiscoverRecommend(true);
    return;
  }
  rec.loading = false;
  if (r && r.ok) {
    const books = r.books || [];
    rec.books = books;
    rec.maxIdx = reqMaxIdx + books.length;
    rec.loaded = true;
    rec.error = '';
  } else if (r && r.reason === 'no-key') {
    discoverState.connected = false;
    rec.loaded = false;
  } else {
    rec.error = (r && r.message) || '网络异常';
    rec.loaded = true;
  }
  renderDiscover();
}
async function loadDiscoverFriends(mode) {
  const f = discoverState.friends;
  if (f.loading || f.loadingMore) return;
  const m = mode || 'init';
  if (m === 'more' && (!f.loaded || !f.hasMore)) return;
  if (m === 'more' && !(f.nextMaxIdx > 0)) { f.hasMore = false; renderDiscover(); return; }
  const seq = ++discoverFrSeq;
  const opts = { count: 20 };
  if (m === 'more') {
    opts.maxIdx = f.nextMaxIdx;
    f.loadingMore = true;
    f.error = '';
  } else {
    if (m === 'refresh' && f.synckey) opts.synckey = f.synckey;
    f.loading = true;
    f.error = '';
  }
  discoverState.connected = true;
  renderDiscover();
  let r = null;
  try { r = await window.wereadPC.discoverFriends(opts); } catch (_) { r = null; }
  if (seq !== discoverFrSeq) return;
  f.loading = false; f.loadingMore = false;
  if (r && r.ok) {
    const page = window.DiscoverData.decorateFriends(r);
    if (m === 'more') {
      const prevCursor = opts.maxIdx;
      f.items = window.DiscoverData.appendUnique(f.items, page.items, 'itemId');
      f.hasMore = !!page.hasMore && page.nextMaxIdx > 0 && page.nextMaxIdx < prevCursor;
      f.nextMaxIdx = page.nextMaxIdx;
      if (page.synckey) f.synckey = page.synckey;
    } else {
      f.items = page.items;
      f.hasMore = !!page.hasMore;
      f.nextMaxIdx = page.nextMaxIdx;
      f.synckey = page.synckey;
      f.loaded = true;
    }
    f.error = '';
  } else if (r && r.reason === 'no-key') {
    discoverState.connected = false;
    f.loaded = false;
  } else {
    f.error = (r && r.message) || '网络异常';
    if (m !== 'more') f.loaded = true;
  }
  renderDiscover();
}

// ---- 首次气泡引导（localStorage 记忆，只弹一次）----
function showBubbleOnce() {
  try { if (localStorage.getItem('wrpc-detail-bubble')) return; } catch (_) {}
  const b = document.createElement('div');
  b.className = 'bubble';
  b.textContent = '单击书卡直接阅读，右键（或 ⋯）看详情与统计';
  b.style.left = '50%'; b.style.bottom = '28px'; b.style.transform = 'translateX(-50%)';
  document.body.appendChild(b);
  bubbleEl = b;
  setTimeout(closeBubble, 5000);
  try { localStorage.setItem('wrpc-detail-bubble', '1'); } catch (_) {}
}
function closeBubble() { if (bubbleEl) { bubbleEl.remove(); bubbleEl = null; } }

// ---- 检查更新 / 一键更新（设置页「关于与更新」区）----
let updateModel = { state: 'idle' };
let updateInfo = null;
let updateProgressOff = null;
function paintUpdate() { window.SettingsView.paintUpdate(settingsEl, updateModel); }
async function checkUpdate() {
  updateModel = Object.assign({}, updateModel, { state: 'checking', message: '' });
  paintUpdate();
  let r = null;
  try { r = await window.wereadPC.checkUpdate(); }
  catch (e) { r = { ok: false, message: String((e && e.message) || e) }; }
  if (!r || !r.ok) {
    updateModel = Object.assign({}, updateModel, {
      state: 'error',
      current: (r && r.current) || updateModel.current,
      message: '检查失败：' + ((r && r.message) || '未知错误')
    });
    paintUpdate();
    return;
  }
  updateInfo = r;
  updateModel = {
    state: r.newer ? (r.asset ? 'newer' : 'manual') : 'latest',
    current: r.current,
    latest: r.latest,
    notes: r.notes,
    page: r.page,
    message: r.asset ? '' : '未找到当前平台的安装包，可手动下载'
  };
  paintUpdate();
}
async function applyUpdate() {
  if (!updateInfo || !updateInfo.asset) return;
  if (updateModel.state === 'downloading' || updateModel.state === 'installing') return;
  updateModel = Object.assign({}, updateModel, { state: 'downloading', percent: 0 });
  paintUpdate();
  if (!updateProgressOff) {
    updateProgressOff = window.wereadPC.onUpdateProgress((p) => {
      if (!p) return;
      if (p.phase === 'download') updateModel = Object.assign({}, updateModel, { state: 'downloading', percent: p.percent });
      else if (p.phase === 'install') updateModel = Object.assign({}, updateModel, { state: 'installing' });
      paintUpdate();
    });
  }
  let r = null;
  try { r = await window.wereadPC.applyUpdate({ latest: updateInfo.latest, url: updateInfo.asset.url }); }
  catch (e) { r = { ok: false, message: String((e && e.message) || e) }; }
  if (updateProgressOff) { updateProgressOff(); updateProgressOff = null; }
  if (r && r.ok) return; // 主进程已 relaunch，应用即将重启
  if (r && r.manual) updateModel = Object.assign({}, updateModel, { state: 'manual', page: r.page || updateModel.page, message: r.message });
  else updateModel = Object.assign({}, updateModel, { state: 'error', message: '更新失败：' + ((r && r.message) || '未知错误') });
  paintUpdate();
}

// ---- 设置模态 ----
function openSettings() {
  settingsEl.classList.add('show');
  renderSettings();
}
function closeSettings() { settingsEl.classList.remove('show'); }
async function renderSettings() {
  let auth = null;
  try { auth = await window.wereadPC.readAuth(); } catch (_) { auth = null; }
  auth = auth || {};
  const resolved = window.WereadAuth.resolveAuth(auth);
  let ver = '';
  try { ver = await window.wereadPC.getVersion(); } catch (_) {}
  const model = {
    mode: resolved.mode,
    source: resolved.source,
    maskedKey: resolved.key ? window.WereadAuth.maskKey(resolved.key) : '',
    manualKey: auth.manualKey || '',
    manualCookie: auth.manualCookie || '',
    theme: currentTheme(),
    syncReaderTheme: syncReaderThemeOn(),
    rtInterval: rtIntervalMinutes(),
    dailyGoal: dailyGoalMinutes(),
    update: Object.assign({ current: ver }, updateModel)
  };
  window.SettingsView.render(settingsEl, model, {
    onClose: closeSettings,
    onSaveManual: async (m) => {
      const next = Object.assign({}, auth, {
        manualKey: String((m && m.key) || '').trim(),
        manualCookie: String((m && m.cookie) || '').trim()
      });
      await window.wereadPC.writeAuth(next);
      await renderSettings();
      if (libTab === 'stats') loadStats();   // 保存后立即用新凭证重取
      else if (libTab === 'discover') enterDiscover();
      else if (libTab === 'notes') enterNotes();
    },
    onClearManual: async () => {
      const next = Object.assign({}, auth, { manualKey: '', manualCookie: '' });
      await window.wereadPC.writeAuth(next);
      await renderSettings();
    },
    onLogout: async () => {
      if (!window.confirm('退出微信读书登录？\n将清除本机登录 Cookie，需重新扫码；统计 API Key 不受影响。')) return;
      try { await window.wereadPC.logout(); } catch (_) {}
      // Cookie 已清：销毁全部保活 book webview（旧页面已失效），书桌列表保留，重新登录后点击即重载
      for (const id of [...bookWebviews.keys()]) destroyBookWebview(id);
      currentOpenBookId = null;
      domReady = false;
      shelfLiveOk = false;
      pendingOpen = false;
      pendingOpenBookId = null;
      try {
        localStorage.removeItem(LAST_READ_BOOK_KEY);
        localStorage.setItem(LOGGED_OUT_KEY, '1');   // 重启时不自动开书（否则落到登录页）
      } catch (_) {}
      closeSettings();
      setAuthGuide(true);
      refreshConnStatus();
      refreshShelf();
      setStatus('已退出登录，请重新扫码');
    },
    onClearCache: async () => {
      try { await window.wereadPC.clearCache(); } catch (_) {}
      statsVm = null;
      for (const k of Object.keys(yearBooksCache)) delete yearBooksCache[k];
      yearBooksYear = null; yearBooksLoading = false; yearBooksError = ''; yearBooksSeq++;
      notesSeq++; notesDetailSeq++;
      notesState.detail = null;
      notesState.overview.loading = false; notesState.overview.loadingMore = false;
      notesState.overview.loaded = false; notesState.overview.books = []; notesState.overview.error = ''; notesState.overview.notice = '';
      discoverSearchSeq++; discoverRecSeq++; discoverFrSeq++;
      discoverState.recommend = { loading: false, error: '', books: [], maxIdx: 0, loaded: false };
      discoverState.friends = { loading: false, loadingMore: false, error: '', items: [], hasMore: false, nextMaxIdx: 0, synckey: 0, loaded: false };
      discoverState.search = { keyword: '', scope: 10, loading: false, loadingMore: false, error: '', searched: false, groups: [], hasMore: false, lastIdx: 0 };
      paintSideReadTime(null);
      paintSideIdentity(null);
      setStatus('已清除本地缓存（书架 / 统计 / 详情 / 身份 / 发现 / 笔记），下次进入将重新拉取');
    },
    onRefreshStats: () => { closeSettings(); showStats(); },
    onThemeChange: async (v) => {
      const t = window.SettingsView.normalizeTheme(v);
      try { localStorage.setItem(THEME_KEY, t); } catch (_) {}
      try { await window.wereadPC.setTheme(t); } catch (_) {}
      applyReaderThemeSyncAll();
      await renderSettings();
    },
    onSyncReaderThemeChange: async (checked) => {
      try { localStorage.setItem(SYNC_READER_THEME_KEY, checked ? '1' : '0'); } catch (_) {}
      if (checked) applyReaderThemeSyncAll();
      await renderSettings();
    },
    onRtIntervalChange: async (v) => {
      const mins = window.SettingsView.normalizeRtInterval(v);
      try { localStorage.setItem(RT_INTERVAL_KEY, String(mins)); } catch (_) {}
      startSideRtTimer();
      await renderSettings();
    },
    onDailyGoalChange: async (v) => {
      const mins = window.SettingsView.normalizeDailyGoal(v);
      try { localStorage.setItem(DAILY_GOAL_KEY, String(mins)); } catch (_) {}
      refreshSideReadTime();   // 用缓存重绘侧栏进度条，不强制拉网络
      await renderSettings();
    },
    onCheckUpdate: () => { checkUpdate(); },
    onApplyUpdate: () => { applyUpdate(); },
    onOpenUpdatePage: () => { window.wereadPC.openUpdatePage(updateModel.page || (updateInfo && updateInfo.page) || ''); }
  });
}

function startAuto() {
  const sec = Math.max(3, parseInt(intervalInput.value, 10) || 30);
  intervalInput.value = sec;
  try { localStorage.setItem(AUTO_INTERVAL_KEY, String(sec)); } catch (_) {}
  autoTimer = setInterval(() => {
    activeWv().executeJavaScript(TURN_JS).catch(() => {});
  }, sec * 1000);
  autoToggle.textContent = '停止翻页';
  autoToggle.classList.add('primary');
  setStatus(`自动翻页中 · 每 ${sec}s`);
  if (window.wereadPC) window.wereadPC.setPowerSave(true); // 防止后台挂起
}

function stopAuto() {
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = null;
  autoToggle.textContent = '自动翻页';
  autoToggle.classList.remove('primary');
  setStatus('');
  if (window.wereadPC) window.wereadPC.setPowerSave(false);
}

// ---- 事件绑定 ----
fontMinus.addEventListener('click', () => {
  if (fontSize > MIN_ZOOM + 0.001) {
    fontSize = clampZoom(fontSize - ZOOM_STEP);
    applyFont();
  }
});
fontPlus.addEventListener('click', () => {
  if (fontSize < MAX_ZOOM - 0.001) {
    fontSize = clampZoom(fontSize + ZOOM_STEP);
    applyFont();
  }
});
autoToggle.addEventListener('click', () => autoTimer ? stopAuto() : startAuto());
prevBtn.addEventListener('click', () => {
  activeWv().executeJavaScript(TURN_PREV_JS).catch(() => {});
});
nextBtn.addEventListener('click', () => {
  activeWv().executeJavaScript(TURN_JS).catch(() => {});
});
floatPrevBtn.addEventListener('click', () => {
  activeWv().executeJavaScript(TURN_PREV_JS).catch(() => {});
});
floatNextBtn.addEventListener('click', () => {
  activeWv().executeJavaScript(TURN_JS).catch(() => {});
});
rerenderBtn.addEventListener('click', () => {
  if (window.wereadPC) window.wereadPC.forceRerender();
  setTimeout(applyFont, 400); // 重排后补回缩放样式
});
// 单栏/双栏边界（reader-layout.js）：阅读区 ≤1059px 单栏、≥1060px 双栏；
// 窗口宽 = 侧栏宽 + 阅读区宽。按钮高亮反映当前实际布局，再点还原之前的双栏宽度
function sideWidthPx() {
  const RL = window.ReaderLayout;
  try {
    const v = parseFloat(getComputedStyle(document.body).getPropertyValue('--side-w'));
    if (isFinite(v) && v > 0) return v;
  } catch (_) {}
  return document.body.classList.contains('side-collapsed') ? RL.SIDE_COLLAPSED_WIDTH : RL.SIDE_WIDTH;
}
function isReaderSingle() {
  return window.ReaderLayout.isSingleColumn(Math.round(window.innerWidth) - sideWidthPx());
}
function syncSinglePageBtn() {
  if (!singlePageBtn || !window.ReaderLayout) return;
  const single = isReaderSingle();
  singlePageBtn.classList.toggle('primary', single);
  if (!single && statusEl && statusEl.textContent.indexOf('单栏模式') === 0) setStatus('');
}
// 启动时按当前侧栏宽度对齐单栏极限窗口（展开 200+1059=1259；折叠 60+1059=1119）
function fitSingleColumnWindow() {
  if (!window.wereadPC || !window.ReaderLayout) return;
  const target = window.ReaderLayout.singleColumnWindowWidth(sideWidthPx());
  if (Math.abs(Math.round(window.innerWidth) - target) > 1) window.wereadPC.setWindowWidth(target);
}
singlePageBtn.addEventListener('click', () => {
  if (!window.wereadPC || !window.ReaderLayout) return;
  const RL = window.ReaderLayout;
  const side = sideWidthPx();
  if (isReaderSingle()) {
    // 当前单栏 → 恢复之前的双栏宽度；没有记录（如默认启动即单栏）则给宽屏双栏宽度
    const restore = widthBeforeSinglePage && (widthBeforeSinglePage - side) >= RL.DOUBLE_MIN
      ? widthBeforeSinglePage : 1600;
    widthBeforeSinglePage = null;
    window.wereadPC.setWindowWidth(restore);
    setStatus('');
  } else {
    widthBeforeSinglePage = Math.round(window.innerWidth);
    window.wereadPC.setWindowWidth(RL.singleColumnWindowWidth(side));
    setStatus('单栏模式 · 再点「单页」恢复原宽度');
  }
});
window.addEventListener('resize', syncSinglePageBtn);
const VIEWPORT_JS = `(function(){ return { w: window.innerWidth, h: window.innerHeight }; })();`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 阅读页工具栏 idle 会自动隐藏（图标 rect 归 0），定位前先注入鼠标移动把它唤出来
async function locateModeControl() {
  for (let attempt = 0; attempt < 2; attempt++) {
    let vp = null;
    try { vp = await activeWv().executeJavaScript(VIEWPORT_JS); } catch (_) { vp = null; }
    if (vp && window.wereadPC && window.wereadPC.moveGuest) {
      try { await window.wereadPC.moveGuest(activeGuestId(), vp.w / 2, vp.h / 2); } catch (_) {}
    }
    await sleep(attempt === 0 ? 500 : 700);
    let hit = null;
    try { hit = await activeWv().executeJavaScript(MODE_CLICK_JS); } catch (_) { hit = null; }
    if (hit) return hit;
  }
  return null;
}
navShelfBtn.addEventListener('click', () => {
  closeDetail();
  showShelf();
  refreshShelf();
});
navDiscoverBtn.addEventListener('click', () => {
  closeDetail();
  showDiscover();
});
navNotesBtn.addEventListener('click', () => {
  closeDetail();
  showNotes();
});
navStatsBtn.addEventListener('click', () => {
  closeDetail();
  showStats();
});
settingsBtn.addEventListener('click', () => openSettings());
intervalInput.addEventListener('change', () => {
  const sec = Math.min(600, Math.max(3, parseInt(intervalInput.value, 10) || 30));
  intervalInput.value = sec;
  try { localStorage.setItem(AUTO_INTERVAL_KEY, String(sec)); } catch (_) {}
  if (autoTimer) { stopAuto(); startAuto(); } // 修改间隔后重启
});

window.addEventListener('keydown', (e) => {
  // Esc：设置模态优先关，其次关详情侧栏
  if (e.key === 'Escape') {
    if (settingsEl.classList.contains('show')) closeSettings();
    else if (detailEl.classList.contains('show')) closeDetail();
    return;
  }
  if (!(e.metaKey || e.ctrlKey)) return;
  if (e.key === 'ArrowRight') {
    activeWv().executeJavaScript(TURN_JS).catch(() => {});
  } else if (e.key === 'ArrowLeft') {
    activeWv().executeJavaScript(TURN_PREV_JS).catch(() => {});
  }
});

// ---- webview 生命周期 ----
const LOGIN_URL_RE = /\/web\/login|passport|login\.qq|scan\/login/i;
function maybeDetectLogout(url) {
  const u = String(url || '');
  if (LOGIN_URL_RE.test(u)) {
    shelfLiveOk = false;
    refreshConnStatus();
    // 扫码登录过程中跳到登录页是正常流程，不能把向导盖回去
    if (!awaitingLogin && !authGuideVisible && !currentOpenBookId) setAuthGuide(true);
  }
}
webview.addEventListener('did-navigate', (e) => {
  maybeDetectLogout(e.url);
  if (awaitingLogin) refreshShelf();
});
webview.addEventListener('did-navigate-in-page', (e) => {
  maybeDetectLogout(e.url);
  if (awaitingLogin) refreshShelf();
});
webview.addEventListener('dom-ready', () => {
  domReady = true;
  applyFont(); // 整页跳转后缩放会丢失，重新应用
  // 首次：后台拉取书架校验登录态并刷新缓存（启动自动开书时也照跑，不打断阅读）
  if (!shelfBooted) {
    shelfBooted = true;
    refreshShelf();
  }
});

// 启动：有缓存则秒开书架（无需 loading）；无缓存则盖不透明 loading，
// 等 dom-ready→refreshShelf 决定（书架 or 未登录登录页）。官方网页书架全程不露出。
// ---- 首次连接向导：Cookie(书架) + API Key(统计) ----
const authGuideEl = document.getElementById('authGuide');
const agStepCookie = document.getElementById('agStepCookie');
const agStepKey = document.getElementById('agStepKey');
const agCookieStatus = document.getElementById('agCookieStatus');
const agKeyStatus = document.getElementById('agKeyStatus');
const agCookieOk = document.getElementById('agCookieOk');
const agKeyOk = document.getElementById('agKeyOk');
const agKeyInput = document.getElementById('agKeyInput');
const connShelfEl = document.getElementById('connShelf');
const connStatsEl = document.getElementById('connStats');
const WEREAD_SKILLS_URL = 'https://weread.qq.com/r/weread-skills';

let authGuideVisible = false;
let keyScrapeTimer = null;

function setAuthGuide(on) {
  authGuideVisible = !!on;
  if (authGuideEl) authGuideEl.classList.toggle('show', !!on);
  if (on) {
    shelfEl.classList.remove('show');
    statsEl.classList.remove('show');
    discoverEl.classList.remove('show');
    notesEl.classList.remove('show');
    setNavActive('shelf');
  }
}

function refreshConnStatus() {
  // 未知时若已有书架缓存，乐观显示已连接，避免刷新过程灰→绿闪烁；
  // 在线检测有结果后以 shelfLiveOk 为准（退出登录会变 false）
  const hasShelf = shelfLiveOk === true || (shelfLiveOk == null && !!(currentVM && currentVM.bookCount != null));
  let hasKey = false;
  (async () => {
    try {
      const a = await window.wereadPC.readAuth();
      hasKey = !!(a && ((a.manualKey || '').trim() || (a.autoKey || '').trim()));
    } catch (_) {}
    if (connShelfEl) {
      connShelfEl.classList.toggle('ok', hasShelf);
      const btn = connShelfEl.querySelector('button');
      if (btn) btn.style.display = hasShelf ? 'none' : '';
    }
    if (connStatsEl) {
      connStatsEl.classList.toggle('ok', hasKey);
      const btn = connStatsEl.querySelector('button');
      if (btn) btn.style.display = hasKey ? 'none' : '';
    }
    if (agCookieOk) agCookieOk.style.display = hasShelf ? '' : 'none';
    if (agKeyOk) agKeyOk.style.display = hasKey ? '' : 'none';
    if (agStepCookie) agStepCookie.classList.toggle('done', hasShelf);
    if (agStepKey) agStepKey.classList.toggle('done', hasKey);
    if (agCookieStatus) {
      agCookieStatus.textContent = hasShelf ? '书架已连接' : '未检测到登录';
      agCookieStatus.classList.toggle('ok', hasShelf);
    }
    if (agKeyStatus && !agKeyStatus.dataset.manual) {
      agKeyStatus.textContent = hasKey ? 'API Key 已就绪' : '未配置 API Key';
      agKeyStatus.classList.toggle('ok', hasKey);
    }
  })();
}

// 授权页出现 wrk- 时自动抓取
function startKeyScrape() {
  if (keyScrapeTimer) return;
  keyScrapeTimer = setInterval(async () => {
    try {
      const k = await webview.executeJavaScript(
        "(function(){var t=(document.body&&document.body.innerText)||'';" +
        "var m=t.match(/wrk-[A-Za-z0-9_-]{8,}/);return m?m[0]:'';})()"
      );
      if (k && /^wrk-/.test(k)) {
        stopKeyScrape();
        const auth = (await window.wereadPC.readAuth()) || {};
        auth.manualKey = k;
        await window.wereadPC.writeAuth(auth);
        if (agKeyInput) agKeyInput.value = '';
        if (agKeyStatus) {
          agKeyStatus.dataset.manual = '';
          agKeyStatus.textContent = '已自动识别并保存 API Key';
          agKeyStatus.classList.add('ok');
        }
        refreshConnStatus();
        if (libTab === 'stats') loadStats();
        else if (libTab === 'discover' && !discoverState.recommend.loaded) enterDiscover();
        else if (libTab === 'notes' && !notesState.overview.loaded) enterNotes();
      }
    } catch (_) {}
  }, 1500);
}
function stopKeyScrape() {
  if (keyScrapeTimer) { clearInterval(keyScrapeTimer); keyScrapeTimer = null; }
}

function bindAuthGuide() {
  const goLogin = document.getElementById('agGoLogin');
  const recheck = document.getElementById('agRecheckCookie');
  const goSkills = document.getElementById('agGoSkills');
  const saveKey = document.getElementById('agSaveKey');
  const skip = document.getElementById('agSkip');
  if (goLogin) goLogin.addEventListener('click', () => {
    // 露出服务 webview 的微信读书登录/扫码页；成功后由 refreshShelf 收回原生书架
    awaitingLogin = true;
    setAuthGuide(false);
    hideShelf();
    hideLoading();
    showOnlyBookWebview(null);
    // 先落到书架入口；未登录会重定向到扫码页，webview 需停在最上层可见
    try { webview.loadURL('https://weread.qq.com/web/shelf'); } catch (_) {}
    setStatus('请在网页中扫码登录微信读书');
  });
  if (recheck) recheck.addEventListener('click', async () => {
    await refreshShelf();
    refreshConnStatus();
    if (currentVM && currentVM.bookCount != null) {
      if (agCookieStatus) agCookieStatus.textContent = '书架已连接';
      // 登录成功后收回导
      setTimeout(() => setAuthGuide(false), 600);
      showShelf();
    } else if (agCookieStatus) {
      agCookieStatus.textContent = '仍未检测到登录，请完成扫码';
    }
  });
  if (goSkills) goSkills.addEventListener('click', () => {
    setAuthGuide(false);
    hideShelf();
    showOnlyBookWebview(null);
    hideLoading();
    try { webview.loadURL(WEREAD_SKILLS_URL); } catch (_) {}
    setStatus('请在授权页生成并确认 API Key');
    startKeyScrape();
  });
  if (saveKey) saveKey.addEventListener('click', async () => {
    const key = (agKeyInput && agKeyInput.value || '').trim();
    if (!/^wrk-/.test(key)) {
      if (agKeyStatus) { agKeyStatus.dataset.manual = '1'; agKeyStatus.textContent = 'Key 需以 wrk- 开头'; agKeyStatus.classList.remove('ok'); }
      return;
    }
    const auth = (await window.wereadPC.readAuth()) || {};
    auth.manualKey = key;
    await window.wereadPC.writeAuth(auth);
    if (agKeyInput) agKeyInput.value = '';
    if (agKeyStatus) {
      agKeyStatus.dataset.manual = '';
      agKeyStatus.textContent = 'API Key 已保存';
      agKeyStatus.classList.add('ok');
    }
    refreshConnStatus();
    if (libTab === 'stats') loadStats();
    else if (libTab === 'discover' && !discoverState.recommend.loaded) enterDiscover();
    else if (libTab === 'notes' && !notesState.overview.loaded) enterNotes();
  });
  if (skip) skip.addEventListener('click', () => {
    setAuthGuide(false);
    showShelf();
  });
  if (connShelfEl) {
    const b = connShelfEl.querySelector('button');
    if (b) b.addEventListener('click', () => { setAuthGuide(true); refreshConnStatus(); });
  }
  if (connStatsEl) {
    const b = connStatsEl.querySelector('button');
    if (b) b.addEventListener('click', () => { setAuthGuide(true); refreshConnStatus(); });
  }
}

(async function bootShelfFromCache() {
  if (!window.wereadPC || !window.ShelfView) return;
  loadOpenBooks();
  paintReadSide();
  fitSingleColumnWindow();   // 侧栏折叠态启动：窗口收到 60+1059=1119，保持右侧单栏
  syncSinglePageBtn();
  if (window.wereadPC.setSideWidth) window.wereadPC.setSideWidth(sideWidthPx());
  bindAuthGuide();
  refreshSideReadTime();   // 侧栏阅读时长：缓存秒显，过期才拉网络
  let cached = null;
  try { cached = await window.wereadPC.readShelfCache(); } catch (_) { cached = null; }
  let auth = null;
  try { auth = await window.wereadPC.readAuth(); } catch (_) { auth = null; }
  const hasKey = !!(auth && ((auth.manualKey || '').trim() || (auth.autoKey || '').trim()));
  if (cached && mode === 'shelf') {
    shelfLiveOk = null;   // 乐观：先当已连接，在线探测会纠正
    paintShelf(cached);
    showShelf();
    refreshConnStatus();
    // 默认打开界面 = 左侧书桌 + 右侧单栏阅读：自动恢复上次读的书
    const restore = lastReadDeskBook();
    if (restore) openBook(restore.vm);
  } else {
    // 首次未登录：进连接向导（书架 Cookie 必须，统计 Key 可选）
    showLoading();
    setAuthGuide(true);
    refreshConnStatus();
  }
  // 有书架但缺 Key：侧栏统计行提示去开通，不强制弹向导
  if (cached && !hasKey) refreshConnStatus();
})();
