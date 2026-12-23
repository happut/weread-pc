// detail-view.js — 书籍详情侧栏渲染（概览 / 书评 / 统计 / 热门划线 / 相似 五 Tab）
// 浏览器：挂 window.DetailView；node：module.exports（仅 stars 可测）。不发请求，只消费视图模型。
(function (root) {
  'use strict';

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  // star 已在 buildDetailViewModel 里归一为 1~5 整数
  function stars(n) {
    const full = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
    return '★★★★★'.slice(0, full) + '☆☆☆☆☆'.slice(0, 5 - full);
  }
  function fmtDate(ts) {
    return (root.BookDetailData && root.BookDetailData.formatDate) ? root.BookDetailData.formatDate(ts) : '';
  }

  function paneOverview(vm) {
    const p = el('div');
    if (vm.intro) p.appendChild(el('div', 'intro', vm.intro));
    (vm.metaRows || []).forEach(function (r) {
      const row = el('div', 'meta-row');
      row.appendChild(el('div', 'k', r.k));
      row.appendChild(el('div', 'v', r.v));
      p.appendChild(row);
    });
    if (!vm.intro && !(vm.metaRows || []).length) p.appendChild(el('div', 'dt-empty', '暂无更多元信息'));
    return p;
  }

  function reviewBlock(r) {
    const b = el('div', 'review');
    const who = el('div', 'who');
    who.textContent = (r.authorName || '匿名') + (r.star ? ' · ' + stars(r.star) : '') + (r.date ? ' · ' + r.date : '');
    b.appendChild(who);
    b.appendChild(el('div', 'txt', r.content || ''));
    return b;
  }

  function paneReviews(vm) {
    const p = el('div');
    if (vm.recommendPercent) p.appendChild(el('div', 'stat-h', '推荐率 ' + vm.recommendPercent + '%'));
    const mine = vm.myReviews || [];
    if (mine.length) {
      p.appendChild(el('div', 'stat-h', '我的书评'));
      mine.forEach(function (r) {
        p.appendChild(reviewBlock({ authorName: r.authorName || '我', star: r.star, content: r.content, date: fmtDate(r.createTime) }));
      });
    }
    const comm = vm.communityReviews || [];
    if (comm.length) {
      p.appendChild(el('div', 'stat-h', '社区点评 · ' + comm.length));
      comm.forEach(function (r) { p.appendChild(reviewBlock(r)); });
    }
    if (!mine.length && !comm.length) p.appendChild(el('div', 'dt-empty', '暂无书评'));
    return p;
  }

  // 统计 Tab：优先 /book/readinfo 的阅读档案；无档案时退回 getprogress 的旧四行
  function paneStats(vm) {
    const p = el('div');
    const row = function (k, v, sub) {
      if (v == null || v === '') return;
      const d = el('div', 'meta-row');
      d.appendChild(el('div', 'k', k));
      const val = el('div', 'v', String(v));
      if (sub) val.appendChild(el('small', 'dt-sub-v', sub));
      d.appendChild(val);
      p.appendChild(d);
    };
    const rs = vm.readStats;
    const s = vm.bookStats || {};
    if (rs && rs.hasDetail) {
      if (rs.progress != null) row('已读', rs.progress + '%');
      row('本书时长', rs.totalText);
      row('阅读天数', rs.readDays + ' 天');
      if (rs.dayAvgText) row('日均', rs.dayAvgText);
      if (rs.continueDays > 0) row('最长连续', rs.continueDays + ' 天', rs.continueRange);
      if (rs.beginDate) row('开始阅读', rs.beginDate);
      if (rs.lastDate) row('最近阅读', rs.lastDate);
      if (rs.finishDate) row('读完时间', rs.finishDate);
      if (rs.finishedIndex > 0) {
        row('读完序号', '第 ' + rs.finishedIndex + ' 本', rs.finishedCount ? ('累计读完 ' + rs.finishedCount + ' 本') : '');
      }
      if (rs.longestDate) row('单日最久', rs.longestDate, rs.longestText);
    } else {
      if (rs && rs.progress != null) row('已读', rs.progress + '%');
      else row('已读', (s.progress || 0) + '%');
      row('本书时长', (s.hours || 0) + ' 小时');
      row('最近阅读', s.lastRead || '');
      if (s.finishTime) row('读完时间', s.finishTime);
      if (rs && !rs.hasDetail) {
        p.appendChild(el('div', 'dt-hint', '官方未提供该书的逐日阅读明细'));
      }
    }
    if (rs && rs.notes) {
      const n = rs.notes;
      const total = n.noteCount || (n.reviewCount + n.underlineCount + n.markCount);
      if (total > 0 || n.reviewCount || n.underlineCount || n.markCount) {
        row('笔记', '共 ' + total + ' 条', '想法 ' + n.reviewCount + ' · 划线 ' + n.underlineCount + ' · 书签 ' + n.markCount);
      }
    }
    if (rs && rs.hasDetail && rs.cells && rs.cells.length) {
      p.appendChild(el('div', 'dt-hint', '近期逐日阅读（' + rs.cells.length + ' 天）'));
      const bars = el('div', 'dt-bars');
      for (const c of rs.cells) {
        const col = el('div', 'dt-bar' + (c.seconds > 0 ? '' : ' zero'));
        col.title = c.date + ' · ' + c.text;
        const fill = el('i');
        fill.style.height = Math.max(2, c.pct) + '%';
        col.appendChild(fill);
        bars.appendChild(col);
      }
      p.appendChild(bars);
      const range = el('div', 'dt-bars-range');
      range.appendChild(el('span', null, rs.cells[0].date));
      range.appendChild(el('span', null, rs.cells[rs.cells.length - 1].date));
      p.appendChild(range);
    }
    return p;
  }

  // 热门划线 Tab：章节筛选 chips + 按章节分组的热门划线
  function paneHotMarks(vm, h) {
    const p = el('div');
    const hot = vm.hotMarks;
    if (!hot) { p.appendChild(el('div', 'dt-empty', '暂无热门划线')); return p; }
    const cur = Number(hot.chapterUid) || 0;
    if (hot.chapters && hot.chapters.length) {
      const chips = el('div', 'hm-chips');
      const mkChip = function (uid, title) {
        const b = el('button', 'hm-chip' + (cur === uid ? ' on' : ''), title);
        b.addEventListener('click', function () {
          if (cur === uid) return;
          h.onHotChapter && h.onHotChapter(uid);
        });
        chips.appendChild(b);
      };
      mkChip(0, '全部');
      hot.chapters.forEach(function (c) { mkChip(c.chapterUid, c.title || ('第 ' + (c.chapterIdx + 1) + ' 章')); });
      p.appendChild(chips);
    }
    if (!hot.groups || !hot.groups.length) { p.appendChild(el('div', 'dt-empty', '这里还没有热门划线')); return p; }
    let shownCount = 0;
    hot.groups.forEach(function (g) { shownCount += (g.items || []).length; });
    p.appendChild(el('div', 'dt-hint', '展示划线人数最高的 ' + shownCount + ' 条'));
    hot.groups.forEach(function (g) {
      const sec = el('div', 'hm-group');
      sec.appendChild(el('div', 'stat-h', g.title || '未命名章节'));
      g.items.forEach(function (it) {
        const item = el('div', 'hm-item');
        item.appendChild(el('div', 'hm-text', '“' + it.markText + '”'));
        item.appendChild(el('div', 'hm-count', it.totalCount + ' 人划线'));
        sec.appendChild(item);
      });
      p.appendChild(sec);
    });
    return p;
  }

  // 相似 Tab：按需加载（首次展示该 Tab 时由 controller 触发），可换一批
  function paneSimilar(vm, h) {
    const p = el('div');
    const sim = vm.similar || { status: 'idle' };
    if (sim.status === 'idle' || sim.status === 'loading') {
      p.appendChild(el('div', 'dt-empty', sim.status === 'loading' ? '相似书籍加载中…' : '点击「相似」加载相似推荐'));
      return p;
    }
    if (sim.status === 'error') {
      p.appendChild(el('div', 'dt-empty', '加载失败：' + (sim.error || '网络异常')));
      const retry = el('button', 'primary dt-more', '重试');
      retry.addEventListener('click', function () { h.onLoadSimilarMore && h.onLoadSimilarMore(true); });
      p.appendChild(retry);
      return p;
    }
    const books = sim.books || [];
    if (!books.length) { p.appendChild(el('div', 'dt-empty', '暂无相似书籍')); return p; }
    books.forEach(function (b) {
      const row = el('div', 'sim-row');
      if (b.cover) { const img = el('img'); img.src = b.cover; img.alt = b.title || ''; row.appendChild(img); }
      const m = el('div', 'm');
      m.appendChild(el('div', 'ti', b.title || '未知书名'));
      if (b.author) m.appendChild(el('div', 'au', b.author));
      row.appendChild(m);
      row.addEventListener('click', function () { h.onOpenSimilarBook && h.onOpenSimilarBook(String(b.bookId)); });
      p.appendChild(row);
    });
    if (sim.loadingMore) {
      p.appendChild(el('div', 'dt-empty', '加载中…'));
    } else if (sim.hasMore) {
      const more = el('button', 'dt-more', '换一批');
      more.addEventListener('click', function () { h.onLoadSimilarMore && h.onLoadSimilarMore(false); });
      p.appendChild(more);
    } else {
      p.appendChild(el('div', 'dt-hint', '没有更多相似书籍了'));
    }
    return p;
  }

  // 主入口：container = #detail；vm = buildDetailViewModel 产出（附 similar 态）；
  // handlers = { onClose, onRead, initialTab, onTab, onHotChapter, onLoadSimilarMore, onOpenSimilarBook }
  function render(container, vm, handlers) {
    container.textContent = '';
    const h = handlers || {};
    const v = vm || {};

    const head = el('div', 'dt-head');
    if (v.cover) { const img = el('img'); img.src = v.cover; img.alt = v.title || ''; head.appendChild(img); }
    const m = el('div', 'm');
    m.appendChild(el('div', 'ti', v.title || '未知书名'));
    if (v.author) m.appendChild(el('div', 'au', v.author));
    if (v.rating) m.appendChild(el('div', 'ra', (v.rating / 10).toFixed(1) + ' 分' + (v.ratingCount ? ' · ' + v.ratingCount + '人评' : '')));
    head.appendChild(m);
    // 关闭按钮放在头部行末（书名右侧），常驻可见，不用绝对定位压标题
    const close = el('button', 'dt-close', '✕');
    close.title = '关闭（Esc）';
    close.addEventListener('click', function () { h.onClose && h.onClose(); });
    head.appendChild(close);
    container.appendChild(head);

    const readBtn = el('button', 'primary dt-read', '开始阅读');
    readBtn.addEventListener('click', function () { h.onRead && h.onRead(v); });
    container.appendChild(readBtn);

    const tabs = el('div', 'dt-tabs');
    const body = el('div', 'dt-body');
    const defs = [
      ['overview', '概览', paneOverview],
      ['reviews', '书评', paneReviews],
      ['stats', '统计', paneStats],
      ['hotmarks', '热门划线', paneHotMarks],
      ['similar', '相似', paneSimilar]
    ];
    var initIdx = 0;
    for (var i = 0; i < defs.length; i++) { if (defs[i][0] === h.initialTab) { initIdx = i; break; } }
    defs.forEach(function (d, i) {
      const b = el('button', i === initIdx ? 'active' : null, d[1]);
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(tabs.children, function (c) { c.classList.remove('active'); });
        b.classList.add('active');
        body.textContent = '';
        body.appendChild(d[2](v, h));
        h.onTab && h.onTab(d[0]);
      });
      tabs.appendChild(b);
    });
    container.appendChild(tabs);
    body.appendChild(defs[initIdx][2](v, h));
    container.appendChild(body);
  }

  const api = { el, stars, render, paneStats, paneHotMarks, paneSimilar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DetailView = api;
})(typeof window !== 'undefined' ? window : globalThis);
