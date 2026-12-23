const test = require('node:test');
const assert = require('node:assert');
const api = require('../weread-api.js');
const annually = require('./fixtures/readdata-annually.json');
const overall = require('./fixtures/readdata-overall.json');
const bookInfo = require('./fixtures/book-info.json');
const bookProgress = require('./fixtures/book-progress.json');
const reviewList = require('./fixtures/review-list.json');
const notebooks = require('./fixtures/user-notebooks.json');
const mineList = require('./fixtures/review-list-mine.json');

test('buildGatewayBody: api_name+skill_version+参数平铺，不嵌套 params', () => {
  const b = api.buildGatewayBody('/readdata/detail', { mode: 'annually' });
  assert.strictEqual(b.api_name, '/readdata/detail');
  assert.strictEqual(b.skill_version, '1.0.7');
  assert.strictEqual(b.mode, 'annually');
  assert.strictEqual(b.params, undefined);
});

test('pickError: errcode=0→null；非0→message；纯 upgrade_info→upgrade；带业务数据的 upgrade_info 不拦截', () => {
  assert.strictEqual(api.pickError({ errcode: 0 }), null);
  assert.ok(api.pickError({ errcode: -2012, errmsg: '未登录' }).message);
  assert.ok(api.pickError({ upgrade_info: { message: '请升级' } }).upgrade);
  // 网关在回包带业务数据时仍可能附 upgrade_info，此时应继续用数据，而不是整包丢弃
  assert.strictEqual(api.pickError({ readTimes: {}, upgrade_info: { message: '请升级' } }), null);
  assert.strictEqual(api.pickError({ bookId: 'b1', upgrade_info: { message: '请升级' } }), null);
});

test('nextSkillVersion: 只在 latest_version 真的不同才跳转', () => {
  assert.strictEqual(api.nextSkillVersion('1.0.5', {}), null);
  assert.strictEqual(api.nextSkillVersion('1.0.5', { upgrade_info: {} }), null);
  assert.strictEqual(api.nextSkillVersion('1.0.5', { upgrade_info: { latest_version: '1.0.5' } }), null);
  assert.strictEqual(api.nextSkillVersion('1.0.5', { upgrade_info: { latest_version: '1.0.6' } }), '1.0.6');
  assert.strictEqual(api.nextSkillVersion('1.0.5', { upgrade_info: { latest_version: 123 } }), null);
});

test('hasBusinessPayload: 唯 errcode/upgrade_info 等提示字段 → false', () => {
  assert.strictEqual(api.hasBusinessPayload({ errcode: 0, upgrade_info: { message: 'x' } }), false);
  assert.strictEqual(api.hasBusinessPayload({ readTimes: {} }), true);
  assert.strictEqual(api.hasBusinessPayload({ bookId: 'b1' }), true);
});

test('toDailyMap: 秒时间戳→YYYY-MM-DD 键，值累加', () => {
  const m = api.toDailyMap({ 1735660800: 600, 1735747200: 1200 });
  assert.strictEqual(Object.values(m).reduce((a, b) => a + b, 0), 1800);
  assert.ok(Object.keys(m).every(k => /^\d{4}-\d{2}-\d{2}$/.test(k)));
});

test('toDailyMap: 毫秒时间戳也识别', () => {
  const m = api.toDailyMap({ 1735660800000: 300 });
  assert.strictEqual(Object.values(m)[0], 300);
});

test('normalizeReaddataOne: annually → 粒度 month，readTimes 键为 YYYY-MM', () => {
  const n = api.normalizeReaddataOne(annually, 'annually');
  assert.strictEqual(typeof n.seconds, 'number');
  assert.ok(Array.isArray(n.topBooks));
  assert.ok(Array.isArray(n.preference));
  assert.strictEqual(n.granularity, 'month');
  assert.ok(Object.keys(n.readTimes).length > 0);
  assert.ok(/^2025-\d{2}$/.test(Object.keys(n.readTimes)[0]));
});

