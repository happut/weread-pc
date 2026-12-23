// weread-api.js — 主进程：微信读书官方 Agent Gateway 客户端 + 回包归一化
// CommonJS（仅主进程 require）。纯函数可单测；gatewayFetch 懒加载 electron net，不在顶层 require。
'use strict';

const GATEWAY = 'https://i.weread.qq.com/api/agent/gateway';
const SKILL_VERSION = '1.0.7';

// 运行期实际使用的 skill_version。网关在 upgrade_info.latest_version 里给出目标版本，
// 自动跟随并记忆，避免官方后续再发 Skill 版本时打挂取数（只升本地版本号，不依赖下载 SKILL.md）。
let effectiveSkillVersion = SKILL_VERSION;

// 参数平铺在顶层（禁止包进 params）
function buildGatewayBody(apiName, params, version) {
  return Object.assign({ api_name: apiName, skill_version: version || effectiveSkillVersion }, params || {});
}

// 除错误/升级提示外是否还有业务字段（readTimes、bookId 等）
function hasBusinessPayload(json) {
  return Object.keys(json).some(k =>
    k !== 'errcode' && k !== 'errmsg' && k !== 'message' && k !== 'upgrade_info');
}

// 从回包解析应跳转的 skill_version；无需跳转（无提示/已是最新）返回 null
function nextSkillVersion(current, json) {
  const latest = json && json.upgrade_info && json.upgrade_info.latest_version;
  if (!latest || typeof latest !== 'string') return null;
  if (latest === current) return null;
  return latest;
}

// null=正常；{upgrade:message}=需升级 skill_version 且无可用数据；{errcode,message}=业务错误
// 注：网关可能在回包带业务数据的同时附 upgrade_info 提示；此时以数据为准，不拦取数，
// 否则 skill_version 落后一档就会把已取到的统计整包丢掉（表现为统计页闪一下又「未连接」）
function pickError(json) {
  if (!json || typeof json !== 'object') return { errcode: -1, message: '空回包' };
  const code = typeof json.errcode === 'number' ? json.errcode : 0;
  if (code !== 0) return { errcode: code, message: json.errmsg || json.message || ('errcode ' + code) };
  if (json.upgrade_info && json.upgrade_info.message && !hasBusinessPayload(json)) {
    return { upgrade: json.upgrade_info.message };
  }
  return null;
}

// 官方时间戳可能秒或毫秒；统一成键 'YYYY-MM-DD'（本地日）→ 秒数（同键累加）
function toDailyMap(dailyReadTimes) {
  const out = {};
  const src = dailyReadTimes || {};
  for (const k of Object.keys(src)) {
    const n = Number(k);
    if (!isFinite(n)) continue;
    const ms = n > 1e12 ? n : n * 1000;   // >1e12 视为毫秒
    const d = new Date(ms);
    const key = d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
    out[key] = (out[key] || 0) + (Number(src[k]) || 0);
  }
  return out;
}

// annually 的 readTimes 键是月首时间戳 → 'YYYY-MM'
function toMonthMap(monthReadTimes) {
  const out = {};
  const src = monthReadTimes || {};
  for (const k of Object.keys(src)) {
    const n = Number(k);
    if (!isFinite(n)) continue;
    const d = new Date(n > 1e12 ? n : n * 1000);
    const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    out[key] = (out[key] || 0) + (Number(src[k]) || 0);
  }
  return out;
}

// overall 的 readTimes 键是年首时间戳 → 'YYYY'
function toYearMap(yearReadTimes) {
  const out = {};
  const src = yearReadTimes || {};
  for (const k of Object.keys(src)) {
    const n = Number(k);
    if (!isFinite(n)) continue;
    const key = String(new Date(n > 1e12 ? n : n * 1000).getFullYear());
    out[key] = (out[key] || 0) + (Number(src[k]) || 0);
  }
  return out;
}

