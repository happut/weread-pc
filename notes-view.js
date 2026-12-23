// notes-view.js — 「我的笔记」页 DOM 渲染（只看状态/视图模型，不发请求）
(function (root) {
  'use strict';

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function btn(label, cls, fn, disabled) {
    const b = el('button', cls || null, label);
    if (disabled) b.disabled = true;
    b.addEventListener('click', (e) => { e.preventDefault(); if (!b.disabled && fn) fn(); });
    return b;
  }
  function linkedMark(m, r) {
    if (r.range && m.range && r.range === m.range) return true;
    if (r.abstract && m.markText && r.abstract === m.markText) return true;
    return false;
  }

  function renderList(rootEl, ov, h) {
    const sub = (!ov.loading && !ov.error)
      ? ('共 ' + (ov.totalBookCount || 0) + ' 本书有笔记 · ' + (ov.totalNoteCount || 0) + ' 条笔记')
      : '';
    const top = el('div', 'page-top');
    const m = el('div', 'page-top-m');
    m.appendChild(el('div', 'page-title', '我的笔记'));
    if (sub) m.appendChild(el('div', 'page-sub', sub));
    top.appendChild(m);
    const acts = el('div', 'page-actions');
    acts.appendChild(btn(ov.loading ? '刷新中…' : '刷新', '', h.onRefresh, ov.loading));
    top.appendChild(acts);
    rootEl.appendChild(top);
    if (ov.notice) rootEl.appendChild(el('div', 'page-notice', ov.notice));
    if (ov.loading) { rootEl.appendChild(el('div', 'stat-empty', '加载中…')); return; }
    if (ov.error) {
      const box = el('div', 'stat-empty', '加载失败：' + ov.error);
      box.appendChild(btn('重试', 'primary', h.onRefresh));
      rootEl.appendChild(box);
      return;
    }
    const books = ov.books || [];
    if (!books.length) { rootEl.appendChild(el('div', 'stat-empty', '还没有任何笔记')); return; }
    const list = el('div', 'note-list');
    for (const b of books) {
      const row = el('div', 'note-row');
      if (b.cover) { const img = el('img', 'note-cover'); img.src = b.cover; img.alt = b.title || ''; row.appendChild(img); }
      const info = el('div', 'note-m');
      info.appendChild(el('div', 'note-ti', b.title || '未知书名'));
      if (b.author) info.appendChild(el('div', 'note-au', b.author));
      info.appendChild(el('div', 'note-cnt', b.countsText || ''));
      row.appendChild(info);
      if (b.readingProgress > 0) row.appendChild(el('div', 'note-prog', b.readingProgress + '%'));
      row.addEventListener('click', () => h.onOpenBook && h.onOpenBook(b));
      list.appendChild(row);
    }
    rootEl.appendChild(list);
    const foot = el('div', 'note-foot');
    if (ov.hasMore) foot.appendChild(btn(ov.loadingMore ? '加载中…' : '加载更多', '', h.onLoadMore, ov.loadingMore));
    else foot.appendChild(el('span', 'note-end', '已全部加载（共 ' + books.length + ' 本）'));
    rootEl.appendChild(foot);
  }

  function thoughtBlock(r) {
    const box = el('div', 'nt-thought');
    if (r.content) box.appendChild(el('div', 'nt-content', r.content));
    const meta = el('div', 'nt-meta');
    if (r.star) meta.appendChild(el('span', 'nt-stars', '★★★★★'.slice(0, r.star) + '☆☆☆☆☆'.slice(0, 5 - r.star)));
    if (r.date) meta.appendChild(el('span', null, r.date));
    if (meta.childNodes.length) box.appendChild(meta);
    return box;
  }

  function renderSection(title, marks, reviews) {
    const sec = el('div', 'note-sec');
    sec.appendChild(el('div', 'stat-h', title || '未命名章节'));
    const used = {};
    for (const m of (marks || [])) {
      const item = el('div', 'nt-mark');
      item.appendChild(el('div', 'nt-quote', m.markText || ''));
      let linked = false;
      for (let i = 0; i < (reviews || []).length; i++) {
        if (used[i] || !linkedMark(m, reviews[i])) continue;
        used[i] = true;
        linked = true;
        item.appendChild(thoughtBlock(reviews[i]));
      }
      if (!linked && m.date) item.appendChild(el('div', 'nt-date', m.date));
      sec.appendChild(item);
    }
    (reviews || []).forEach((r, i) => {
      if (used[i]) return;
      const item = el('div', 'nt-mark');
      if (r.abstract) item.appendChild(el('div', 'nt-quote', r.abstract));
      item.appendChild(thoughtBlock(r));
      sec.appendChild(item);
    });
    return sec;
  }

  function renderDetail(rootEl, d, h) {
    const vm = d.vm;
    const top = el('div', 'page-top');
    top.appendChild(btn('← 返回列表', 'notes-back', h.onBack));
    const m = el('div', 'page-top-m');
    m.appendChild(el('div', 'page-title', vm ? (vm.title || '未知书名') : '笔记详情'));
    if (vm && vm.author) m.appendChild(el('div', 'page-sub', vm.author));
    top.appendChild(m);
    const acts = el('div', 'page-actions');
    if (vm) acts.appendChild(btn(d.exporting ? '导出中…' : '导出 Markdown', 'primary', h.onExport, d.exporting));
    top.appendChild(acts);
    rootEl.appendChild(top);
    if (d.notice) rootEl.appendChild(el('div', 'page-notice', d.notice));
    if (d.loading) { rootEl.appendChild(el('div', 'stat-empty', '加载中…')); return; }
    if (d.error) {
      const box = el('div', 'stat-empty', '加载失败：' + d.error);
      box.appendChild(btn('返回列表', 'primary', h.onBack));
      rootEl.appendChild(box);
      return;
    }
    if (!vm) { rootEl.appendChild(el('div', 'stat-empty', '暂无笔记内容')); return; }
    const bk = el('div', 'note-book');
    if (vm.cover) { const img = el('img', 'note-cover'); img.src = vm.cover; img.alt = vm.title || ''; bk.appendChild(img); }
    const bm = el('div', 'note-m');
    bm.appendChild(el('div', 'note-ti', vm.title || '未知书名'));
    if (vm.author) bm.appendChild(el('div', 'note-au', vm.author));
    const c = vm.counts || {};
    bm.appendChild(el('div', 'note-cnt', '共 ' + (c.totalNotes || 0) + ' 条 · 想法 ' + (c.reviewCount || 0) + ' · 划线 ' + (c.noteCount || 0) + ' · 书签 ' + (c.bookmarkCount || 0)));
    if (c.bookmarkCount > 0) bm.appendChild(el('div', 'note-hint', '书签 ' + c.bookmarkCount + ' 个：接口仅提供数量，不含内容'));
    bk.appendChild(bm);
    rootEl.appendChild(bk);
    const hasAny = (vm.sections && vm.sections.length) || (vm.bookReviews && vm.bookReviews.length);
    if (!hasAny) { rootEl.appendChild(el('div', 'stat-empty', '这本书还没有可导出的笔记内容')); return; }
    for (const sec of (vm.sections || [])) rootEl.appendChild(renderSection(sec.title, sec.marks, sec.reviews));
    if ((vm.bookReviews || []).length) rootEl.appendChild(renderSection('整本书评 / 其他想法', [], vm.bookReviews));
  }

  // state: { connected, overview: {loading,error,books,totalBookCount,totalNoteCount,hasMore,loadingMore,notice},
  //          detail: null | {loading,error,vm,notice,exporting} }
  // handlers: { onSettings, onRefresh, onLoadMore, onOpenBook, onBack, onExport }
  function render(container, state, handlers) {
    const s = state || {};
    const h = handlers || {};
    container.textContent = '';
    const page = el('div', 'page-wrap');
    if (!s.connected) {
      const top = el('div', 'page-top');
      const m = el('div', 'page-top-m');
      m.appendChild(el('div', 'page-title', '我的笔记'));
      top.appendChild(m);
      page.appendChild(top);
      const box = el('div', 'stat-empty', '未连接微信读书，无法读取笔记');
      box.appendChild(btn('去设置连接', 'primary', h.onSettings));
      page.appendChild(box);
      container.appendChild(page);
      return;
    }
    if (s.detail) renderDetail(page, s.detail, h);
    else renderList(page, s.overview || {}, h);
    container.appendChild(page);
  }

  const api = { render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NotesView = api;
})(typeof window !== 'undefined' ? window : globalThis);
