// book-detail-data.js — 纯函数：BookBundle（weread-api 归一化）→ 详情侧栏视图模型
(function (root) {
  'use strict';

  function starOf(star) { return Math.round((Number(star) || 0) / 20); }   // 20→1 … 100→5
  function secToHours1(s) { return Math.round((Number(s) || 0) / 3600 * 10) / 10; }
  function formatDate(ts) {
    const n = Number(ts) || 0; if (!n) return '';
    const ms = n > 1e12 ? n : n * 1000;
    const d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function formatWordCount(n) {
    const w = Number(n) || 0; if (!w) return '';
    return w >= 10000 ? (Math.round(w / 1000) / 10) + '万字' : w + '字';
  }
  function fmtDur(seconds) {
    const m = Math.round((Number(seconds) || 0) / 60);
    if (m <= 0) return '0m';
    const h = Math.floor(m / 60);
    const mm = m % 60;
    if (h <= 0) return mm + 'm';
    return mm > 0 ? h + 'h' + mm + 'm' : h + 'h';
  }

  // 单书阅读档案（/book/readinfo）：showDetail=0 时明细可能整体缺省，不把缺失当 0 展示
  function buildReadStats(ri) {
    if (!ri || typeof ri !== 'object') return null;
    const showDetail = Number(ri.showDetail) || 0;
    const daily = (ri.daily || []).filter(d => d && d.date);
    const maxSec = daily.reduce((m, d) => Math.max(m, Number(d.seconds) || 0), 0);
    const cells = daily.slice(-60).map(d => {
      const s = Number(d.seconds) || 0;
      return {
        date: d.date, label: d.date.slice(5), seconds: s, text: fmtDur(s),
        pct: maxSec > 0 ? Math.max(2, Math.round(s / maxSec * 100)) : 0
      };
    });
    const readDays = Number(ri.totalReadDay) || 0;
    const readingTime = Number(ri.readingTime) || 0;
    return {
      showDetail: showDetail,
      hasDetail: !!showDetail && (readDays > 0 || readingTime > 0 || cells.length > 0),
      progress: typeof ri.progress === 'number' ? ri.progress : null,
      totalText: fmtDur(readingTime),
      readDays: readDays,
      dayAvgText: ri.dayAvgTime ? fmtDur(ri.dayAvgTime) : '',
      continueDays: Number(ri.continueReadDays) || 0,
      continueRange: (ri.continueBeginDate && ri.continueEndDate) ? (ri.continueBeginDate + ' ~ ' + ri.continueEndDate) : '',
      beginDate: ri.beginReadingDate || '',
      lastDate: ri.lastReadingDate || '',
      finishDate: ri.finishedDate || '',
      finishedIndex: Number(ri.finishedBookIndex) || 0,
      finishedCount: Number(ri.finishedBookCount) || 0,
      longestDate: ri.longestReadingDate || '',
      longestText: ri.longestReadingTime ? fmtDur(ri.longestReadingTime) : '',
      notes: {
        noteCount: Number(ri.noteCount) || 0,
        reviewCount: Number(ri.reviewCount) || 0,
        underlineCount: Number(ri.underlineCount) || 0,
        markCount: Number(ri.markCount) || 0
      },
      cells: cells
    };
  }

  // 热门划线（/book/bestbookmarks）：按章节分组，章节按 chapterIdx 升序，条目按划线人数降序
  function buildHotMarks(data, filterUid) {
    if (!data || typeof data !== 'object') return null;
    const chapterList = [];
    const chMap = {};
    for (const c of (Array.isArray(data.chapters) ? data.chapters : [])) {
      const uid = Number(c && c.chapterUid) || 0;
      if (!uid || chMap[uid]) continue;
      chMap[uid] = { chapterUid: uid, chapterIdx: Number(c.chapterIdx) || 0, title: c.title || '' };
      chapterList.push(chMap[uid]);
    }
    const items = Array.isArray(data.items) ? data.items : [];
    const byUid = {};
    let valid = 0;
    for (const it of items) {
      const text = String((it && it.markText) || '').trim();
      if (!text) continue;
      valid++;
      const uid = Number(it && it.chapterUid) || 0;
      if (!chMap[uid]) {
        chMap[uid] = { chapterUid: uid, chapterIdx: Number(it && it.chapterIdx) || 0, title: '其他章节' };
        chapterList.push(chMap[uid]);
      }
      if (!byUid[uid]) byUid[uid] = [];
      byUid[uid].push({ markText: text, totalCount: Number(it && it.totalCount) || 0 });
    }
    chapterList.sort((a, b) => (a.chapterIdx - b.chapterIdx) || (a.chapterUid - b.chapterUid));
    const groups = [];
    for (const c of chapterList) {
      const list = byUid[c.chapterUid];
      if (!list || !list.length) continue;
      groups.push({
        chapterUid: c.chapterUid, chapterIdx: c.chapterIdx, title: c.title || '未命名章节',
        items: list.slice().sort((a, b) => b.totalCount - a.totalCount)
      });
    }
    return {
      chapterUid: Number(filterUid) || 0,
      totalCount: Number(data.totalCount) || valid,
      chapters: chapterList, groups: groups
    };
  }

  // 元信息行：有值才列（缺失单项降级）
  function buildMetaRows(info) {
    const i = info || {};
    const rows = [];
    const push = (k, v) => { if (v) rows.push({ k: k, v: String(v) }); };
    push('作者', i.author);
    push('译者', i.translator);
    push('出版社', i.publisher);
    push('分类', i.category);
    push('出版年', i.publishTime);
    push('ISBN', i.isbn);
    push('字数', formatWordCount(i.wordCount));
    return rows;
  }

  function buildDetailViewModel(bundle) {
    const b = bundle || {};
    const info = b.info || {};
    const prog = b.progress || {};
    const connected = !!(b.ok && b.source === 'agent');
    const community = (b.communityReviews || []).map(r => ({
      reviewId: r.reviewId || '', content: r.content || '', star: starOf(r.star),
      authorName: r.authorName || '', authorAvatar: r.authorAvatar || '', date: formatDate(r.createTime)
    }));
    return {
      connected: connected,
      bookId: info.bookId || '', cover: info.cover || '', title: info.title || '', author: info.author || '',
      rating: typeof info.rating === 'number' ? info.rating : 0,        // 百分制
      ratingCount: typeof info.ratingCount === 'number' ? info.ratingCount : 0,
      intro: info.intro || '',
      metaRows: buildMetaRows(info),
      myReviews: b.myReviews || [],
      communityReviews: community,
      recommendPercent: b.reviewsMeta ? Math.round((b.reviewsMeta.recommendValue || 0) / 10) : 0, // 862→86
      bookStats: {
        hours: secToHours1(prog.seconds),
        progress: typeof prog.percent === 'number' ? prog.percent : 0,
        lastRead: formatDate(prog.lastReadAt),
        finishTime: formatDate(prog.finishTime)
      },
      readStats: buildReadStats(b.readInfo),
      hotMarks: buildHotMarks(b.hotMarks)
    };
  }

  const api = { starOf, secToHours1, formatDate, formatWordCount, fmtDur, buildMetaRows, buildReadStats, buildHotMarks, buildDetailViewModel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BookDetailData = api;
})(typeof window !== 'undefined' ? window : globalThis);