// 本地日 'YYYY-MM-DD'（Unix 秒/毫秒都接受）
function dateKey(ts) {
  const n = Number(ts) || 0;
  if (!n) return '';
  const d = new Date(n > 1e12 ? n : n * 1000);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// shareInfo：本周期读过/读完数、图书 ID 列表、字数、笔记数（四周期回包都有）
function normalizeShareInfo(share) {
  if (!share || typeof share !== 'object') return null;
  const ids = (arr) => (Array.isArray(arr) ? arr.map(String).filter(Boolean) : []);
  return {
    hadReadingCount: Number(share.hadReadingCount) || 0,
    finishReadingCount: Number(share.finishReadingCount) || 0,
    hadReadingBookIds: ids(share.hadReadingBookIds),
    hadReadingAlbumIds: ids(share.hadReadingAlbumIds),
    finishReadingBookIds: ids(share.finishReadingBookIds),
    finishReadingAlbumIds: ids(share.finishReadingAlbumIds),
    readingWordCount: Number(share.readingWordCount) || 0,
    finishReadingWordCount: Number(share.finishReadingWordCount) || 0,
    notesCount: Number(share.notesCount) || 0,
    totalReadingDay: Number(share.totalReadingDay) || 0
  };
}

// 单次 /readdata/detail → 该周期归一化片段
// 真实回包没有 dailyReadTimes；每日/每月/每年数据都在 readTimes，粒度随 mode 变化：
// weekly/monthly=按天、annually=按月、overall=按年。归一化时打上粒度标签供看板选图。
function normalizeReaddataOne(json, mode) {
  const j = json || {};
  const num = (x) => (typeof x === 'number' ? x : 0);
  const topBooks = (Array.isArray(j.readLongest) ? j.readLongest : []).map(it => {
    const b = (it && it.book) || {};
    return { bookId: String(b.bookId || ''), title: b.title || '', cover: b.cover || '', seconds: num(it && it.readTime) };
  }).filter(x => x.bookId);
  const preference = (Array.isArray(j.preferCategory) ? j.preferCategory : []).map(c => ({
    category: (c && c.categoryTitle) || '', seconds: num(c && c.readingTime),
    count: num(c && c.readingCount), val: num(c && c.val)
  })).filter(x => x.category);
  const rt = j.readTimes || {};
  const granularity = mode === 'annually' ? 'month' : (mode === 'overall' ? 'year' : 'day');
  const readTimes = granularity === 'month' ? toMonthMap(rt) : (granularity === 'year' ? toYearMap(rt) : toDailyMap(rt));
  return {
    seconds: num(j.totalReadTime),
    dayAvgSeconds: num(j.dayAverageReadTime),
    compare: typeof j.compare === 'number' ? j.compare : null,
    readDays: num(j.readDays),
    granularity, readTimes,
    topBooks, preference,
    medals: Array.isArray(j.medals) ? j.medals : [],
    share: normalizeShareInfo(j.shareInfo)
  };
}

// 4 周期片段 → StatsBundle（daily/topBooks/preference/medals 从最先有值的周期取：年>总>月>周）
function assembleStatsBundle(parts) {
  const p = parts || {};
  const modes = ['year', 'overall', 'month', 'week'];
  const mkTotals = (x) => ({
    seconds: (x && x.seconds) || 0,
    dayAvgSeconds: (x && x.dayAvgSeconds) || 0,
    compare: x && typeof x.compare === 'number' ? x.compare : null,
    readDays: (x && x.readDays) || 0
  });
  const pickArr = (f) => { for (const m of modes) { const v = p[m] && p[m][f]; if (Array.isArray(v) && v.length) return v; } return []; };
  const pickNum = (f) => { for (const m of modes) { const v = p[m] && p[m][f]; if (typeof v === 'number' && v > 0) return v; } return 0; };
  // 按天数据只存在于 weekly/monthly；优先 monthly（覆盖整月，含本周）
  const pickByGranularity = (g, pref) => {
    for (const m of pref) { const v = p[m]; if (v && v.granularity === g && v.readTimes && Object.keys(v.readTimes).length) return v.readTimes; }
    for (const m of modes) { const v = p[m]; if (v && v.granularity === g && v.readTimes && Object.keys(v.readTimes).length) return v.readTimes; }
    return {};
  };
  return {
    ok: true, source: 'agent', fetchedAt: Date.now(),
    totals: { week: mkTotals(p.week), month: mkTotals(p.month), year: mkTotals(p.year), overall: mkTotals(p.overall) },
    daily: pickByGranularity('day', ['month', 'week']),
    weekDaily: pickByGranularity('day', ['week']),
    monthBuckets: pickByGranularity('month', ['year']),
    readDays: pickNum('readDays'),
    topBooks: pickArr('topBooks'), preference: pickArr('preference'), medals: pickArr('medals'),
    share: {
      week: (p.week && p.week.share) || null,
      month: (p.month && p.month.share) || null,
      year: (p.year && p.year.share) || null,
      overall: (p.overall && p.overall.share) || null
    }
  };
}

function normalizeBookInfo(json) {
  const j = json || {};
  return {
    bookId: String(j.bookId || ''), title: j.title || '', author: j.author || '',
    translator: j.translator || '', cover: j.cover || '', intro: j.intro || '',
    category: j.category || '', publisher: j.publisher || '', publishTime: j.publishTime || '',
    isbn: j.isbn || '', wordCount: typeof j.wordCount === 'number' ? j.wordCount : 0,
    rating: typeof j.newRating === 'number' ? j.newRating : 0,          // 百分制
    ratingCount: typeof j.newRatingCount === 'number' ? j.newRatingCount : 0,
    deepLink: j.deepLink || ''
  };
}

function normalizeProgress(json) {
  const b = (json && json.book) || {};
  return {
    percent: typeof b.progress === 'number' ? b.progress : 0,           // 0-100 整数，1=1%
    seconds: typeof b.recordReadingTime === 'number' ? b.recordReadingTime : 0,
    lastReadAt: typeof b.updateTime === 'number' ? b.updateTime : 0,
    finishTime: typeof b.finishTime === 'number' ? b.finishTime : 0,
    started: !!b.isStartReading
  };
}

function normalizeReviews(json) {
  const j = json || {};
  const list = Array.isArray(j.reviews) ? j.reviews : [];
  const reviews = list.map(w => {
    const r = (w && w.review && w.review.review) || {};   // 双层嵌套
    const a = r.author || {};
    return {
      reviewId: String(r.reviewId || ''), content: r.content || '',
      star: typeof r.star === 'number' ? r.star : 0,      // 20/40/60/80/100
      authorName: a.name || '', authorAvatar: a.avatar || '',
      createTime: typeof r.createTime === 'number' ? r.createTime : 0
    };
  }).filter(x => x.content || x.reviewId);
  return {
    count: typeof j.reviewsCnt === 'number' ? j.reviewsCnt : reviews.length,
    recommendValue: typeof j.deepVRecommendValue === 'number' ? j.deepVRecommendValue : 0, // 862=86.2%
    reviews
  };
}

function assembleBookBundle(info, progress, reviews, readInfo, hotMarks) {
  return {
    ok: true, source: 'agent', fetchedAt: Date.now(),
    info: info || {}, progress: progress || {},
    communityReviews: (reviews && reviews.reviews) || [],
    reviewsMeta: { count: (reviews && reviews.count) || 0, recommendValue: (reviews && reviews.recommendValue) || 0 },
    myReviews: [],
    readInfo: readInfo || null,
    hotMarks: hotMarks || null
  };
}

// 单书阅读档案：/book/readinfo（字段按数据条件返回，缺失不补造；showDetail=0 时明细可能整体缺省）
function normalizeReadInfo(json) {
  if (!json || typeof json !== 'object') return null;
  const j = json;
  const rd = j.readDetail || {};
  const daily = (Array.isArray(rd.data) ? rd.data : []).map(d => ({
    date: dateKey(d && d.readDate), seconds: Number(d && d.readTime) || 0
  })).filter(x => x.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const pick = (a, b) => (typeof a === 'number' && isFinite(a) ? a : (typeof b === 'number' && isFinite(b) ? b : 0));
  return {
    showSummary: Number(j.showSummary) || 0,
    showDetail: Number(j.showDetail) || 0,
    progress: typeof j.readingProgress === 'number' ? j.readingProgress : null,
    readingTime: pick(rd.totalReadingTime, j.readingTime),
    totalReadDay: pick(rd.totalReadDay, j.totalReadDay),
    continueReadDays: Number(rd.continueReadDays) || 0,
    continueBeginDate: dateKey(rd.continueBeginDate),
    continueEndDate: dateKey(rd.continueEndDate),
    beginReadingDate: dateKey(rd.beginReadingDate || j.readingBookDate),
    lastReadingDate: dateKey(rd.lastReadingDate),
    longestReadingDate: dateKey(rd.longestReadingDate),
    longestReadingTime: Number(rd.longestReadingTime) || 0,
    dayAvgTime: Number(rd.avgReadingTime) || 0,
    daily,
    finishedDate: dateKey(j.finishedDate),
    finishedBookIndex: Number(j.finishedBookIndex) || 0,
    finishedBookCount: Number(j.finishedBookCount) || 0,
    readingBookIndex: Number(j.readingBookIndex) || 0,
    readingBookCount: Number(j.readingBookCount) || 0,
    noteCount: Number(j.noteCount) || 0,
    reviewCount: Number(j.reviewCount) || 0,
    underlineCount: Number(j.underlineCount) || 0,
    markCount: Number(j.markCount) || 0
  };
}

// 热门划线：/book/bestbookmarks（服务端固定前 20 条，按热度排序）
function normalizeBestBookmarks(json) {
  if (!json || typeof json !== 'object') return null;
  const items = (Array.isArray(json.items) ? json.items : []).map(it => ({
    bookmarkId: String((it && it.bookmarkId) || ''),
    chapterUid: Number(it && it.chapterUid) || 0,
    chapterIdx: Number(it && it.chapterIdx) || 0,
    markText: String((it && it.markText) || ''),
    totalCount: Number(it && it.totalCount) || 0,
    range: (it && it.range) || ''
  })).filter(x => x.markText);
  const chapters = (Array.isArray(json.chapters) ? json.chapters : []).map(c => ({
    chapterUid: Number(c && c.chapterUid) || 0,
    chapterIdx: Number(c && c.chapterIdx) || 0,
    title: (c && c.title) || ''
  }));
  return { totalCount: Number(json.totalCount) || items.length, items, chapters };
}

// 自己的昵称/头像只在「个人点评」回包里出现，而 /review/list/mine 必须指定一本书；
// 划线（noteCount）不产生点评，所以只能挑 reviewCount>0 的书，否则拿不到身份。
function pickIdentityBookId(notebooksJson) {
  const books = (notebooksJson && notebooksJson.books) || [];
  const hit = books.find(b => b && Number(b.reviewCount) > 0 && b.bookId);
  return hit ? String(hit.bookId) : '';
}

// /review/list/mine 回包里的 author 就是当前账号自己
function normalizeIdentity(json) {
  const list = (json && json.reviews) || [];
  for (const w of list) {
    const a = (w && w.review && w.review.author) || null;
    if (!a || (!a.name && !a.avatar)) continue;
    return { name: a.name || '', avatar: a.avatar || '', deepV: !!a.isDeepV, deepVTitle: a.deepVTitle || '' };
  }
  return null;
}

// /user：昵称/头像/签名（无资深会员标记）
function normalizeUser(json) {
  const j = json || {};
  const name = String(j.name || '').trim();
  const avatar = String(j.avatar || '').trim();
  if (!name && !avatar) return null;
  return { userVid: String(j.userVid || ''), name, avatar, signature: String(j.signature || '') };
}

// /user 给昵称/头像/签名；资深会员标记仍只有个人点评的 author 带，两者合并
function mergeIdentity(user, legacy) {
  const u = user || null, l = legacy || null;
  if (!u && !l) return null;
  const name = (u && u.name) || (l && l.name) || '';
  const avatar = (u && u.avatar) || (l && l.avatar) || '';
  const deepV = !!(l && l.deepV);
  if (!name && !avatar && !deepV) return null;
  return {
    name, avatar,
    signature: (u && u.signature) || '',
    deepV, deepVTitle: (l && l.deepVTitle) || '',
    userVid: (u && u.userVid) || ''
  };
}

// ---- 笔记（notebooks / bookmarklist / 个人点评）----

// /user/notebooks 分页：count + lastSort（最后一条的 sort）
function normalizeNotebooks(json) {
  const j = json || {};
  const books = (Array.isArray(j.books) ? j.books : []).map(it => {
    const b = (it && it.book) || {};
    const reviewCount = Number(it && it.reviewCount) || 0;
    const noteCount = Number(it && it.noteCount) || 0;
    const bookmarkCount = Number(it && it.bookmarkCount) || 0;
    return {
      bookId: String((it && it.bookId) || b.bookId || ''),
      title: b.title || '', author: b.author || '', cover: b.cover || '',
      reviewCount, noteCount, bookmarkCount,
      totalNotes: reviewCount + noteCount + bookmarkCount,
      readingProgress: Number(it && it.readingProgress) || 0,
      markedStatus: Number(it && it.markedStatus) || 0,
      sort: Number(it && it.sort) || 0
    };
  }).filter(x => x.bookId);
  const last = books[books.length - 1];
  return {
    totalBookCount: Number(j.totalBookCount) || 0,
    totalNoteCount: Number(j.totalNoteCount) || 0,
    hasMore: !!Number(j.hasMore),
    lastSort: last ? last.sort : 0,
    synckey: j.synckey || 0,
    books
  };
}

// /book/bookmarklist：只有划线（书签类型被服务端过滤，拿不到内容）
function normalizeBookmarkList(json) {
  const j = json || {};
  const b = j.book || {};
  const marks = (Array.isArray(j.updated) ? j.updated : []).map(it => ({
    bookmarkId: String((it && it.bookmarkId) || ''),
    chapterUid: Number(it && it.chapterUid) || 0,
    chapterIdx: Number(it && it.chapterIdx) || 0,
    markText: String((it && it.markText) || ''),
    createTime: Number(it && it.createTime) || 0,
    range: (it && it.range) || ''
  })).filter(x => x.markText);
  const chapters = (Array.isArray(j.chapters) ? j.chapters : []).map(c => ({
    chapterUid: Number(c && c.chapterUid) || 0,
    chapterIdx: Number(c && c.chapterIdx) || 0,
    title: (c && c.title) || ''
  }));
  return {
    marks, chapters,
    book: { bookId: String(b.bookId || ''), title: b.title || '', author: b.author || '', cover: b.cover || '' }
  };
}

// /review/list/mine：想法/点评（外层 {reviewId, review}，review 内含 author）
function normalizeMyReviews(json) {
  const j = json || {};
  const reviews = (Array.isArray(j.reviews) ? j.reviews : []).map(w => {
    const r = (w && w.review) || {};
    const a = r.author || {};
    return {
      reviewId: String(r.reviewId || (w && w.reviewId) || ''),
      content: r.content || '', abstract: r.abstract || '', range: r.range || '',
      chapterUid: Number(r.chapterUid) || 0,
      chapterIdx: Number(r.chapterIdx) || 0,
      chapterTitle: r.chapterTitle || r.chapterName || '',
      createTime: Number(r.createTime) || 0,
      star: typeof r.star === 'number' ? r.star : 0,
      authorName: a.name || '', authorAvatar: a.avatar || ''
    };
  }).filter(x => x.content || x.abstract || x.reviewId);
  const last = reviews[reviews.length - 1];
  return {
    totalCount: Number(j.totalCount) || 0,
    hasMore: !!Number(j.hasMore),
    synckey: j.synckey || 0,
    reviews,
    lastReviewId: last ? last.reviewId : ''
  };
}

// ---- 发现（朋友在读 / 推荐 / 相似 / 搜索）----

function normalizeFriends(json) {
  const j = json || {};
  const items = (Array.isArray(j.items) ? j.items : []).map(it => {
    const b = (it && it.book) || {};
    const users = (Array.isArray(it && it.users) ? it.users : []).map(u => ({
      name: (u && u.name) || '', avatar: (u && u.avatar) || ''
    })).filter(u => u.name);
    return {
      itemId: String((it && it.itemId) || ''),
      bookId: String(b.bookId || ''),
      title: b.title || '', author: b.author || '', cover: b.cover || '',
      haveRead: !!Number(it && it.haveRead),
      updateTime: Number(it && it.updateTime) || 0,
      users
    };
  }).filter(x => x.bookId || x.title);
  return {
    synckey: j.synckey || 0,
    count: Number(j.count) || items.length,
    hasMore: !!Number(j.hasMore),
    nextMaxIdx: Number(j.nextMaxIdx) || 0,
    items
  };
}

function normalizeRecommend(json) {
  const j = json || {};
  const books = (Array.isArray(j.books) ? j.books : []).map(b => ({
    bookId: String((b && b.bookId) || ''),
    title: (b && b.title) || '', author: (b && b.author) || '', cover: (b && b.cover) || '',
    intro: (b && b.intro) || '', category: (b && b.category) || '',
    payType: Number(b && b.payType) || 0,
    deepLink: (b && b.deepLink) || '', readerLink: (b && b.readerLink) || ''
  })).filter(x => x.bookId);
  return { books };
}

function normalizeSimilar(json) {
  const body = (json && json.booksimilar) || {};
  const books = (Array.isArray(body.books) ? body.books : []).map(it => {
    const b = (it && it.book) || {};
    const bi = b.bookInfo || {};
    return {
      idx: Number(it && it.idx) || 0,
      bookId: String(bi.bookId || ''),
      title: bi.title || '', author: bi.author || '', cover: bi.cover || '',
      payType: Number(bi.payType) || 0,
      hints: b.hints || '',
      deepLink: bi.deepLink || '', readerLink: bi.readerLink || ''
    };
  }).filter(x => x.bookId);
  const last = books[books.length - 1];
  return {
    sessionId: body.sessionId || '',
    hasMore: !!Number(body.booksHasMore),
    lastIdx: last ? last.idx : 0,
    books
  };
}

function normalizeSearch(json) {
  const j = json || {};
  const rawGroups = Array.isArray(j.results) ? j.results : [];
  const merged = [];
  const byTitle = {};
  for (const g of rawGroups) {
    const list = (Array.isArray(g && g.books) ? g.books : []).map(it => {
      const bi = (it && it.bookInfo) || {};
      const rd = bi.newRatingDetail || {};
      return {
        searchIdx: Number(it && it.searchIdx) || 0,
        bookId: String(bi.bookId || ''),
        title: bi.title || '', author: bi.author || '', cover: bi.cover || '',
        intro: bi.intro || '', category: bi.category || '', publisher: bi.publisher || '',
        soldout: !!Number(bi.soldout),
        payType: Number(bi.payType) || 0,
        readingCount: Number(it && it.readingCount) || 0,
        rating: typeof bi.newRating === 'number' ? bi.newRating : 0,
        ratingCount: typeof bi.newRatingCount === 'number' ? bi.newRatingCount : 0,
        ratingTitle: rd.title || '',
        deepLink: bi.deepLink || '', readerLink: bi.readerLink || ''
      };
    }).filter(x => x.bookId);
    if (!list.length) continue;
    const title = (g && g.title) || '';
    const key = title || ('scope-' + ((g && g.scope) || 0));
    if (!byTitle[key]) {
      byTitle[key] = { title, scope: Number(g && g.scope) || 0, scopeCount: Number(g && g.scopeCount) || 0, books: [] };
      merged.push(byTitle[key]);
    }
    byTitle[key].books.push.apply(byTitle[key].books, list);
  }
  let lastIdx = 0;
  for (const g of merged) for (const b of g.books) if (b.searchIdx > lastIdx) lastIdx = b.searchIdx;
  return { sid: j.sid || '', hasMore: !!Number(j.hasMore), groups: merged, lastIdx };
}

// ---- 网络（不写单测）----
// depth：防递归死循环（版本跳转最多重试 1 次）
async function gatewayFetch(key, apiName, params, version, depth) {
  const { net } = require('electron');   // 懒加载：主进程运行时才有
  const d = depth || 0;
  const ver = version || effectiveSkillVersion;
  const res = await net.fetch(GATEWAY, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(buildGatewayBody(apiName, params, ver))
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (_) {}

  // 兼容官方 Skill 升级：记住 latest_version；若本包无业务数据则用新版本号立刻重取一次
  const bump = nextSkillVersion(ver, json);
  if (bump) {
    effectiveSkillVersion = bump;
    if (d < 1 && !hasBusinessPayload(json)) {
      return gatewayFetch(key, apiName, params, bump, d + 1);
    }
  }

  const err = pickError(json);
  if (err) { const e = new Error(err.upgrade ? ('需升级: ' + err.upgrade) : (err.message || 'gateway error')); e.detail = err; throw e; }
  return json;
}

function getSkillVersion() { return effectiveSkillVersion; }

async function fetchStatsBundle(key) {
  const modes = { week: 'weekly', month: 'monthly', year: 'annually', overall: 'overall' };
  const parts = {};
  for (const k of Object.keys(modes)) {
    try { parts[k] = normalizeReaddataOne(await gatewayFetch(key, '/readdata/detail', { mode: modes[k] }), modes[k]); }
    catch (_) { parts[k] = null; }   // 单周期失败不拖垮整体
  }
  if (!parts.week && !parts.month && !parts.year && !parts.overall) throw new Error('readdata 全部失败');
  return assembleStatsBundle(parts);
}

async function fetchBookBundle(key, bookId) {
  const [info, progress, reviews, readInfo, hotMarks] = await Promise.all([
    gatewayFetch(key, '/book/info', { bookId }).then(normalizeBookInfo).catch(() => null),
    gatewayFetch(key, '/book/getprogress', { bookId }).then(normalizeProgress).catch(() => null),
    gatewayFetch(key, '/review/list', { bookId, reviewListType: 1, count: 10 }).then(normalizeReviews).catch(() => null),
    gatewayFetch(key, '/book/readinfo', { bookId }).then(normalizeReadInfo).catch(() => null),
    gatewayFetch(key, '/book/bestbookmarks', { bookId }).then(normalizeBestBookmarks).catch(() => null)
  ]);
  if (!info && !progress && !reviews && !readInfo && !hotMarks) throw new Error('book 全部失败');
  return assembleBookBundle(info, progress, reviews, readInfo, hotMarks);
}

async function fetchBestBookmarks(key, bookId, chapterUid) {
  const params = { bookId: String(bookId || '') };
  if (Number(chapterUid) > 0) params.chapterUid = Number(chapterUid);
  return normalizeBestBookmarks(await gatewayFetch(key, '/book/bestbookmarks', params));
}

// 两次调用换一次身份：笔记本概览挑一本有点评的书 → 取该书的个人点评作者（即自己）
async function fetchLegacyIdentity(key) {
  const notebooks = await gatewayFetch(key, '/user/notebooks', { count: 50 }).catch(() => null);
  const bookId = pickIdentityBookId(notebooks);
  if (!bookId) return null;
  const mine = await gatewayFetch(key, '/review/list/mine', { bookid: bookId, count: 5 }).catch(() => null);
  return normalizeIdentity(mine);
}

// 优先 /user（1 次调用拿昵称/头像/签名）；资深会员标记仍只在个人点评里，并行走旧路径兜底
async function fetchIdentity(key) {
  const [user, legacy] = await Promise.all([
    gatewayFetch(key, '/user', {}).then(normalizeUser).catch(() => null),
    fetchLegacyIdentity(key).catch(() => null)
  ]);
  return mergeIdentity(user, legacy);
}

async function fetchNotebooksPage(key, opts) {
  const o = opts || {};
  const params = { count: Math.min(100, Math.max(1, Number(o.count) || 30)) };
  if (Number(o.lastSort) > 0) params.lastSort = Number(o.lastSort);
  return normalizeNotebooks(await gatewayFetch(key, '/user/notebooks', params));
}

// 单书全部笔记：划线 + 想法/点评 并行
async function fetchMyNotes(key, bookId) {
  const [marks, reviews] = await Promise.all([
    gatewayFetch(key, '/book/bookmarklist', { bookId }).then(normalizeBookmarkList).catch(() => null),
    gatewayFetch(key, '/review/list/mine', { bookid: bookId, count: 100 }).then(normalizeMyReviews).catch(() => null)
  ]);
  if (!marks && !reviews) throw new Error('笔记全部失败');
  return {
    ok: true, fetchedAt: Date.now(),
    marks: marks ? marks.marks : [],
    chapters: marks ? marks.chapters : [],
    book: marks ? marks.book : {},
    reviews: reviews ? reviews.reviews : [],
    totalCount: reviews ? reviews.totalCount : 0,
    hasMore: reviews ? reviews.hasMore : false
  };
}

// 年度读完书单：annually + 该年 baseTime（年初 00:00 秒）
async function fetchYearBooks(key, year) {
  const y = Number(year) || new Date().getFullYear();
  const baseTime = Math.floor(new Date(y, 0, 1, 0, 0, 0).getTime() / 1000);
  const json = await gatewayFetch(key, '/readdata/detail', { mode: 'annually', baseTime });
  const one = normalizeReaddataOne(json, 'annually');
  return { year: y, seconds: one.seconds, readDays: one.readDays, share: one.share };
}

// 批量取书信息（补年度书单里不在书架缓存的条目），带并发上限
async function fetchBookInfos(key, ids) {
  const list = (Array.isArray(ids) ? ids : []).map(String).filter(Boolean).slice(0, 60);
  const out = {};
  let cursor = 0;
  async function worker() {
    while (cursor < list.length) {
      const id = list[cursor++];
      const info = await gatewayFetch(key, '/book/info', { bookId: id }).then(normalizeBookInfo).catch(() => null);
      if (info) out[id] = info;
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker));
  return out;
}

// 朋友在读：翻页传 maxIdx=nextMaxIdx；刷新传 synckey（不带 maxIdx）
async function fetchFriends(key, opts) {
  const o = opts || {};
  const params = { count: Math.min(50, Math.max(1, Number(o.count) || 20)) };
  if (o.synckey) params.synckey = Number(o.synckey);
  else if (Number(o.maxIdx) > 0) params.maxIdx = Number(o.maxIdx);
  return normalizeFriends(await gatewayFetch(key, '/discover/interact/type3', params));
}

async function fetchRecommend(key, opts) {
  const o = opts || {};
  const params = {
    context: String(o.context || '为我推荐好书'),
    count: Math.min(30, Math.max(1, Number(o.count) || 12))
  };
  if (Number(o.maxIdx) > 0) params.maxIdx = Number(o.maxIdx);
  return normalizeRecommend(await gatewayFetch(key, '/book/recommend', params));
}

async function fetchSimilar(key, opts) {
  const o = opts || {};
  const bookId = String(o.bookId || '');
  if (!bookId) throw new Error('bookId 为空');
  const params = {
    bookId,
    context: String(o.context || '为我推荐相似书籍'),
    count: Math.min(30, Math.max(1, Number(o.count) || 12)),
    maxIdx: Math.max(0, Number(o.maxIdx) || 0)
  };
  if (o.sessionId) params.sessionId = String(o.sessionId);
  return normalizeSimilar(await gatewayFetch(key, '/book/similar', params));
}

const SEARCH_SCOPES = [0, 10, 16, 14, 6, 12, 13, 2, 4];

async function fetchSearch(key, opts) {
  const o = opts || {};
  const keyword = String(o.keyword || '').trim();
  if (!keyword) throw new Error('关键词为空');
  const scope = SEARCH_SCOPES.indexOf(o.scope) >= 0 ? o.scope : 10;
  const params = { keyword, context: String(o.context || ('帮我搜索：' + keyword)), scope };
  if (Number(o.maxIdx) > 0) params.maxIdx = Number(o.maxIdx);
  return normalizeSearch(await gatewayFetch(key, '/store/search', params));
}

module.exports = {
  GATEWAY, SKILL_VERSION,
  buildGatewayBody, pickError, nextSkillVersion, hasBusinessPayload, getSkillVersion,
  toDailyMap, toMonthMap, toYearMap, normalizeShareInfo,
  normalizeReaddataOne, assembleStatsBundle,
  normalizeBookInfo, normalizeProgress, normalizeReviews, assembleBookBundle,
  normalizeReadInfo, normalizeBestBookmarks,
  pickIdentityBookId, normalizeIdentity, normalizeUser, mergeIdentity,
  normalizeNotebooks, normalizeBookmarkList, normalizeMyReviews,
  normalizeFriends, normalizeRecommend, normalizeSimilar, normalizeSearch,
  gatewayFetch, fetchStatsBundle, fetchBookBundle, fetchBestBookmarks, fetchIdentity,
  fetchNotebooksPage, fetchMyNotes, fetchYearBooks, fetchBookInfos,
  fetchFriends, fetchRecommend, fetchSimilar, fetchSearch
};
