// settings-view.js — 设置模态渲染（连接状态 / 外观 / 高级手动 / 缓存 / 隐私）
// 浏览器：挂 window.SettingsView；node：module.exports。不发请求，只渲染 + 回调 handler。
(function (root) {
  'use strict';

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function pillClass(mode) {
    if (mode === 'key') return 'conn-ok';
    if (mode === 'cookie' || mode === 'webview') return 'conn-warn';
    return 'conn-no';
  }
  function pillText(mode) {
    if (mode === 'key') return '已连接（统计可用）';
    if (mode === 'cookie' || mode === 'webview') return '仅书架（统计需 API Key）';
    return '未连接';
  }
  function sourceText(src) {
    if (src === 'manual') return '手动';
    if (src === 'auto') return '自动';
    return '无';
  }
  function normalizeTheme(v) {
    return (v === 'light' || v === 'dark') ? v : 'system';
  }
  // 侧栏阅读时长刷新间隔（分钟）：5–240，非法回落 30
  function normalizeRtInterval(v) {
    const n = parseInt(v, 10);
    if (!isFinite(n)) return 30;
    return Math.min(240, Math.max(5, n));
  }
  // 每日阅读目标（分钟）：0=关闭，其余夹到 5–480，非法回落 30
  function normalizeDailyGoal(v) {
    const n = parseInt(v, 10);
    if (!isFinite(n)) return 30;
    if (n <= 0) return 0;
    return Math.min(480, Math.max(5, n));
  }
  // 阅读器 guest 页自带主题键 wr_theme 只取 white/dark（站点 bundle 常量），
  // 写它等于点站点自己的夜间按钮，不注入 CSS
  function wrThemeFor(theme, systemDark) {
    const t = normalizeTheme(theme);
    const dark = t === 'dark' || (t === 'system' && !!systemDark);
    return dark ? 'dark' : 'white';
  }
  const THEME_OPTIONS = [
    { value: 'system', label: '跟随系统' },
    { value: 'light', label: '浅色' },
    { value: 'dark', label: '深色' }
  ];

  // model = { mode, source, maskedKey, manualKey, manualCookie, theme, syncReaderTheme, rtInterval, dailyGoal, update }
  // handlers = { onClose, onSaveManual({key,cookie}), onClearManual, onLogout, onClearCache, onRefreshStats, onThemeChange(value), onSyncReaderThemeChange(checked), onRtIntervalChange(minutes), onDailyGoalChange(minutes), onCheckUpdate, onApplyUpdate, onOpenUpdatePage }
  function render(container, model, handlers) {
    const m = model || {};
    const h = handlers || {};
    // 重建面板（不清 container 本身的事件，只清内容）
    container.textContent = '';
    const panel = el('div', 'stg');

    // 头部
    const hd = el('div', 'stg-hd');
    hd.appendChild(el('span', null, '设置'));
    const x = el('button', 'x', '✕');
    x.addEventListener('click', function () { h.onClose && h.onClose(); });
    hd.appendChild(x);
    panel.appendChild(hd);

    // 连接状态
    const sec1 = el('div', 'stg-sec');
    sec1.appendChild(el('div', 'stg-lbl', '微信读书连接'));
    const pill = el('span', 'conn-pill ' + pillClass(m.mode), pillText(m.mode));
    sec1.appendChild(pill);
    if (m.maskedKey) {
      const kb = el('div');
      kb.style.marginTop = '10px';
      kb.appendChild(el('span', 'stg-lbl', 'API Key：'));
      kb.appendChild(el('span', 'keybox', m.maskedKey));
      kb.appendChild(el('span', 'stg-lbl', ' · 来源 ' + sourceText(m.source)));
      sec1.appendChild(kb);
    }
    const logout = el('button', null, '退出登录');
    logout.style.marginTop = '10px';
    logout.title = '清除本机微信读书登录 Cookie，需重新扫码；不影响统计 API Key';
    logout.addEventListener('click', function () { h.onLogout && h.onLogout(); });
    sec1.appendChild(logout);
    panel.appendChild(sec1);

    // 外观：三选（main 进程 nativeTheme 生效，仅原生壳 UI）
    const secTheme = el('div', 'stg-sec');
    secTheme.appendChild(el('div', 'stg-lbl', '外观'));
    const tabs = el('div', 'dim-tabs');
    tabs.style.marginBottom = '0';
    const cur = normalizeTheme(m.theme);
    THEME_OPTIONS.forEach(function (opt) {
      const b = el('button', 'dim-tab' + (opt.value === cur ? ' on' : ''), opt.label);
      b.addEventListener('click', function () { h.onThemeChange && h.onThemeChange(opt.value); });
      tabs.appendChild(b);
    });
    secTheme.appendChild(tabs);
    const syncRow = document.createElement('label');
    syncRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:10px;font-size:12px;color:var(--text-mid);cursor:pointer;';
    const ck = el('input'); ck.type = 'checkbox'; ck.checked = m.syncReaderTheme !== false;
    ck.addEventListener('change', function () { h.onSyncReaderThemeChange && h.onSyncReaderThemeChange(ck.checked); });
    syncRow.appendChild(ck);
    syncRow.appendChild(el('span', null, '同步微信读书阅读器夜间模式（阅读器跟随应用外观，切换需重载阅读器一次）'));
    secTheme.appendChild(syncRow);
    panel.appendChild(secTheme);

    // 高级：手动 Key / Cookie
    const sec2 = el('div', 'stg-sec');
    const det = el('details');
    det.appendChild(el('summary', null, '高级：手动配置 Key / Cookie'));
    const wrap = el('div');
    wrap.style.marginTop = '10px';
    wrap.appendChild(el('div', 'stg-lbl', 'API Key（wrk- 开头，从 weread.qq.com/r/weread-skills 获取）'));
    const keyIn = el('input'); keyIn.type = 'text'; keyIn.placeholder = 'wrk-…'; keyIn.value = m.manualKey || '';
    wrap.appendChild(keyIn);
    wrap.appendChild(el('div', 'stg-lbl', 'Cookie（兜底，仅书架/同源；统计不可用）'));
    const ckIn = el('input'); ckIn.type = 'text'; ckIn.placeholder = 'wr_vid=…; wr_skey=…'; ckIn.value = m.manualCookie || '';
    wrap.appendChild(ckIn);
    const saveRow = el('div');
    const save = el('button', 'primary', '保存');
    save.addEventListener('click', function () { h.onSaveManual && h.onSaveManual({ key: keyIn.value, cookie: ckIn.value }); });
    const clear = el('button', null, '清除手动配置');
    clear.style.marginLeft = '8px';
    clear.addEventListener('click', function () { h.onClearManual && h.onClearManual(); });
    saveRow.appendChild(save); saveRow.appendChild(clear);
    wrap.appendChild(saveRow);
    det.appendChild(wrap);
    sec2.appendChild(det);
    panel.appendChild(sec2);

    // 数据与缓存
    const sec3 = el('div', 'stg-sec');
    sec3.appendChild(el('div', 'stg-lbl', '数据与缓存'));
    const rs = el('button', null, '刷新统计数据');
    rs.addEventListener('click', function () { h.onRefreshStats && h.onRefreshStats(); });
    sec3.appendChild(rs);
    const cc = el('button', null, '清除本地缓存');
    cc.style.marginLeft = '8px';
    cc.title = '删除书架 / 统计 / 书籍详情缓存，下次打开重新拉取';
    cc.addEventListener('click', function () { h.onClearCache && h.onClearCache(); });
    sec3.appendChild(cc);
    const rtRow = el('div');
    rtRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:12px;font-size:12px;color:var(--text-mid);';
    rtRow.appendChild(el('span', null, '侧栏阅读时长刷新间隔'));
    const rtIn = el('input');
    rtIn.type = 'number'; rtIn.min = '5'; rtIn.max = '240'; rtIn.step = '5';
    rtIn.value = String(normalizeRtInterval(m.rtInterval));
    rtIn.style.cssText = 'width:64px;margin:0;padding:4px 6px;border:1px solid var(--bar-border);border-radius:6px;font-size:12px;font-family:inherit;text-align:center;color:var(--text);background:var(--bg-card);';
    rtIn.addEventListener('change', function () { h.onRtIntervalChange && h.onRtIntervalChange(rtIn.value); });
    rtRow.appendChild(rtIn);
    rtRow.appendChild(el('span', null, '分钟（5–240）'));
    sec3.appendChild(rtRow);
    const goalRow = el('div');
    goalRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:10px;font-size:12px;color:var(--text-mid);';
    goalRow.appendChild(el('span', null, '每日阅读目标'));
    const goalIn = el('input');
    goalIn.type = 'number'; goalIn.min = '0'; goalIn.max = '480'; goalIn.step = '5';
    goalIn.value = String(normalizeDailyGoal(m.dailyGoal));
    goalIn.style.cssText = 'width:64px;margin:0;padding:4px 6px;border:1px solid var(--bar-border);border-radius:6px;font-size:12px;font-family:inherit;text-align:center;color:var(--text);background:var(--bg-card);';
    goalIn.addEventListener('change', function () { h.onDailyGoalChange && h.onDailyGoalChange(goalIn.value); });
    goalRow.appendChild(goalIn);
    goalRow.appendChild(el('span', null, '分钟（0=关闭，5–480）'));
    sec3.appendChild(goalRow);
    const note = el('div', 'stg-lbl', '统计与书籍详情会自动缓存，每次成功取数覆盖旧值。');
    note.style.marginTop = '8px';
    sec3.appendChild(note);
    panel.appendChild(sec3);

    // 关于与更新：当前版本 + 检查/一键更新；进度只经 paintUpdate 局部刷新，不重渲染面板
    const secUpd = el('div', 'stg-sec stg-upd');
    secUpd.appendChild(el('div', 'stg-lbl', '关于与更新'));
    const updRow = el('div', 'upd-row');
    const verLbl = el('span', 'stg-lbl', '');
    const checkBtn = el('button', null, '检查更新');
    checkBtn.addEventListener('click', function () { h.onCheckUpdate && h.onCheckUpdate(); });
    updRow.appendChild(verLbl);
    updRow.appendChild(checkBtn);
    secUpd.appendChild(updRow);
    const status = el('div', 'upd-status');
    secUpd.appendChild(status);
    const notesWrap = el('details', 'upd-notes');
    notesWrap.appendChild(el('summary', null, '更新说明'));
    const notesBody = el('div', 'upd-notes-body');
    notesWrap.appendChild(notesBody);
    secUpd.appendChild(notesWrap);
    const actions = el('div', 'upd-actions');
    const applyBtn = el('button', 'primary', '立即更新');
    applyBtn.addEventListener('click', function () { h.onApplyUpdate && h.onApplyUpdate(); });
    const pageBtn = el('button', null, '打开下载页');
    pageBtn.addEventListener('click', function () { h.onOpenUpdatePage && h.onOpenUpdatePage(); });
    actions.appendChild(applyBtn);
    actions.appendChild(pageBtn);
    secUpd.appendChild(actions);
    panel.appendChild(secUpd);
    container._updRefs = { verLbl, checkBtn, status, notesWrap, notesBody, applyBtn, pageBtn, actions };

    // 隐私页脚
    const ft = el('div', 'stg-ft');
    ft.textContent = '所有数据仅存于本机 .userdata/ 目录（已 gitignore）；API Key 与 Cookie 不会上传、不会打印到日志。';
    panel.appendChild(ft);

    container.appendChild(panel);
    paintUpdate(container, m.update);

    // 点遮罩空白处关闭（只绑一次监听；handler 存 container 上动态读取，避免闭包固化首次 h）
    container._stgHandlers = h;
    if (!container._overlayBound) {
      container._overlayBound = true;
      container.addEventListener('click', function (e) {
        if (e.target === container && container._stgHandlers && container._stgHandlers.onClose) container._stgHandlers.onClose();
      });
    }
  }

  // u = { current, state: idle|checking|latest|newer|downloading|installing|error|manual, latest, notes, percent, message, page }
  // 只改更新区节点，避免进度刷新重渲染整个面板打断手动 Key 输入
  function paintUpdate(container, u) {
    const r = container && container._updRefs;
    if (!r) return;
    const m = u || {};
    const st = m.state || 'idle';
    r.verLbl.textContent = '当前版本 ' + (m.current ? 'v' + m.current : '未知');
    const busy = st === 'checking' || st === 'downloading' || st === 'installing';
    r.checkBtn.disabled = busy;
    r.checkBtn.textContent = st === 'checking' ? '检查中…' : '检查更新';
    let txt = '';
    if (st === 'checking') txt = '检查中…';
    else if (st === 'latest') txt = '已是最新（v' + m.current + '）';
    else if (st === 'newer') txt = '发现新版 v' + m.latest;
    else if (st === 'downloading') txt = '下载中 ' + (m.percent || 0) + '%';
    else if (st === 'installing') txt = '安装中，完成后自动重启…';
    else if (st === 'error' || st === 'manual') txt = m.message || '';
    r.status.textContent = txt;
    r.status.className = 'upd-status' + (st === 'error' ? ' err' : '');
    r.status.style.display = txt ? '' : 'none';
    const showNotes = st === 'newer' && !!m.notes;
    r.notesWrap.style.display = showNotes ? '' : 'none';
    if (showNotes) r.notesBody.textContent = m.notes;
    r.applyBtn.style.display = st === 'newer' ? '' : 'none';
    r.pageBtn.style.display = st === 'manual' ? '' : 'none';
    r.actions.style.display = (st === 'newer' || st === 'manual') ? '' : 'none';
  }

  const api = { el, pillClass, pillText, sourceText, normalizeTheme, normalizeRtInterval, normalizeDailyGoal, wrThemeFor, render, paintUpdate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SettingsView = api;
})(typeof window !== 'undefined' ? window : globalThis);