test('normalizeReaddataOne: weekly → 粒度 day，readTimes 键为 YYYY-MM-DD', () => {
  const n = api.normalizeReaddataOne({ readTimes: { 1767196800: 600 } }, 'weekly');
  assert.strictEqual(n.granularity, 'day');
  assert.ok(Object.keys(n.readTimes)[0].match(/^\d{4}-\d{2}-\d{2}$/));
});

test('assembleStatsBundle: monthBuckets 取 annually，daily 取 monthly>weekly，weekDaily 取 weekly', () => {
  const year = api.normalizeReaddataOne(annually, 'annually');
  const ov = api.normalizeReaddataOne(overall, 'overall');
  const month = api.normalizeReaddataOne({ readTimes: { 1767196800: 600 } }, 'monthly');
  const week = api.normalizeReaddataOne({ readTimes: { 1767196800: 600 }, readDays: 3 }, 'weekly');
  const b = api.assembleStatsBundle({ year, overall: ov, month, week });
  assert.strictEqual(b.ok, true);
  assert.strictEqual(b.source, 'agent');
  assert.ok(b.totals.year.seconds >= 0);
  assert.ok(Object.keys(b.monthBuckets).length > 0);   // 按月
  assert.ok(Object.keys(b.daily).length > 0);          // 按天（来自 monthly）
  assert.ok(Object.keys(b.weekDaily).length > 0);      // 按天（来自 weekly）
  assert.strictEqual(b.totals.week.readDays, 3);       // 每周期 readDays 进 totals
  assert.strictEqual(b.totals.year.readDays, 116);
});

test('normalizeBookInfo: newRating→rating，缺字段降级为空串/0', () => {
  const n = api.normalizeBookInfo(bookInfo);
  assert.strictEqual(typeof n.rating, 'number');
  assert.strictEqual(typeof n.title, 'string');
  assert.strictEqual(api.normalizeBookInfo(null).title, '');
});

test('normalizeProgress: book.progress→percent（0-100 整数）', () => {
  const n = api.normalizeProgress(bookProgress);
  assert.ok(n.percent >= 0 && n.percent <= 100);
  assert.strictEqual(api.normalizeProgress(null).percent, 0);
});

test('normalizeReviews: 双层嵌套 reviews[].review.review 拍平', () => {
  const n = api.normalizeReviews(reviewList);
  assert.ok(Array.isArray(n.reviews));
  if (n.reviews.length) {
    assert.strictEqual(typeof n.reviews[0].content, 'string');
    assert.strictEqual(typeof n.reviews[0].star, 'number');
  }
});

test('assembleBookBundle: 三部分合成，myReviews 恒空数组', () => {
  const b = api.assembleBookBundle(
    api.normalizeBookInfo(bookInfo),
    api.normalizeProgress(bookProgress),
    api.normalizeReviews(reviewList)
  );
  assert.strictEqual(b.ok, true);
  assert.deepStrictEqual(b.myReviews, []);
});

test('pickIdentityBookId: 取第一条 reviewCount>0 的 bookId（只有点评回包带 author）', () => {
  assert.strictEqual(api.pickIdentityBookId(notebooks), '3001002');
});

test('pickIdentityBookId: 全是 reviewCount=0 或回包为空 → 空串', () => {
  assert.strictEqual(api.pickIdentityBookId({ books: [{ bookId: '1', reviewCount: 0 }] }), '');
  assert.strictEqual(api.pickIdentityBookId({ books: [] }), '');
  assert.strictEqual(api.pickIdentityBookId(null), '');
});

test('normalizeIdentity: reviews[].review.author → 昵称/头像/资深会员标记', () => {
  assert.deepStrictEqual(api.normalizeIdentity(mineList), {
    name: '测试昵称', avatar: 'https://thirdwx.qlogo.cn/example/132', deepV: true, deepVTitle: '资深会员'
  });
});

