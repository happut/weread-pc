const test = require('node:test');
const assert = require('node:assert');
const N = require('../notes-data.js');

const page = {
  totalBookCount: 2, totalNoteCount: 12, hasMore: true, lastSort: 400,
  books: [
    { bookId: 'b1', title: '书一', author: '甲', cover: 'c1', reviewCount: 2, noteCount: 3, bookmarkCount: 1, readingProgress: 45, markedStatus: 1, sort: 500 },
    { bookId: '', title: '无ID' }
  ]
};

const myNotes = {
  book: { bookId: 'b1', title: '书一', author: '甲', cover: 'c1' },
  chapters: [
    { chapterUid: 1, chapterIdx: 0, title: '第一章' },
    { chapterUid: 2, chapterIdx: 1, title: '' }
  ],
  marks: [
    { bookmarkId: 'm1', chapterUid: 1, chapterIdx: 0, markText: '划线一', range: 'r1', createTime: 1735660800 },
    { bookmarkId: 'm2', chapterUid: 2, chapterIdx: 1, markText: '划线二\n换行', range: 'r2', createTime: 0 },
    { bookmarkId: 'm3', chapterUid: 3, chapterIdx: 2, markText: '划线三', range: 'r3', createTime: 0 }
  ],
  reviews: [
    { reviewId: 'r1', content: '想法一', abstract: '摘录', range: 'r1', chapterUid: 1, chapterIdx: 0, chapterTitle: '第一章', createTime: 1735660800, star: 80 },
    { reviewId: 'r2', content: '独立想法', abstract: '', range: '', chapterUid: 1, chapterIdx: 0, createTime: 0, star: 0 },
    { reviewId: 'r3', content: '整本书评', abstract: '', range: '', chapterUid: 0, createTime: 0, star: 100 }
  ]
};

test('countsText: 总笔记数 = 想法 + 划线 + 书签', () => {
  assert.strictEqual(N.countsText({ reviewCount: 2, noteCount: 3, bookmarkCount: 1 }), '共 6 条 · 想法 2 · 划线 3 · 书签 1');
  assert.strictEqual(N.countsText({}), '共 0 条 · 想法 0 · 划线 0 · 书签 0');
});

test('buildNotebooksVM: 过滤无 bookId，产出 countsText 与分页游标', () => {  const vm = N.buildNotebooksVM(page);
  assert.strictEqual(vm.books.length, 1);
  assert.strictEqual(vm.books[0].totalNotes, 6);
  assert.strictEqual(vm.books[0].countsText, '共 6 条 · 想法 2 · 划线 3 · 书签 1');
  assert.strictEqual(vm.books[0].readingProgress, 45);
  assert.strictEqual(vm.totalBookCount, 2);
  assert.strictEqual(vm.totalNoteCount, 12);
  assert.strictEqual(vm.hasMore, true);
  assert.strictEqual(vm.lastSort, 400);
});

test('buildNotesDetailVM: 章节分组、章节号升序、fallback 标题、整本书评单列', () => {
  const vm = N.buildNotesDetailVM(page.books[0], myNotes);
  assert.strictEqual(vm.bookId, 'b1');
  assert.strictEqual(vm.title, '书一');
  assert.strictEqual(vm.sections.length, 3);
  assert.strictEqual(vm.sections[0].title, '第一章');
  assert.strictEqual(vm.sections[1].title, '第 2 章');
  assert.strictEqual(vm.sections[2].title, '第 3 章');
  assert.strictEqual(vm.sections[0].marks.length, 1);
  assert.strictEqual(vm.sections[0].reviews.length, 2);
  assert.strictEqual(vm.bookReviews.length, 1);
  assert.strictEqual(vm.bookReviews[0].star, 5);
  assert.strictEqual(vm.sections[0].reviews[0].star, 4);
  assert.strictEqual(vm.exportedMarkCount, 3);
  assert.strictEqual(vm.exportedReviewCount, 3);
  assert.deepStrictEqual(vm.counts, { reviewCount: 2, noteCount: 3, bookmarkCount: 1, totalNotes: 6 });
});

