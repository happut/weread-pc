// discover-data.js — 纯函数：「发现」页上下文构造、分页合并、书籍行模型
(function (root) {
  'use strict';

  function formatDate(ts) {
    const n = Number(ts) || 0; if (!n) return '';
    const d = new Date(n > 1e12 ? n : n * 1000);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // context 是触发本次调用的用户问题描述，不是关键词；单轮场景直接由界面意图生成
  function contextForSearch(keyword) { return '帮我搜索：' + String(keyword || '').trim(); }
  function contextForRecommend() { return '为我推荐好书'; }
  function contextForSimilar(title) { return '为《' + String(title || '').trim() + '》推荐相似书籍'; }

  // 朋友在读：补上本地日期字段
  function decorateFriends(res) {
    const r = res || {};
    return {
      synckey: Number(r.synckey) || 0,
      hasMore: !!r.hasMore,
      nextMaxIdx: Number(r.nextMaxIdx) || 0,
      items: (Array.isArray(r.items) ? r.items : []).map(it => Object.assign({}, it, { date: formatDate(it.updateTime) }))
    };
  }

  function ratingText(b) {
    const r = Number(b && b.rating) || 0;
    if (r <= 0) return '';
    return (r / 10).toFixed(1) + (b.ratingTitle ? ' · ' + b.ratingTitle : '');
  }

  function readerUrlOf(x) {
    const deep = String((x && x.deepLink) || '');
    const v = (deep.match(/[?&]v=([^&]+)/) || [])[1] || '';
    if (v) return 'https://weread.qq.com/web/reader/' + v;
    const link = String((x && x.readerLink) || '');
    if (/^https:\/\//.test(link)) return link;
    return '';
  }

  // 发现/搜索/推荐的条目 → 可直接喂给 openBook 的书架 book VM
  function shelfLikeVM(b) {
    const x = b || {};
    return {
      bookId: String(x.bookId || ''), title: x.title || '', author: x.author || '', cover: x.cover || '',
      category: x.category || '', progress: 0, finished: false, readingTime: 0,
      deepLink: x.deepLink || '', readerUrl: readerUrlOf(x)
    };
  }

  // 分页结果按 bookId 去重追加（搜索是滑动窗口，跨页会有重复）
  function appendUnique(existing, incoming, key) {
    const k = key || 'bookId';
    const out = (existing || []).slice();
    const seen = {};
    for (const x of out) seen[String(x && x[k])] = true;
    for (const x of (incoming || [])) {
      const id = String(x && x[k]);
      if (!id || seen[id]) continue;
      seen[id] = true;
      out.push(x);
    }
    return out;
  }

  // 搜索结果分组合并：同名分组合并、组内按 bookId 去重
  function mergeSearchGroups(prev, next) {
    const out = (prev || []).map(g => Object.assign({}, g, { books: (g.books || []).slice() }));
    const index = {};
    out.forEach((g, i) => { index[g.title || ''] = i; });
    for (const g of (next || [])) {
      const title = g.title || '';
      if (!(title in index)) {
        index[title] = out.length;
        out.push({ title: g.title || '', scope: g.scope || 0, scopeCount: g.scopeCount || 0, books: [] });
      }
      const target = out[index[title]];
      target.books = appendUnique(target.books, g.books || [], 'bookId');
      target.scopeCount = Math.max(target.scopeCount || 0, g.scopeCount || 0);
    }
    return out.filter(g => g.books.length > 0);
  }

  const api = { formatDate, contextForSearch, contextForRecommend, contextForSimilar, decorateFriends, ratingText, readerUrlOf, shelfLikeVM, appendUnique, mergeSearchGroups };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DiscoverData = api;
})(typeof window !== 'undefined' ? window : globalThis);