test('normalizeIdentity: 无 author 或回包为空 → null', () => {
  assert.strictEqual(api.normalizeIdentity({ reviews: [{ review: { content: 'x' } }] }), null);
  assert.strictEqual(api.normalizeIdentity({ reviews: [] }), null);
  assert.strictEqual(api.normalizeIdentity(null), null);
});

test('normalizeShareInfo: null → null；字段数值化、ID 列表转字符串', () => {
  assert.strictEqual(api.normalizeShareInfo(null), null);
  const s = api.normalizeShareInfo({
    hadReadingCount: 12, finishReadingCount: 3,
    hadReadingBookIds: [111, '222'], finishReadingBookIds: [333],
    readingWordCount: 276048, finishReadingWordCount: 90000, notesCount: 56, totalReadingDay: 20,
    hadReadingAlbumIds: null
  });
  assert.strictEqual(s.hadReadingCount, 12);
  assert.deepStrictEqual(s.hadReadingBookIds, ['111', '222']);
  assert.deepStrictEqual(s.finishReadingBookIds, ['333']);
  assert.deepStrictEqual(s.hadReadingAlbumIds, []);
  assert.strictEqual(s.readingWordCount, 276048);
  assert.strictEqual(s.finishReadingWordCount, 90000);
  assert.strictEqual(s.notesCount, 56);
  assert.strictEqual(s.totalReadingDay, 20);
});

test('normalizeReaddataOne: shareInfo 进 share 片段，缺失为 null', () => {
  const n = api.normalizeReaddataOne({ totalReadTime: 10, shareInfo: { hadReadingCount: 2 } }, 'annually');
  assert.strictEqual(n.share.hadReadingCount, 2);
  assert.strictEqual(api.normalizeReaddataOne({}, 'annually').share, null);
});

test('assembleStatsBundle: 四周期 share 各自保留', () => {
  const b = api.assembleStatsBundle({
    week: { granularity: 'day', readTimes: {}, share: { hadReadingCount: 1 } },
    year: { granularity: 'month', readTimes: { '2026-01': 10 }, share: { hadReadingCount: 5, finishReadingBookIds: ['b1'] } }
  });
  assert.strictEqual(b.share.week.hadReadingCount, 1);
  assert.strictEqual(b.share.year.finishReadingBookIds[0], 'b1');
  assert.strictEqual(b.share.month, null);
  assert.strictEqual(b.share.overall, null);
});

test('normalizeReadInfo: null → null；showDetail=0 且明细缺失时不补造 0', () => {
  assert.strictEqual(api.normalizeReadInfo(null), null);
  const n = api.normalizeReadInfo({ showDetail: 0, showSummary: 1, finishedDate: 0 });
  assert.strictEqual(n.showDetail, 0);
  assert.strictEqual(n.showSummary, 1);
  assert.strictEqual(n.progress, null);
  assert.strictEqual(n.finishedDate, '');
  assert.strictEqual(n.readingTime, 0);
  assert.deepStrictEqual(n.daily, []);
});

test('normalizeReadInfo: 明细字段映射、daily 按日期升序，finishedDate 缺失≠未读完', () => {
  const n = api.normalizeReadInfo({
    showDetail: 1, readingProgress: 62, finishedDate: 1735660800,
    noteCount: 1, reviewCount: 2, underlineCount: 3, markCount: 4,
    readDetail: {
      totalReadingTime: 7200, totalReadDay: 9, continueReadDays: 4,
      continueBeginDate: 1735000000, continueEndDate: 1735660800,
      beginReadingDate: 1734000000, lastReadingDate: 1735600000,
      longestReadingDate: 1735600000, longestReadingTime: 3600,
      avgReadingTime: 800,
      data: [{ readDate: 1735600000, readTime: 1200 }, { readDate: 1735000000, readTime: 3600 }]
    }
  });
  assert.strictEqual(n.showDetail, 1);
  assert.strictEqual(n.progress, 62);
  assert.strictEqual(n.readingTime, 7200);
  assert.strictEqual(n.totalReadDay, 9);
  assert.strictEqual(n.continueReadDays, 4);
  assert.ok(n.continueBeginDate && n.continueEndDate);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(n.finishedDate));
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(n.beginReadingDate));
  assert.strictEqual(n.longestReadingTime, 3600);
  assert.strictEqual(n.dayAvgTime, 800);
  assert.strictEqual(n.daily.length, 2);
  assert.ok(n.daily[0].date < n.daily[1].date);
  assert.deepStrictEqual([n.reviewCount, n.underlineCount, n.markCount], [2, 3, 4]);
});

