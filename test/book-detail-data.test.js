const test = require('node:test');
const assert = require('node:assert');
const D = require('../book-detail-data.js');
const api = require('../weread-api.js');
const bookInfo = require('./fixtures/book-info.json');
const bookProgress = require('./fixtures/book-progress.json');
const reviewList = require('./fixtures/review-list.json');

const bundle = {
  ok: true, source: 'agent', fetchedAt: 1,
  info: { bookId:'b1', title:'书一', author:'甲', translator:'', cover:'c', intro:'简介',
          category:'文学', publisher:'某社', publishTime:'2020', isbn:'123', wordCount:250000, rating:85, ratingCount:1200 },
  progress: { percent:45, seconds:3600*8, lastReadAt:1735660800, finishTime:0, started:true },
  communityReviews: [ { reviewId:'r1', content:'很好看', star:100, authorName:'读者A', authorAvatar:'a', createTime:1735660800 } ],
  reviewsMeta: { count: 2337, recommendValue: 862 },
  myReviews: []
};

test('starOf: 20..100 → 1..5', () => {
  assert.strictEqual(D.starOf(100), 5);
  assert.strictEqual(D.starOf(60), 3);
  assert.strictEqual(D.starOf(0), 0);
});

test('formatDate: 秒/毫秒时间戳 → YYYY-MM-DD（一致）', () => {
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(D.formatDate(1735660800)));
  assert.strictEqual(D.formatDate(1735660800), D.formatDate(1735660800000));
  assert.strictEqual(D.formatDate(0), '');
});

test('formatWordCount: ≥1万→万字，否则→字', () => {
  assert.strictEqual(D.formatWordCount(250000), '25万字');
  assert.strictEqual(D.formatWordCount(8000), '8000字');
});

test('buildMetaRows: 有值才列，空字段跳过', () => {
  const rows = D.buildMetaRows(bundle.info);
  assert.strictEqual(rows.find(r => r.k === 'ISBN').v, '123');
  assert.strictEqual(rows.find(r => r.k === '字数').v, '25万字');
  assert.strictEqual(rows.find(r => r.k === '译者'), undefined);
});

test('buildDetailViewModel: 形状完整，star/recommend 换算', () => {
  const vm = D.buildDetailViewModel(bundle);
  assert.strictEqual(vm.title, '书一');
  assert.strictEqual(vm.rating, 85);
  assert.strictEqual(vm.bookStats.hours, 8);
  assert.strictEqual(vm.bookStats.progress, 45);
  assert.strictEqual(vm.communityReviews[0].star, 5);
  assert.strictEqual(vm.recommendPercent, 86);   // 862→86
});

test('buildDetailViewModel: 未连接 → connected=false，不报错', () => {
  const vm = D.buildDetailViewModel({ ok:false, source:'none' });
  assert.strictEqual(vm.connected, false);
  assert.deepStrictEqual(vm.communityReviews, []);
  assert.deepStrictEqual(vm.metaRows, []);
});

test('buildDetailViewModel: 真实 fixture 归一化后仍可构建', () => {
  const b = api.assembleBookBundle(api.normalizeBookInfo(bookInfo), api.normalizeProgress(bookProgress), api.normalizeReviews(reviewList));
  const vm = D.buildDetailViewModel(b);
  assert.strictEqual(typeof vm.title, 'string');
  assert.ok(Array.isArray(vm.metaRows));
  assert.strictEqual(vm.readStats, null);
  assert.strictEqual(vm.hotMarks, null);
});

test('buildReadStats: null → null；showDetail=0 明细缺省时不把缺失当 0', () => {
  assert.strictEqual(D.buildReadStats(null), null);
  const hidden = D.buildReadStats(api.normalizeReadInfo({ showDetail: 0, showSummary: 1 }));
  assert.strictEqual(hidden.showDetail, 0);
  assert.strictEqual(hidden.hasDetail, false);
  assert.strictEqual(hidden.progress, null);
  assert.strictEqual(hidden.finishDate, '');
  assert.strictEqual(hidden.totalText, '0m');
  assert.deepStrictEqual(hidden.cells, []);
  assert.strictEqual(hidden.notes.noteCount, 0);
});

test('buildReadStats: 明细齐备时映射字段、柱状百分比、笔记四分类', () => {
  const ri = api.normalizeReadInfo({
    showDetail: 1, readingProgress: 62, showSummary: 1,
    finishedDate: 1735660800, finishedBookIndex: 2, finishedBookCount: 10,
    noteCount: 1, reviewCount: 2, underlineCount: 3, markCount: 4,
    readDetail: {
      totalReadingTime: 7200, totalReadDay: 9, continueReadDays: 4,
      continueBeginDate: 1735000000, continueEndDate: 1735660800,
      beginReadingDate: 1734000000, lastReadingDate: 1735600000,
      longestReadingDate: 1735600000, longestReadingTime: 3600, avgReadingTime: 800,
      data: [{ readDate: 1735000000, readTime: 3600 }, { readDate: 1735600000, readTime: 1800 }]
    }
  });
  const s = D.buildReadStats(ri);
  assert.strictEqual(s.hasDetail, true);
  assert.strictEqual(s.progress, 62);
  assert.strictEqual(s.totalText, '2h');
  assert.strictEqual(s.readDays, 9);
  assert.strictEqual(s.dayAvgText, '13m');
  assert.strictEqual(s.continueDays, 4);
  assert.strictEqual(s.longestText, '1h');
  assert.ok(s.finishDate);
  assert.strictEqual(s.cells.length, 2);
  assert.strictEqual(s.cells[0].pct, 100);
  assert.strictEqual(s.cells[1].pct, 50);
  assert.deepStrictEqual(s.notes, { noteCount: 1, reviewCount: 2, underlineCount: 3, markCount: 4 });
});

test('buildHotMarks: null → null；按章节分组、章节序升序、组内按热度降序', () => {
  assert.strictEqual(D.buildHotMarks(null), null);
  const hm = D.buildHotMarks({
    totalCount: 20,
    chapters: [
      { chapterUid: 2, chapterIdx: 3, title: '第三章' },
      { chapterUid: 1, chapterIdx: 1, title: '第一章' }
    ],
    items: [
      { chapterUid: 2, chapterIdx: 3, markText: 'B-低', totalCount: 10 },
      { chapterUid: 2, chapterIdx: 3, markText: 'B-高', totalCount: 99 },
      { chapterUid: 1, chapterIdx: 1, markText: 'A', totalCount: 50 },
      { chapterUid: 9, chapterIdx: 9, markText: '未知章', totalCount: 5 },
      { chapterUid: 1, markText: '   ' }
    ]
  }, 2);
  assert.strictEqual(hm.chapterUid, 2);
  assert.strictEqual(hm.totalCount, 20);
  assert.strictEqual(hm.chapters[0].chapterUid, 1);   // 按 chapterIdx 排序
  assert.strictEqual(hm.groups.length, 3);
  assert.strictEqual(hm.groups[0].items[0].markText, 'A');
  assert.strictEqual(hm.groups[1].title, '第三章');
  assert.strictEqual(hm.groups[1].items[0].markText, 'B-高');
  assert.strictEqual(hm.groups[1].items[1].markText, 'B-低');
  assert.strictEqual(hm.groups[2].title, '其他章节');
});
