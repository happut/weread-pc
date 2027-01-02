// stats-view.js — 统计看板 DOM 渲染（只看视图模型，不发请求）
(function (root) {
  'use strict';

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  // 仅用于本模块生成的「数字+单位」串（无远端文本），把单位拆成小 span
  function elh(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function unitize(s) {
    return String(s).replace(/(\d+(?:\.\d+)?)(h|m|万字|亿字|字|天|本|条|%)/g, '$1<span class="u">$2</span>');
  }
  function card(title, sub) {
    const c = el('div', 'card');
    const h = el('div', 'card-h');
    h.appendChild(el('span', 'tick'));
    h.appendChild(document.createTextNode(title));
    if (sub) h.appendChild(el('span', 'sub', sub));
    c.appendChild(h);
    return c;
  }
  function kpi(v, u, k) {
    const b = el('div', 'kpi');
    b.appendChild(elh('div', 'v', unitize(v) + (u ? '<span class="u">' + u + '</span>' : '')));
    b.appendChild(el('div', 'k', k));
    return b;
  }
  // 封面：有图用 img（失败隐藏露出占位），无图用渐变占位 + 书名首字
  function coverEl(b, cls) {
    const wrap = el('div', cls);
    wrap.appendChild(el('span', 'cv-t', b.title || ''));
    if (b.cover) {
      const img = el('img', 'cv-img');
      img.src = b.cover; img.alt = ''; img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => { img.style.display = 'none'; });
      wrap.appendChild(img);
    }
    return wrap;
  }
  // 入场后把宽度/高度从 0 动画到目标值（dataset.v）
  function grow(rootSel, prop) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const nodes = document.querySelectorAll(rootSel);
      for (const f of nodes) f.style[prop] = f.dataset.v + '%';
    }));
  }
  function legend() {
    const lg = el('div', 'legend');
    lg.appendChild(el('span', null, '少'));
    for (let l = 0; l <= 4; l++) { const i = el('i'); i.style.background = 'var(--heat-' + l + ')'; lg.appendChild(i); }
    lg.appendChild(el('span', 'gap', '多'));
    return lg;
  }

  // ⓪ 维度分段（周/月/年）
  function dimSeg(vm, h) {
    const seg = el('div', 'dim-seg');
    for (const d of [['week', '周'], ['month', '月'], ['year', '年']]) {
      const b = el('button', vm.dim === d[0] ? 'on' : '', d[1]);
      b.addEventListener('click', () => h.onDim && h.onDim(d[0]));
      seg.appendChild(b);
    }
    return seg;
  }

  // ① 概览：两行 KPI（时长 / 读过读完），单位小字强调色
  function renderOverview(vm) {
    const m = vm.metric || {}, lbl = m.label || '';
    const c = card(lbl + '概览');
    const ov = el('div', 'overview');
    const g1 = el('div', 'ov-group');
    g1.appendChild(kpi(m.totalText || '0m', '', lbl + '总时长'));
    g1.appendChild(kpi(m.dayAvgText || '0m', '', '日均'));
    const cb = el('div', 'kpi');
    if (typeof m.compare === 'number') {
      const up = m.compare >= 0;
      cb.appendChild(elh('div', 'v', '<span class="cmp ' + (up ? 'up' : 'down') + '">' + (up ? '↑' : '↓') +
        Math.round(Math.abs(m.compare) * 100) + '<span class="pc">%</span></span>'));
    } else {
      cb.appendChild(el('div', 'v', '—'));
    }
    cb.appendChild(el('div', 'k', m.compareLabel || '环比'));
    g1.appendChild(cb);
    g1.appendChild(kpi(String(m.readDays || 0), '天', '阅读天数'));
    ov.appendChild(g1);
    const s = vm.share;
    if (s) {
      const g2 = el('div', 'ov-group');
      g2.appendChild(kpi(String(s.readCount || 0), '本', '读过'));
      g2.appendChild(kpi(String(s.finishCount || 0), '本', '读完'));
      g2.appendChild(kpi(s.wordText || '0', '', '阅读字数'));
      g2.appendChild(kpi(String(s.notesCount || 0), '条', '笔记'));
      ov.appendChild(g2);
      if (s.finishWordText && s.finishWordCount) c.appendChild(el('div', 'ov-foot', '读完字数 ' + s.finishWordText));
    }
    c.appendChild(ov);
    return c;
  }

  // ② 阅读节奏：热力条 + 轴 + 图例 + 柱状（同源 cells，随维度）
  function renderRhythm(vm) {
    const cells = vm.cells || [];
    const isYear = vm.dim === 'year', lbl = (vm.metric && vm.metric.label) || '';
    const c = card(isYear ? '最近一年阅读节奏 · 按月' : lbl + '阅读节奏 · 按天');
    c.classList.add('rhythm');
    if (!cells.length) { c.appendChild(el('div', 'stat-empty', '暂无数据')); return c; }
    const strip = el('div', 'heat-strip');
    cells.forEach((cell, idx) => {
      const i = el('i', cell.level ? ('lv' + cell.level) : '');
      if (cell.isCurrent) i.classList.add('cur');
      i.style.animationDelay = (idx * 0.018) + 's';
      i.title = cell.key + ' · ' + (isYear ? (cell.hours + ' 小时') : cell.text);
      strip.appendChild(i);
    });
    c.appendChild(strip);
    const axis = el('div', 'heat-axis');
    cells.forEach((cell, idx) => {
      const show = isYear || vm.dim === 'week' || cell.isCurrent || idx === 0 || (idx + 1) % 7 === 0;
      const txt = vm.dim === 'week' ? cell.label : (isYear ? cell.label : (cell.isCurrent ? '今' : cell.label));
      axis.appendChild(el('span', cell.isCurrent ? 'cur' : '', show ? txt : ''));
    });
    c.appendChild(axis);
    c.appendChild(legend());
    const max = Math.max.apply(null, cells.map(x => x.seconds).concat([1]));
    const dense = cells.length > 12;
    const bars = el('div', 'bars' + (dense ? ' dense' : ''));
    cells.forEach(cell => {
      const col = el('div', 'bcol' + (cell.isCurrent ? ' cur' : ''));
      const val = isYear ? (cell.hours + 'h') : cell.text;
      col.appendChild(el('div', 'bval', cell.seconds ? val : ''));
      const tr = el('div', 'btrack'), f = el('div', 'bfill');
      f.dataset.v = Math.max(cell.seconds > 0 ? 3 : 0, Math.round((cell.seconds || 0) / max * 100));
      tr.appendChild(f); col.appendChild(tr);
      const lab = vm.dim === 'week' ? cell.label : (isYear ? cell.label : (cell.isCurrent ? '今' : cell.label));
      col.appendChild(el('div', 'blab', (!dense || cell.isCurrent) ? lab : ''));
      col.title = cell.key + ' · ' + val;
      bars.appendChild(col);
    });
    c.appendChild(bars);
    grow('#stats .bfill', 'height');
    return c;
  }

  // ③ 阅读日历：近一年按天（GitHub 风格），数据来自本地累积逐日历史
  let calTip = null;
  function ensureTip() {
    if (!calTip) { calTip = el('div', 'cal-tip'); document.body.appendChild(calTip); }
    return calTip;
  }
  function renderCalendar(cal) {
    const c = card('阅读日历', '近一年 · 按天 · 阅读 ' + cal.readDays + ' 天 · 共 ' + cal.totalText);
    const bar = el('div', 'cal-bar');
    bar.appendChild(legend());
    c.appendChild(bar);
    const cw = el('div', 'cal-wrap');
    const wd = el('div', 'cal-weekdays');
    for (const t of ['一', '', '三', '', '五', '', '日']) wd.appendChild(el('span', null, t));
    cw.appendChild(wd);
    const main = el('div', 'cal-main');
    const months = el('div', 'cal-months');
    months.style.gridTemplateColumns = 'repeat(' + cal.weeks + ',12px)';
    for (const mo of cal.months) {
      const sp = el('span', null, mo.label);
      sp.style.gridColumn = String(mo.week + 1);
      months.appendChild(sp);
    }
    main.appendChild(months);
    const grid = el('div', 'cal-grid');
    grid.style.gridTemplateColumns = 'repeat(' + cal.weeks + ',12px)';
    cal.cells.forEach((cell, idx) => {
      const i = el('i', cell.level ? ('lv' + cell.level) : '');
      if (cell.future) i.classList.add('future');
      if (cell.isCurrent) i.classList.add('cur');
      i.dataset.key = cell.key;
      i.dataset.text = cell.future ? '' : cell.text;
      i.dataset.future = cell.future ? '1' : '';
      i.style.animationDelay = Math.min(idx * 0.004, 0.6) + 's';
      grid.appendChild(i);
    });
    main.appendChild(grid);
    cw.appendChild(main);
    c.appendChild(cw);
    c.appendChild(el('div', 'cal-note', '逐日数据自连接微信读书后随使用累积'));
    const tip = ensureTip();
    const WN = ['日', '一', '二', '三', '四', '五', '六'];
    grid.addEventListener('mouseover', (e) => {
      const t = e.target;
      if (!t.dataset || !t.dataset.key) return;
      const p = t.dataset.key.split('-').map(Number);
      const wn = WN[new Date(p[0], p[1] - 1, p[2]).getDay()];
      tip.innerHTML = '<b>' + t.dataset.key + '</b> 周' + wn + '<span>' +
        (t.dataset.future ? '未来' : (t.dataset.text || '0m')) + '</span>';
      tip.classList.add('show');
    });
    grid.addEventListener('mousemove', (e) => {
      tip.style.left = (e.clientX + 14) + 'px';
      tip.style.top = (e.clientY + 16) + 'px';
    });
    grid.addEventListener('mouseout', (e) => {
      if (e.target.dataset && e.target.dataset.key) tip.classList.remove('show');
    });
    return c;
  }

  // ④ 读得最久 TOP5（点击→详情）
  function renderTop(vm, onOpenBook) {
    const c = card('读得最久 TOP5', '点击查看详情');
    const top = vm.topBooks || [];
    if (!top.length) { c.appendChild(el('div', 'stat-empty', '暂无数据')); return c; }
    const max = top[0].hours || 1;
    top.forEach((b, idx) => {
      const row = el('div', 'top-row');
      row.appendChild(el('div', 'rank', String(idx + 1)));
      row.appendChild(coverEl(b, 'bk-cover'));
      const m = el('div', 'top-m');
      m.appendChild(el('div', 'top-t', b.title || '未知书名'));
      const bar = el('div', 'top-bar'), f = el('i');
      f.dataset.v = Math.max(4, Math.round((b.hours || 0) / max * 100));
      bar.appendChild(f); m.appendChild(bar);
      row.appendChild(m);
      row.appendChild(elh('div', 'top-h', unitize((b.hours || 0) + 'h')));
      if (onOpenBook && b.bookId) { row.style.cursor = 'pointer'; row.addEventListener('click', () => onOpenBook(b.bookId)); }
      c.appendChild(row);
    });
    grow('#stats .top-bar i', 'width');
    return c;
  }

  // ⑤ 阅读偏好
  function renderPref(vm) {
    const c = card('阅读偏好', '按时长占比');
    const pref = vm.preference || [];
    if (!pref.length) { c.appendChild(el('div', 'stat-empty', '暂无偏好数据')); return c; }
    const max = pref[0].seconds || 1;
    for (const p of pref) {
      const row = el('div', 'pref-row');
      row.appendChild(el('span', 'pref-name', p.category));
      const tr = el('div', 'pref-track'), f = el('i');
      f.dataset.v = Math.max(4, Math.round(p.seconds / max * 100));
      tr.appendChild(f); row.appendChild(tr);
      row.appendChild(el('span', 'pref-pct', p.percent + '%'));
      c.appendChild(row);
    }
    grow('#stats .pref-track i', 'width');
    return c;
  }

  // ⑥ 连续打卡 / 成就勋章
  function renderStreak(vm) {
    const s = vm.streak || {};
    const c = card('连续打卡');
    const hero = el('div', 'streak-hero');
    hero.appendChild(el('div', 'streak-flame', '🔥'));
    const hb = el('div');
    hb.appendChild(elh('div', 'n', unitize(String(s.current || 0) + '天')));
    hb.appendChild(el('div', 'lbl', '当前连续阅读'));
    hero.appendChild(hb);
    c.appendChild(hero);
    const sub = el('div', 'streak-sub');
    const mk = (n, label) => {
      const box = el('div', 's');
      box.appendChild(elh('b', null, unitize(String(n || 0) + '天')));
      box.appendChild(el('span', null, label));
      return box;
    };
    sub.appendChild(mk(s.longest, '历史最长'));
    sub.appendChild(mk(s.readDays, '有效阅读'));
    c.appendChild(sub);
    if (vm.medals && vm.medals.length) {
      c.appendChild(el('div', 'medals-lbl', '成就勋章'));
      const wrap = el('div', 'medals');
      for (const m of vm.medals) {
        const span = el('span', 'medal', m.title);
        if (m.count > 1) span.appendChild(el('span', 'ct', '×' + m.count));
        wrap.appendChild(span);
      }
      c.appendChild(wrap);
    }
    return c;
  }

  // ⑦ 年度读完书单：年份 pill 切换 + 封面网格（点击→详情）
  function renderYearBooks(vm, h) {
    const years = vm.yearBookYears || [];
    if (!years.length) return null;
    const yb = vm.yearBooks || { year: years[0], loading: true, books: [] };
    const c = card('年度读完书单');
    const head = el('div', 'yb-head');
    const pills = el('div', 'yb-pills');
    for (const y of years) {
      const b = el('button', 'yb-pill' + (Number(y) === Number(yb.year) ? ' on' : ''), y + ' 年');
      b.addEventListener('click', () => h.onYearChange && h.onYearChange(Number(y)));
      pills.appendChild(b);
    }
    head.appendChild(pills);
    if (yb && !yb.loading && !yb.error) {
      head.appendChild(el('span', 'yb-sum', '读完 ' + (yb.total || 0) + ' 本' +
        (yb.wordText && yb.wordText !== '0' ? ' · ' + yb.wordText : '')));
    }
    c.appendChild(head);
    if (!yb || yb.loading) { c.appendChild(el('div', 'stat-empty', '加载中…')); return c; }
    if (yb.error) {
      const box = el('div', 'stat-empty', '加载失败：' + yb.error);
      const retry = el('button', 'primary', '重试');
      retry.addEventListener('click', () => h.onYearChange && h.onYearChange(Number(yb.year)));
      box.appendChild(retry); c.appendChild(box); return c;
    }
    if (!(yb.books || []).length) { c.appendChild(el('div', 'stat-empty', '该年暂无读完记录')); return c; }
    const grid = el('div', 'yb-grid');
    for (const b of yb.books) {
      const bk = el('div', 'yb-book');
      bk.appendChild(coverEl(b, 'yb-cover'));
      bk.appendChild(el('div', 'yb-t', b.title || '未知书名'));
      if (b.author) bk.appendChild(el('div', 'yb-a', b.author));
      if (h.onOpenBook && b.bookId) { bk.style.cursor = 'pointer'; bk.addEventListener('click', () => h.onOpenBook(b.bookId)); }
      grid.appendChild(bk);
    }
    c.appendChild(grid);
    if (yb.total > yb.books.length) c.appendChild(el('div', 'stat-sub', '共读完 ' + yb.total + ' 本，列出 ' + yb.books.length + ' 本'));
    return c;
  }

  // 主入口
  function render(container, vm, handlers) {
    container.textContent = '';
    const h = handlers || {};
    if (!vm || !vm.connected) {
      const box = el('div', 'stat-empty');
      box.appendChild(el('div', null, '未连接微信读书，无法获取完整统计'));
      const b = el('button', 'primary', '去设置连接');
      b.addEventListener('click', () => h.onSettings && h.onSettings());
      box.appendChild(b);
      container.appendChild(box);
      if (vm && (vm.preference || []).length) container.appendChild(renderPref(vm));   // 退化仍可用
      if (vm && (vm.topBooks || []).length) container.appendChild(renderTop(vm, h.onOpenBook));
      return;
    }
    const top = el('div', 'page-top');
    const tm = el('div', 'page-top-m');
    tm.appendChild(el('div', 'page-title', '阅读统计'));
    tm.appendChild(el('div', 'page-sub', vm.fetchedAt
      ? '数据来源：微信读书 · 更新于 ' + new Date(vm.fetchedAt).toLocaleString()
      : '数据来源：微信读书'));
    top.appendChild(tm);
    top.appendChild(dimSeg(vm, h));
    container.appendChild(top);
    container.appendChild(renderOverview(vm));
    container.appendChild(renderRhythm(vm));
    if (vm.yearCalendar) container.appendChild(renderCalendar(vm.yearCalendar));
    const cols = el('div', 'cols'), left = el('div', 'col'), right = el('div', 'col');
    left.appendChild(renderTop(vm, h.onOpenBook));
    left.appendChild(renderPref(vm));
    right.appendChild(renderStreak(vm));
    const yb = renderYearBooks(vm, h);
    if (yb) right.appendChild(yb);
    cols.appendChild(left); cols.appendChild(right);
    container.appendChild(cols);
  }

  const api = { el, render, unitize, renderOverview, renderRhythm, renderCalendar, renderTop, renderPref, renderStreak, renderYearBooks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StatsView = api;
})(typeof window !== 'undefined' ? window : globalThis);