test('normalizeBestBookmarks: 过滤空 markText，字段映射，totalCount 缺失回落条数', () => {
  assert.strictEqual(api.normalizeBestBookmarks(null), null);
  const n = api.normalizeBestBookmarks({
    totalCount: 20,
    items: [
      { bookmarkId: 1, chapterUid: 5, chapterIdx: 1, markText: ' 句子 ', totalCount: 99, range: 'r1' },
      { bookmarkId: 2, chapterUid: 5, markText: '' }
    ],
    chapters: [{ chapterUid: 5, chapterIdx: 1, title: '第一章' }]
  });
  assert.strictEqual(n.totalCount, 20);
  assert.strictEqual(n.items.length, 1);
  assert.strictEqual(n.items[0].markText, ' 句子 ');
  assert.strictEqual(n.items[0].totalCount, 99);
  assert.strictEqual(n.items[0].range, 'r1');
  assert.strictEqual(n.chapters[0].title, '第一章');
  const fallback = api.normalizeBestBookmarks({ items: [{ markText: 'x' }] });
  assert.strictEqual(fallback.totalCount, 1);
});

test('normalizeUser: 昵称/头像去空白，两者皆空 → null，带签名', () => {
  assert.strictEqual(api.normalizeUser(null), null);
  assert.strictEqual(api.normalizeUser({ name: '  ', avatar: '' }), null);
  const u = api.normalizeUser({ userVid: 7, name: ' 小明 ', avatar: ' https://a/b.png ', signature: '读万卷书' });
  assert.strictEqual(u.name, '小明');
  assert.strictEqual(u.avatar, 'https://a/b.png');
  assert.strictEqual(u.signature, '读万卷书');
  assert.strictEqual(u.userVid, '7');
});

test('mergeIdentity: /user 给昵称头像签名，资深会员标记只取旧路径', () => {
  assert.strictEqual(api.mergeIdentity(null, null), null);
  const both = api.mergeIdentity(
    { userVid: '7', name: '小明', avatar: 'a', signature: 's' },
    { name: '旧名', avatar: 'b', deepV: true, deepVTitle: '资深会员' }
  );
  assert.deepStrictEqual(both, { name: '小明', avatar: 'a', signature: 's', deepV: true, deepVTitle: '资深会员', userVid: '7' });
  const userOnly = api.mergeIdentity({ name: '小明', avatar: 'a', signature: '' }, null);
  assert.strictEqual(userOnly.deepV, false);
  assert.strictEqual(userOnly.signature, '');
  const legacyOnly = api.mergeIdentity(null, { name: '旧名', avatar: 'b', deepV: true, deepVTitle: '资深会员' });
  assert.strictEqual(legacyOnly.name, '旧名');
  assert.strictEqual(legacyOnly.signature, '');
  assert.strictEqual(api.mergeIdentity({}, { name: '', avatar: '', deepV: false }), null);
});