test('buildNotesDetailVM: 无笔记本统计数时按实际导出条数统计', () => {
  const vm = N.buildNotesDetailVM({ bookId: 'b1', title: '书一' }, myNotes);
  assert.strictEqual(vm.counts.reviewCount, 3);
  assert.strictEqual(vm.counts.noteCount, 3);
  assert.strictEqual(vm.counts.bookmarkCount, 0);
  assert.strictEqual(vm.counts.totalNotes, 6);
});

test('buildNotesDetailVM: 仅评分无文字的点/评保留在整本书评', () => {
  const vm = N.buildNotesDetailVM(
    { bookId: 'b1', title: '书', reviewCount: 1, noteCount: 0, bookmarkCount: 0 },
    { reviews: [{ reviewId: 'r9', content: '', abstract: '', chapterUid: 0, star: 100, createTime: 1491758162 }] }
  );
  assert.strictEqual(vm.bookReviews.length, 1);
  assert.strictEqual(vm.bookReviews[0].star, 5);
  assert.strictEqual(vm.counts.reviewCount, 1);
  const md = N.toMarkdown(vm, null);
  assert.ok(md.includes('## 整本书评 / 其他想法'));
  assert.ok(md.includes('评分：★★★★★'));
});

test('linkedMark: range 优先，其次 abstract===markText', () => {
  assert.strictEqual(N.linkedMark({ range: 'r1', markText: 'a' }, { range: 'r1', abstract: 'x' }), true);
  assert.strictEqual(N.linkedMark({ range: 'r1', markText: 'a' }, { range: 'r2', abstract: 'a' }), true);
  assert.strictEqual(N.linkedMark({ range: 'r1', markText: 'a' }, { range: 'r2', abstract: 'b' }), false);
  assert.strictEqual(N.linkedMark({}, {}), false);
});

test('starsText: 1..5 星', () => {
  assert.strictEqual(N.starsText(3), '★★★☆☆');
  assert.strictEqual(N.starsText(0), '☆☆☆☆☆');
});

test('toMarkdown: 标题/作者/统计、划线引用、关联想法随划线、整本书评单列', () => {
  const vm = N.buildNotesDetailVM(page.books[0], myNotes);
  const md = N.toMarkdown(vm, { exportedAt: new Date(2026, 11, 23, 10, 5) });
  assert.ok(md.startsWith('# 《书一》'));
  assert.ok(md.includes('作者：甲'));
  assert.ok(md.includes('笔记统计：共 6 条（想法 2 · 划线 3 · 书签 1）'));
  assert.ok(md.includes('书签仅计数'));
  assert.ok(md.includes('导出时间：2026-12-23 10:05'));
  assert.ok(md.includes('## 第一章'));
  assert.ok(md.includes('> 划线一'));
  // 关联想法紧跟在对应划线之后
  assert.ok(md.indexOf('> 划线一') < md.indexOf('**想法**：想法一'));
  assert.ok(md.includes('评分：★★★★☆'));
  // 多行划线每条都带引用符
  assert.ok(md.includes('> 划线二\n> 换行'));
  // 独立想法单独成条
  assert.ok(md.includes('**想法/点评**：独立想法'));
  // 整本书评单列
  assert.ok(md.includes('## 整本书评 / 其他想法'));
  assert.ok(md.includes('**点评**：整本书评'));
  assert.ok(md.includes('评分：★★★★★'));
});

test('toMarkdown: 无内容时给出占位说明', () => {
  const md = N.toMarkdown({ title: '空书', counts: {}, sections: [], bookReviews: [] }, null);
  assert.ok(md.startsWith('# 《空书》'));
  assert.ok(md.includes('（暂无可导出的笔记内容）'));
  assert.ok(md.endsWith('\n'));
});

test('safeFileName / exportFileName: 剔除非法字符并截断', () => {
  assert.strictEqual(N.safeFileName('a/b:c*d?e"f<g>h|i'), 'a b c d e f g h i');
  assert.strictEqual(N.safeFileName('   '), '未命名');
  assert.strictEqual(N.exportFileName({ title: '三体/全集' }), '三体 全集 - 笔记.md');
  assert.strictEqual(N.exportFileName(null), '未命名 - 笔记.md');
});
