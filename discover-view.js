// discover-view.js — 「发现」页 DOM 渲染（搜索 / 为你推荐 / 朋友在读）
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
  function toVM(book) {
    const D = root.DiscoverData;
    return (D && D.shelfLikeVM) ? D.shelfLikeVM(book) : book;
  }

  function bookRow(book, h, opts) {
    const o = opts || {};
    const row = el('div', 'dc-row');
    if (book.cover) { const img = el('img', 'dc-cover'); img.src = book.cover; img.alt = book.title || ''; row.appendChild(img); }
    const m = el('div', 'dc-m');
    const ti = el('div', 'dc-ti');
    ti.appendChild(el('span', 'dc-title', book.title || '未知书名'));
    if (book.soldout) ti.appendChild(el('span', 'dc-tag', '已下架'));
    m.appendChild(ti);
    if (book.author) m.appendChild(el('div', 'dc-au', book.author));
    const meta = [];
    const D = root.DiscoverData;
    const rt = (D && D.ratingText) ? D.ratingText(book) : '';
    if (rt) meta.push(rt);
    if (book.ratingCount) meta.push(book.ratingCount + ' 人评');
    if (book.readingCount) meta.push(book.readingCount + ' 人在读');
    if (book.category) meta.push(book.category);
    if (book.publisher) meta.push(book.publisher);
    if (meta.length) m.appendChild(el('div', 'dc-meta', meta.join(' · ')));
    if (o.intro && book.intro) m.appendChild(el('div', 'dc-intro', book.intro));
    if (o.users && o.users.length) {
      const names = o.users.map(u => u.name).filter(Boolean);
      const shown = names.slice(0, 3).join('、') + (names.length > 3 ? ' 等' : '');
      m.appendChild(el('div', 'dc-friends', shown + ' 在读' + (o.date ? ' · ' + o.date : '')));
    }
    row.appendChild(m);
    row.addEventListener('click', () => h.onOpenBook && h.onOpenBook(toVM(book)));
    return row;
  }

  function renderSearch(rootEl, q, draft, h) {
    const card = el('div', 'stat-card dc-search-card');
    const form = el('form', 'dc-search');
    const input = el('input', 'dc-search-input');
    input.type = 'text';
    input.placeholder = '搜索书名、作者…';
    input.autocomplete = 'off';
    input.value = draft.keyword != null ? draft.keyword : (q.keyword || '');
    const sel = el('select', 'dc-scope');
    const scopes = [['10', '电子书'], ['0', '全部'], ['14', '听书'], ['6', '作者'], ['13', '书单'], ['16', '网文']];
    const curScope = String(draft.scope != null ? draft.scope : (q.scope != null ? q.scope : 10));
    for (const sc of scopes) {
      const opt = el('option', null, sc[1]);
      opt.value = sc[0];
      if (curScope === sc[0]) opt.selected = true;
      sel.appendChild(opt);
    }
    const sub = el('button', 'primary', q.loading ? '搜索中…' : '搜索');
    sub.type = 'submit';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const kw = String(input.value || '').trim();
      if (!kw) return;
      h.onSearch && h.onSearch(kw, Number(sel.value));
    });
    form.appendChild(input);
    form.appendChild(sel);
    form.appendChild(sub);
    card.appendChild(form);
    rootEl.appendChild(card);

    if (q.loading) { rootEl.appendChild(el('div', 'stat-empty', '搜索中…')); return; }
    if (q.error && !(q.groups || []).length) {
      const box = el('div', 'stat-empty', '搜索失败：' + q.error);
      box.appendChild(btn('重试', '', () => h.onSearch && h.onSearch(q.keyword, q.scope)));
      rootEl.appendChild(box);
      return;
    }
    if (!q.searched) return;
    const groups = q.groups || [];
    if (!groups.length) {
      rootEl.appendChild(el('div', 'stat-empty', '没有找到与“' + (q.keyword || '') + '”相关的结果，换个关键词试试'));
      return;
    }
    for (const g of groups) {
      const books = g.books || [];
      const wrap = el('div', 'stat-card');
      const head = el('div', 'stat-h');
      const cnt = g.scopeCount > books.length ? (books.length + ' 本（约 ' + g.scopeCount + ' 条）') : (books.length + ' 本');
      head.textContent = (g.title || '结果') + ' · ' + cnt;
      wrap.appendChild(head);
      for (const b of books) wrap.appendChild(bookRow(b, h, { intro: true }));
      rootEl.appendChild(wrap);
    }
    if (q.error) rootEl.appendChild(el('div', 'dc-empty', '加载失败：' + q.error));
    const foot = el('div', 'note-foot');
    if (q.hasMore) foot.appendChild(btn(q.loadingMore ? '加载中…' : '加载更多', '', h.onSearchMore, q.loadingMore));
    else foot.appendChild(el('span', 'note-end', '已展示全部搜索结果'));
    rootEl.appendChild(foot);
  }

  function sectionHead(title, actions) {
    const head = el('div', 'dc-sec-h');
    head.appendChild(el('div', 'stat-h', title));
    if (actions && actions.length) {
      const box = el('div', 'dc-sec-actions');
      for (const a of actions) box.appendChild(a);
      head.appendChild(box);
    }
    return head;
  }

  function renderRecommend(rootEl, rec, h) {
    const card = el('div', 'stat-card');
    card.appendChild(sectionHead('为你推荐', [btn(rec.loading ? '加载中…' : '换一批', 'dc-mini', h.onRefreshRecommend, rec.loading)]));
    if (rec.error && !(rec.books || []).length) {
      const box = el('div', 'dc-empty', '加载失败：' + rec.error);
      box.appendChild(btn('重试', 'primary', h.onRefreshRecommend));
      card.appendChild(box);
      rootEl.appendChild(card);
      return;
    }
    if (rec.loading && !(rec.books || []).length) { card.appendChild(el('div', 'dc-empty', '加载中…')); rootEl.appendChild(card); return; }
    const books = rec.books || [];
    if (!books.length) { card.appendChild(el('div', 'dc-empty', '暂无推荐')); rootEl.appendChild(card); return; }
    for (const b of books) card.appendChild(bookRow(b, h, { intro: true }));
    if (rec.error) card.appendChild(el('div', 'dc-empty', '刷新失败：' + rec.error));
    rootEl.appendChild(card);
  }

  function renderFriends(rootEl, fr, h) {
    const card = el('div', 'stat-card');
    const actions = [];
    if ((fr.items || []).length) actions.push(btn(fr.loading ? '刷新中…' : '刷新', 'dc-mini', h.onRefreshFriends, fr.loading));
    card.appendChild(sectionHead('朋友在读', actions));
    if (fr.loading && !(fr.items || []).length) { card.appendChild(el('div', 'dc-empty', '加载中…')); rootEl.appendChild(card); return; }
    if (fr.error && !(fr.items || []).length) {
      const box = el('div', 'dc-empty', '加载失败：' + fr.error);
      box.appendChild(btn('重试', 'primary', h.onRefreshFriends));
      card.appendChild(box);
      rootEl.appendChild(card);
      return;
    }
    const items = fr.items || [];
    if (!items.length) { card.appendChild(el('div', 'dc-empty', '暂时没有可见的好友在读动态')); rootEl.appendChild(card); return; }
    for (const it of items) card.appendChild(bookRow(it, h, { users: it.users, date: it.date }));
    if (fr.error) card.appendChild(el('div', 'dc-empty', '刷新失败：' + fr.error));
    if (fr.hasMore) {
      const foot = el('div', 'note-foot');
      foot.appendChild(btn(fr.loadingMore ? '加载中…' : '加载更多', '', h.onLoadMoreFriends, fr.loadingMore));
      card.appendChild(foot);
    }
    rootEl.appendChild(card);
  }

  // state: { connected, search:{keyword,scope,loading,loadingMore,error,groups,hasMore,lastIdx,searched},
  //          searchDraft:{keyword,scope},
  //          recommend:{loading,error,books,maxIdx,loaded},
  //          friends:{loading,error,items,hasMore,nextMaxIdx,loaded,loadingMore} }
  // handlers: { onSettings, onSearch, onSearchMore, onRefreshRecommend, onRefreshFriends, onLoadMoreFriends, onOpenBook }
  function render(container, state, handlers) {
    const s = state || {};
    const h = handlers || {};
    container.textContent = '';
    const page = el('div', 'page-wrap');
    const top = el('div', 'page-top');
    const m = el('div', 'page-top-m');
    m.appendChild(el('div', 'page-title', '发现'));
    m.appendChild(el('div', 'page-sub', '搜索 · 推荐 · 好友在读'));
    top.appendChild(m);
    page.appendChild(top);
    if (!s.connected) {
      const box = el('div', 'stat-empty', '未连接微信读书，无法加载发现内容');
      box.appendChild(btn('去设置连接', 'primary', h.onSettings));
      page.appendChild(box);
      container.appendChild(page);
      return;
    }
    renderSearch(page, s.search || {}, s.searchDraft || {}, h);
    renderRecommend(page, s.recommend || {}, h);
    renderFriends(page, s.friends || {}, h);
    container.appendChild(page);
  }

  const api = { render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DiscoverView = api;
})(typeof window !== 'undefined' ? window : globalThis);