test('normalizeNotebooks: 总笔记数=想法+划线+书签，lastSort 取末条', () => {
  const n = api.normalizeNotebooks({
    totalBookCount: 9, totalNoteCount: 100, hasMore: 1,
    books: [
      { bookId: 1, book: { title: 'A', author: '甲', cover: 'c' }, reviewCount: 2, noteCount: 3, bookmarkCount: 1, readingProgress: 40, sort: 500 },
      { bookId: 2, book: { title: 'B' }, reviewCount: 0, noteCount: 1, sort: 400 },
      { book: { title: '无ID' } }
    ]
  });
  assert.strictEqual(n.books.length, 2);
  assert.strictEqual(n.books[0].bookId, '1');
  assert.strictEqual(n.books[0].totalNotes, 6);
  assert.strictEqual(n.books[0].readingProgress, 40);
  assert.strictEqual(n.hasMore, true);
  assert.strictEqual(n.totalBookCount, 9);
  assert.strictEqual(n.totalNoteCount, 100);
  assert.strictEqual(n.lastSort, 400);
  assert.strictEqual(api.normalizeNotebooks({ books: [] }).lastSort, 0);
  assert.strictEqual(api.normalizeNotebooks(null).hasMore, false);
});

test('normalizeBookmarkList: 划线条目过滤空文本，带章节与书籍头', () => {
  const n = api.normalizeBookmarkList({
    book: { bookId: 11, title: '书', author: '作者', cover: 'cv' },
    chapters: [{ chapterUid: 1, chapterIdx: 0, title: '序' }],
    updated: [
      { bookmarkId: 9, chapterUid: 1, chapterIdx: 0, markText: '句', createTime: 100, range: 'r' },
      { bookmarkId: 10, markText: '' }
    ]
  });
  assert.strictEqual(n.marks.length, 1);
  assert.strictEqual(n.marks[0].bookmarkId, '9');
  assert.strictEqual(n.marks[0].range, 'r');
  assert.strictEqual(n.book.bookId, '11');
  assert.strictEqual(n.chapters[0].title, '序');
});

test('normalizeMyReviews: 拍平外层 review，字段/星数/最后一条 ID', () => {
  const n = api.normalizeMyReviews({
    totalCount: 8, hasMore: 1, synckey: 7,
    reviews: [
      { reviewId: 1, review: { reviewId: 101, content: '想法', abstract: '摘录', range: 'r', chapterUid: 3, chapterIdx: 2, chapterTitle: '第三章', createTime: 100, star: 80, author: { name: '我', avatar: 'av' } } },
      { review: { content: '' } }
    ]
  });
  assert.strictEqual(n.totalCount, 8);
  assert.strictEqual(n.hasMore, true);
  assert.strictEqual(n.synckey, 7);
  assert.strictEqual(n.reviews.length, 1);
  assert.strictEqual(n.reviews[0].reviewId, '101');
  assert.strictEqual(n.reviews[0].abstract, '摘录');
  assert.strictEqual(n.reviews[0].chapterTitle, '第三章');
  assert.strictEqual(n.reviews[0].star, 80);
  assert.strictEqual(n.reviews[0].authorName, '我');
  assert.strictEqual(n.lastReviewId, '101');
  assert.strictEqual(api.normalizeMyReviews({ reviews: [] }).lastReviewId, '');
});

test('normalizeFriends: 书籍字段、用户过滤空名、分页游标', () => {
  const n = api.normalizeFriends({
    synckey: 123, count: 2, hasMore: 1, nextMaxIdx: 15,
    items: [
      { itemId: 5, book: { bookId: 1, title: '书', author: '甲', cover: 'c' }, haveRead: 1, updateTime: 1735660800, users: [{ name: '张三', avatar: 'a' }, { name: '' }] },
      { itemId: 6, book: {} }
    ]
  });
  assert.strictEqual(n.items.length, 1);
  assert.strictEqual(n.items[0].bookId, '1');
  assert.strictEqual(n.items[0].haveRead, true);
  assert.strictEqual(n.items[0].users.length, 1);
  assert.strictEqual(n.items[0].users[0].name, '张三');
  assert.strictEqual(n.hasMore, true);
  assert.strictEqual(n.nextMaxIdx, 15);
  assert.strictEqual(n.synckey, 123);
});

