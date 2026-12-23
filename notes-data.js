// notes-data.js — 纯函数：「我的笔记」视图模型 + Markdown 导出
// 口径：总笔记数 = reviewCount(想法/点评) + noteCount(划线) + bookmarkCount(书签)；
// 可导出内容 = 划线 + 想法/点评；书签只有数量，接口不提供内容。
(function (root) {
  'use strict';

  function fmtDate(ts) {
    const n = Number(ts) || 0; if (!n) return '';
    const d = new Date(n > 1e12 ? n : n * 1000);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function fmtDateTime(d) {
    const x = d instanceof Date ? d : new Date(d || Date.now());
    const p = (n) => String(n).padStart(2, '0');
    return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate()) + ' ' + p(x.getHours()) + ':' + p(x.getMinutes());
  }

  function countsText(b) {
    const r = Number(b && b.reviewCount) || 0;
    const n = Number(b && b.noteCount) || 0;
    const m = Number(b && b.bookmarkCount) || 0;
    return '共 ' + (r + n + m) + ' 条 · 想法 ' + r + ' · 划线 ' + n + ' · 书签 ' + m;
  }

  // 笔记本概览页 → 视图模型
  function buildNotebooksVM(page) {
    const p = page || {};
    const books = (Array.isArray(p.books) ? p.books : []).map(b => {
      const reviewCount = Number(b.reviewCount) || 0;
      const noteCount = Number(b.noteCount) || 0;
      const bookmarkCount = Number(b.bookmarkCount) || 0;
      return {
        bookId: String(b.bookId || ''), title: b.title || '', author: b.author || '', cover: b.cover || '',
        reviewCount, noteCount, bookmarkCount,
        totalNotes: reviewCount + noteCount + bookmarkCount,
        countsText: countsText(b),
        readingProgress: Number(b.readingProgress) || 0,
        markedStatus: Number(b.markedStatus) || 0
      };
    }).filter(x => x.bookId);
    return {
      totalBookCount: Number(p.totalBookCount) || 0,
      totalNoteCount: Number(p.totalNoteCount) || 0,
      hasMore: !!p.hasMore,
      lastSort: Number(p.lastSort) || 0,
      books
    };
  }

  // 单书笔记：book = 笔记本行（含统计数），myNotes = main.fetchMyNotes 回包
  function buildNotesDetailVM(book, myNotes) {
    const b = book || {};
    const nb = myNotes || {};
    const bm = nb.book && (nb.book.title || nb.book.bookId) ? nb.book : {};
    const sections = [];
    const byUid = {};
    const ensure = (uid, idx, title) => {
      if (byUid[uid]) {
        if (!byUid[uid].title && title) byUid[uid].title = title;
        if (!byUid[uid].chapterIdx && idx) byUid[uid].chapterIdx = Number(idx) || 0;
        return byUid[uid];
      }
      const sec = { chapterUid: uid, chapterIdx: Number(idx) || 0, title: title || '', marks: [], reviews: [] };
      byUid[uid] = sec;
      sections.push(sec);
      return sec;
    };
    for (const c of (nb.chapters || [])) {
      const uid = Number(c && c.chapterUid) || 0;
      if (uid) ensure(uid, c.chapterIdx, c.title || '');
    }
    for (const m of (nb.marks || [])) {
      if (!m || !m.markText) continue;
      const uid = Number(m.chapterUid) || 0;
      const idx = Number(m.chapterIdx) || 0;
      const sec = byUid[uid] || ensure(uid, idx, uid ? ('第 ' + (idx + 1) + ' 章') : '其他');
      sec.marks.push({
        bookmarkId: m.bookmarkId || '', markText: m.markText || '', range: m.range || '',
        createTime: Number(m.createTime) || 0, date: fmtDate(m.createTime)
      });
    }
    const bookReviews = [];
    for (const r of (nb.reviews || [])) {
      // 只有评分没有文字的点/评也保留（计入 reviewCount）
      if (!r || (!r.content && !r.abstract && !(Number(r.star) > 0))) continue;
      const uid = Number(r.chapterUid) || 0;
      const item = {
        reviewId: r.reviewId || '', content: r.content || '', abstract: r.abstract || '', range: r.range || '',
        createTime: Number(r.createTime) || 0, date: fmtDate(r.createTime),
        star: (Number(r.star) || 0) > 0 ? Math.max(1, Math.min(5, Math.round(Number(r.star) / 20))) : 0,
        chapterTitle: r.chapterTitle || ''
      };
      if (uid > 0) {
        const idx = Number(r.chapterIdx) || 0;
        const sec = byUid[uid] || ensure(uid, idx, r.chapterTitle || ('第 ' + (idx + 1) + ' 章'));
        if (!sec.title && r.chapterTitle) sec.title = r.chapterTitle;
        sec.reviews.push(item);
      } else {
        bookReviews.push(item);
      }
    }
    const clean = sections.filter(s => s.marks.length || s.reviews.length)
      .map(s => Object.assign({}, s, { title: s.title || ('第 ' + (s.chapterIdx + 1) + ' 章') }))
      .sort((a, b2) => (a.chapterIdx - b2.chapterIdx) || (a.chapterUid - b2.chapterUid));
    let markCount = 0, reviewCount = 0;
    for (const s of clean) { markCount += s.marks.length; reviewCount += s.reviews.length; }
    reviewCount += bookReviews.length;
    const hasCounts = b && (b.reviewCount != null || b.noteCount != null || b.bookmarkCount != null);
    const cReview = hasCounts ? (Number(b.reviewCount) || 0) : reviewCount;
    const cNote = hasCounts ? (Number(b.noteCount) || 0) : markCount;
    const cBookmark = hasCounts ? (Number(b.bookmarkCount) || 0) : 0;
    return {
      bookId: String(b.bookId || bm.bookId || ''),
      title: b.title || bm.title || '', author: b.author || bm.author || '', cover: b.cover || bm.cover || '',
      counts: { reviewCount: cReview, noteCount: cNote, bookmarkCount: cBookmark, totalNotes: cReview + cNote + cBookmark },
      exportedMarkCount: markCount, exportedReviewCount: reviewCount,
      sections: clean, bookReviews: bookReviews
    };
  }

  function linkedMark(m, r) {
    if (r.range && m.range && r.range === m.range) return true;
    if (r.abstract && m.markText && r.abstract === m.markText) return true;
    return false;
  }

  function starsText(n) {
    const k = Math.max(0, Math.min(5, Number(n) || 0));
    return '★★★★★'.slice(0, k) + '☆☆☆☆☆'.slice(0, 5 - k);
  }

  // Markdown 导出：按章节，划线用引用格式，能关联的想法放在对应划线下，整本书评单列
  function toMarkdown(vm, opts) {
    const v = vm || {};
    const lines = [];
    lines.push('# 《' + (v.title || '未知书名') + '》');
    lines.push('');
    if (v.author) { lines.push('作者：' + v.author); lines.push(''); }
    const c = v.counts || {};
    if (c.totalNotes) {
      lines.push('> 笔记统计：共 ' + c.totalNotes + ' 条（想法 ' + (c.reviewCount || 0) + ' · 划线 ' + (c.noteCount || 0) + ' · 书签 ' + (c.bookmarkCount || 0) + '）');
      lines.push('> 导出范围：划线原文 + 想法/点评；书签仅计数，官方接口不提供内容');
      lines.push('');
    }
    if (opts && opts.exportedAt) {
      lines.push('> 导出时间：' + fmtDateTime(opts.exportedAt));
      lines.push('');
    }
    const pushThought = (r, label) => {
      if (r.content) lines.push('**' + label + '**：' + String(r.content || '').replace(/\n/g, '\n  '));
      if (r.star) lines.push((r.content ? '' : '**' + label + '** ') + '评分：' + starsText(r.star));
      if (r.date) lines.push('*' + r.date + '*');
      lines.push('');
    };
    for (const sec of (v.sections || [])) {
      lines.push('---');
      lines.push('');
      lines.push('## ' + (sec.title || '未命名章节'));
      lines.push('');
      const marks = sec.marks || [];
      const reviews = sec.reviews || [];
      const used = {};
      for (const m of marks) {
        lines.push('> ' + String(m.markText || '').replace(/\n/g, '\n> '));
        lines.push('');
        for (let i = 0; i < reviews.length; i++) {
          if (used[i]) continue;
          const r = reviews[i];
          if (!linkedMark(m, r)) continue;
          used[i] = true;
          pushThought(r, '想法');
        }
      }
      for (let i = 0; i < reviews.length; i++) {
        if (used[i]) continue;
        const r = reviews[i];
        if (r.abstract) {
          lines.push('> ' + String(r.abstract).replace(/\n/g, '\n> '));
          lines.push('');
        }
        pushThought(r, '想法/点评');
      }
    }
    const bookReviews = v.bookReviews || [];
    if (bookReviews.length) {
      lines.push('---');
      lines.push('');
      lines.push('## 整本书评 / 其他想法');
      lines.push('');
      for (const r of bookReviews) {
        pushThought(r, '点评');
      }
    }
    if (!(v.sections || []).length && !bookReviews.length) {
      lines.push('（暂无可导出的笔记内容）');
      lines.push('');
    }
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '') + '\n';
  }

  function safeFileName(name) {
    const s = String(name || '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    return s || '未命名';
  }
  function exportFileName(vm) {
    return safeFileName((vm && vm.title) || '未命名') + ' - 笔记.md';
  }

  const api = { fmtDate, fmtDateTime, countsText, buildNotebooksVM, buildNotesDetailVM, toMarkdown, safeFileName, exportFileName, linkedMark, starsText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NotesData = api;
})(typeof window !== 'undefined' ? window : globalThis);
