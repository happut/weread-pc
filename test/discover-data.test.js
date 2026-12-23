const test = require('node:test');
const assert = require('node:assert');
const D = require('../discover-data.js');

test('contextFor*: 由界面意图生成用户问题描述', () => {
  assert.strictEqual(D.contextForSearch('  三体 '), '帮我搜索：三体');
  assert.strictEqual(D.contextForRecommend(), '为我推荐好书');
  assert.strictEqual(D.contextForSimilar('三体'), '为《三体》推荐相似书籍');
});

test('decorateFriends: 补本地日期字段并数值化游标', () => {
  const r = D.decorateFriends({
    synckey: '9', hasMore: 1, nextMaxIdx: '12',
    items: [{ itemId: 'i1', updateTime: 1735660800, users: [] }]
  });
  assert.strictEqual(r.synckey, 9);
  assert.strictEqual(r.hasMore, true);
  assert.strictEqual(r.nextMaxIdx, 12);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(r.items[0].date));
  const empty = D.decorateFriends(null);
  assert.deepStrictEqual(empty.items, []);
  assert.strictEqual(empty.hasMore, false);
});

test('ratingText: 百分制 → 一位小数 + 评语', () => {
  assert.strictEqual(D.ratingText({ rating: 94, ratingTitle: '神作' }), '9.4 · 神作');
  assert.strictEqual(D.ratingText({ rating: 80 }), '8.0');
  assert.strictEqual(D.ratingText({ rating: 0 }), '');
  assert.strictEqual(D.ratingText(null), '');
});

test('readerUrlOf: deepLink 的 v 参数优先，其次 https readerLink，其余返回空', () => {
  assert.strictEqual(D.readerUrlOf({ deepLink: 'https://weread.qq.com/web/bookDetail/abc?x=1&v=xyz' }), 'https://weread.qq.com/web/reader/xyz');
  assert.strictEqual(D.readerUrlOf({ deepLink: 'https://weread.qq.com/web/bookDetail/abc' }), '');
  assert.strictEqual(D.readerUrlOf({ readerLink: 'https://weread.qq.com/web/reader/abc' }), 'https://weread.qq.com/web/reader/abc');
  assert.strictEqual(D.readerUrlOf({ readerLink: 'http://insecure/x' }), '');
  assert.strictEqual(D.readerUrlOf({}), '');
});

test('shelfLikeVM: 产出可喂给 openBook 的书架书 VM', () => {
  const vm = D.shelfLikeVM({
    bookId: 'b1', title: '书', author: '甲', cover: 'c', category: '文学',
    deepLink: 'https://weread.qq.com/web/bookDetail/abc?v=xyz', readingCount: 5, soldout: true
  });
  assert.strictEqual(vm.bookId, 'b1');
  assert.strictEqual(vm.progress, 0);
  assert.strictEqual(vm.finished, false);
  assert.strictEqual(vm.readerUrl, 'https://weread.qq.com/web/reader/xyz');
  assert.strictEqual(vm.category, '文学');
});

test('appendUnique: 按 key 去重追加，空 key 跳过', () => {
  const out = D.appendUnique([{ bookId: 'a' }, { bookId: 'b' }], [{ bookId: 'b' }, { bookId: 'c' }, { bookId: '' }]);
  assert.deepStrictEqual(out.map(x => x.bookId), ['a', 'b', 'c']);
  assert.deepStrictEqual(D.appendUnique([{ itemId: '1' }], [{ itemId: '1' }, { itemId: '2' }], 'itemId').length, 2);
});

test('mergeSearchGroups: 同名组跨页合并、组内去重、scopeCount 取大、空组丢弃', () => {
  const prev = [
    { title: '三体', scope: 10, scopeCount: 20, books: [{ bookId: '1' }, { bookId: '2' }] },
    { title: '书单', scope: 13, scopeCount: 5, books: [{ bookId: 'g1' }] }
  ];
  const next = [
    { title: '三体', scope: 17, scopeCount: 25, books: [{ bookId: '2' }, { bookId: '3' }] },
    { title: '作者', scope: 6, scopeCount: 3, books: [{ bookId: 'a1' }] }
  ];
  const merged = D.mergeSearchGroups(prev, next);
  assert.deepStrictEqual(merged.map(g => g.title), ['三体', '书单', '作者']);
  assert.deepStrictEqual(merged[0].books.map(b => b.bookId), ['1', '2', '3']);
  assert.strictEqual(merged[0].scopeCount, 25);
  assert.strictEqual(prev[0].books.length, 2);   // 不改原数据
  assert.deepStrictEqual(D.mergeSearchGroups([], [{ title: 'x', books: [] }]), []);
});