test('normalizeRecommend: 保留 deepLink/readerLink，空 bookId 过滤', () => {
  const n = api.normalizeRecommend({
    books: [
      { bookId: 1, title: '推荐', author: '甲', cover: 'c', intro: '简介', category: '文学', payType: 1, deepLink: 'https://weread.qq.com/web/reader/abc?x=1', readerLink: 'https://weread.qq.com/web/reader/abc' },
      { title: '无ID' }
    ]
  });
  assert.strictEqual(n.books.length, 1);
  assert.strictEqual(n.books[0].bookId, '1');
  assert.strictEqual(n.books[0].intro, '简介');
  assert.strictEqual(n.books[0].deepLink, 'https://weread.qq.com/web/reader/abc?x=1');
  assert.strictEqual(n.books[0].readerLink, 'https://weread.qq.com/web/reader/abc');
});

test('normalizeSimilar: booksimilar 拍平，sessionId/lastIdx/booksHasMore', () => {
  assert.deepStrictEqual(api.normalizeSimilar(null), { sessionId: '', hasMore: false, lastIdx: 0, books: [] });
  const n = api.normalizeSimilar({
    booksimilar: {
      sessionId: 's1', booksHasMore: 1,
      books: [
        { idx: 3, book: { hints: '同作者', bookInfo: { bookId: 1, title: 'A', author: '甲', cover: 'c', payType: 2, deepLink: 'https://weread.qq.com/web/reader/x?v=1', readerLink: 'https://weread.qq.com/web/reader/x' } } },
        { idx: 7, book: { bookInfo: { bookId: 2, title: 'B' } } },
        { idx: 9, book: { bookInfo: {} } }
      ]
    }
  });
  assert.strictEqual(n.sessionId, 's1');
  assert.strictEqual(n.hasMore, true);
  assert.strictEqual(n.lastIdx, 7);
  assert.strictEqual(n.books.length, 2);
  assert.strictEqual(n.books[0].hints, '同作者');
  assert.strictEqual(n.books[0].deepLink, 'https://weread.qq.com/web/reader/x?v=1');
});

test('normalizeSearch: 同名分组并组、组内不去重由上层做、lastIdx 取最大 searchIdx', () => {
  const raw = {
    sid: 'sid1', hasMore: 1,
    results: [
      { title: '三体', scope: 10, scopeCount: 20, books: [
        { searchIdx: 2, readingCount: 5, bookInfo: { bookId: 1, title: '三体', author: '刘', cover: 'c', newRating: 94, newRatingCount: 300, newRatingDetail: { title: '神作' }, deepLink: 'd' } }
      ] },
      { title: '三体', scope: 17, scopeCount: 20, books: [
        { searchIdx: 4, bookInfo: { bookId: 2, title: '三体', author: '刘', soldout: 1 } }
      ] },
      { title: '空组', books: [] },
      { title: '', scope: 6, books: [{ searchIdx: 1, bookInfo: { bookId: 3, title: '作者', type: 6 } }] }
    ]
  };
  const n = api.normalizeSearch(raw);
  assert.strictEqual(n.sid, 'sid1');
  assert.strictEqual(n.hasMore, true);
  assert.strictEqual(n.groups.length, 2);
  assert.strictEqual(n.groups[0].title, '三体');
  assert.strictEqual(n.groups[0].books.length, 2);
  assert.strictEqual(n.groups[0].scopeCount, 20);
  assert.strictEqual(n.groups[0].books[0].rating, 94);
  assert.strictEqual(n.groups[0].books[0].ratingTitle, '神作');
  assert.strictEqual(n.groups[0].books[0].readingCount, 5);
  assert.strictEqual(n.groups[0].books[0].deepLink, 'd');
  assert.strictEqual(n.groups[0].books[1].soldout, true);
  assert.strictEqual(n.lastIdx, 4);
  assert.strictEqual(api.normalizeSearch(null).lastIdx, 0);
});
