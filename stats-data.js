// stats-data.js — 纯函数：StatsBundle（weread-api 归一化）→ 看板视图模型
(function (root) {
  'use strict';

  const LEVEL_BOUNDS = [900, 1800, 3600]; // 0=0 / <15min=1 / <30min=2 / <60min=3 / ≥60min=4
  const MONTH_BOUNDS = [3600 * 5, 3600 * 15, 3600 * 30]; // 月格：<5h=1 / <15h=2 / <30h=3 / ≥30h=4
  function levelOf(seconds) {
    const s = Number(seconds) || 0;
    if (s <= 0) return 0;
    if (s < LEVEL_BOUNDS[0]) return 1;
    if (s < LEVEL_BOUNDS[1]) return 2;
    if (s < LEVEL_BOUNDS[2]) return 3;
    return 4;
  }
  function levelOfMonth(seconds) {
    const s = Number(seconds) || 0;
    if (s <= 0) return 0;
    if (s < MONTH_BOUNDS[0]) return 1;
    if (s < MONTH_BOUNDS[1]) return 2;
    if (s < MONTH_BOUNDS[2]) return 3;
    return 4;
  }
  function secToHours(seconds) { return Math.round((Number(seconds) || 0) / 3600); }
  function secToHours1(seconds) { return Math.round((Number(seconds) || 0) / 3600 * 10) / 10; }
  // 含分钟的可读时长：90m→'1h30m'、45m→'45m'、0→'0m'
  function fmtDur(seconds) {
    const m = Math.round((Number(seconds) || 0) / 60);
    if (m <= 0) return '0m';
    const h = Math.floor(m / 60);
    const mm = m % 60;
    if (h <= 0) return mm + 'm';
    return mm > 0 ? h + 'h' + mm + 'm' : h + 'h';
  }
  // 字数：276048 → '27.6万字'；小值按字
  function fmtWords(n) {
    const w = Number(n) || 0;
    if (w <= 0) return '0';
    if (w >= 100000000) return (Math.round(w / 10000000) / 10) + '亿字';
    return w >= 10000 ? (Math.round(w / 1000) / 10) + '万字' : w + '字';
  }
  function localDay(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dayBefore(key) { const p = String(key).split('-').map(Number); return localDay(new Date(p[0], p[1] - 1, p[2] - 1)); }
  function isNextDay(a, b) { return dayBefore(b) === a; }

  // ①a 年热力（按月）：最近一年 = 截止 (year,month) 的回溯 12 格，缺失月=0
  // 网关 annually 只给自然年按月粒度，故去年月份无数据为 0；全年逐日数据不存在
  // 三种 builder 统一输出 cell：{key,label,seconds,hours,text,level,isCurrent}，热力图与柱状图共用
  function buildMonthHeat(monthBuckets, year, month) {
    const map = monthBuckets || {};
    const now = new Date();
    const ey = Number(year) || now.getFullYear();
    const em = Number(month) || (now.getMonth() + 1);
    const curKey = localDay(now).slice(0, 7);
    const cells = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(ey, em - 1 - i, 1);
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      const seconds = Number(map[key]) || 0;
      cells.push({ key: key, label: String(d.getMonth() + 1), seconds: seconds, hours: secToHours(seconds), text: fmtDur(seconds), level: levelOfMonth(seconds), isCurrent: key === curKey });
    }
    return cells;
  }

  // ①b 月热力（按天）：daily {'YYYY-MM-DD':sec} → 该月每日单元，缺失日=0
  function buildDayHeat(daily, year, month, todayStr) {
    const map = daily || {};
    const y = Number(year) || new Date().getFullYear();
    const mo = Number(month) || (new Date().getMonth() + 1);
    const today = todayStr || localDay(new Date());
    const cells = [];
    const d = new Date(y, mo - 1, 1);
    const end = new Date(y, mo, 0);
    while (d <= end) {
      const key = localDay(d);
      const seconds = Number(map[key]) || 0;
      cells.push({ key: key, label: String(d.getDate()), seconds: seconds, hours: secToHours1(seconds), text: fmtDur(seconds), level: levelOf(seconds), isCurrent: key === today });
      d.setDate(d.getDate() + 1);
    }
    return cells;
  }

  // ①c 本周按天（周一~周日 7 格）；daily 只覆盖本月，跨月周的历史天为 0
  function buildWeekDays(daily, todayStr) {
    const map = daily || {};
    const today = todayStr || localDay(new Date());
    const p = String(today).split('-').map(Number);
    const dow = (new Date(p[0], p[1] - 1, p[2]).getDay() + 6) % 7;   // 周一=0
    const labels = ['一', '二', '三', '四', '五', '六', '日'];
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(p[0], p[1] - 1, p[2] - dow + i);
      const key = localDay(d);
      const seconds = Number(map[key]) || 0;
      cells.push({ key: key, label: labels[i], seconds: seconds, hours: secToHours1(seconds), text: fmtDur(seconds), level: levelOf(seconds), isCurrent: key === today });
    }
    return cells;
  }

  // ①d 阅读日历（GitHub 风格，近一年按天）：53 周 × 7 行，列优先（每周一~周日）
  // 网关单次只回本月逐日，故 daily 由 renderer 跨次累积（本地历史 ∪ 本次 daily/weekDaily）
  // 缺失日=0（未记录），未来日淡化；today 高亮。月份标注取每周周一所在月，月变化时落一标
  function buildYearCalendar(daily, todayStr) {
    const map = daily || {};
    const today = todayStr || localDay(new Date());
    const tp = String(today).split('-').map(Number);
    const anchor = new Date(tp[0], tp[1] - 1, tp[2]);
    const weeks = 53;
    const dow = (anchor.getDay() + 6) % 7;                 // 周一=0
    const startMon = new Date(anchor);
    startMon.setDate(anchor.getDate() - dow - (weeks - 1) * 7);
    const cells = [];
    const months = [];
    let prevM = -1, readDays = 0, totalSeconds = 0;
    const cur = new Date(startMon);
    for (let w = 0; w < weeks; w++) {
      const m = cur.getMonth();
      if (m !== prevM) { months.push({ week: w, label: (m + 1) + '月' }); prevM = m; }
      for (let r = 0; r < 7; r++) {
        const key = localDay(cur);
        const future = cur > anchor;
        const seconds = future ? 0 : (Number(map[key]) || 0);
        if (!future && seconds > 0) { readDays += 1; totalSeconds += seconds; }
        cells.push({
          key: key, label: String(cur.getDate()), seconds: seconds,
          hours: secToHours1(seconds), text: fmtDur(seconds),
          level: future ? 0 : levelOf(seconds), isCurrent: key === today, future: future
        });
        cur.setDate(cur.getDate() + 1);
      }
    }
    return {
      weeks: weeks, cells: cells, months: months,
      readDays: readDays, totalSeconds: totalSeconds, totalText: fmtDur(totalSeconds),
      startKey: localDay(startMon), endKey: today
    };
  }

  // ② 指标卡四槽：随维度取该周期 totals
  const DIM_LABEL = { week: '本周', month: '本月', year: '今年' };
  const DIM_COMPARE = { week: '环比上周', month: '环比上月', year: '环比去年' };
  function normDim(dim) { return (dim === 'week' || dim === 'year') ? dim : 'month'; }
  function buildMetric(totals, dim) {
    const d = normDim(dim);
    const t = (totals || {})[d] || {};
    return {
      dim: d, label: DIM_LABEL[d],
      totalText: fmtDur(t.seconds), dayAvgText: fmtDur(t.dayAvgSeconds),
      compare: typeof t.compare === 'number' ? t.compare : null, compareLabel: DIM_COMPARE[d],
      readDays: t.readDays || 0
    };
  }
  function hasKeys(obj) { return !!obj && Object.keys(obj).length > 0; }

  // ③ 阅读偏好：Agent preferCategory 主；空则退化 shelf allBooks.category×readingTime（best-effort）
  function preferenceFromShelf(shelfVM) {
    const books = (shelfVM && shelfVM.allBooks) || [];
    const agg = {};
    for (const b of books) {
      if (!b.category) continue;
      agg[b.category] = (agg[b.category] || 0) + (Number(b.readingTime) || 0);
    }
    return Object.keys(agg).map(c => ({ category: c, seconds: agg[c] }));
  }
  function buildPreference(preference, shelfVM) {
    let rows = (preference || []).map(p => ({ category: p.category, seconds: Number(p.seconds) || 0 }));
    if (!rows.length && shelfVM) rows = preferenceFromShelf(shelfVM);
    const total = rows.reduce((a, r) => a + r.seconds, 0);
    return rows.filter(r => r.category && r.seconds > 0)
      .sort((a, b) => b.seconds - a.seconds).slice(0, 8)
      .map(r => ({ category: r.category, seconds: r.seconds, percent: total > 0 ? Math.round(r.seconds / total * 100) : 0 }));
  }

  // ④ 读最久 TOP5：Agent readLongest 主；空则退化 shelf allBooks.readingTime 降序
  function buildTopBooks(topBooks, shelfVM) {
    let rows = (topBooks || []).map(t => ({ bookId: t.bookId, title: t.title, cover: t.cover, seconds: Number(t.seconds) || 0 }));
    if (!rows.length && shelfVM) {
      rows = ((shelfVM && shelfVM.allBooks) || [])
        .filter(b => (Number(b.readingTime) || 0) > 0)
        .map(b => ({ bookId: b.bookId, title: b.title, cover: b.cover, seconds: Number(b.readingTime) || 0 }));
    }
    return rows.sort((a, b) => b.seconds - a.seconds).slice(0, 5)
      .map(r => ({ bookId: r.bookId, title: r.title, cover: r.cover, hours: secToHours1(r.seconds) }));
  }

  // ⑥ 连续打卡：seconds>0=打卡；当前连续从 today（未打卡则昨天）往回数
  function buildStreak(daily, readDays, todayStr) {
    const map = daily || {};
    const days = Object.keys(map).filter(k => (Number(map[k]) || 0) > 0).sort();
    let longest = 0, run = 0, prev = null;
    for (const k of days) {
      run = (prev && isNextDay(prev, k)) ? run + 1 : 1;
      if (run > longest) longest = run;
      prev = k;
    }
    const today = todayStr || localDay(new Date());
    let cursor = (Number(map[today]) || 0) > 0 ? today : dayBefore(today);
    let current = 0;
    while ((Number(map[cursor]) || 0) > 0) { current += 1; cursor = dayBefore(cursor); }
    return { current: current, longest: longest, readDays: Number(readDays) || 0 };
  }

  // 勋章去重：网关按年重复下发同名勋章，压成 {title,count}
  function dedupeMedals(medals) {
    const order = [];
    const counts = {};
    for (const m of (medals || [])) {
      const t = ((m && m.title) || '').trim();
      if (!t) continue;
      if (!counts[t]) { counts[t] = 0; order.push(t); }
      counts[t] += 1;
    }
    return order.map(t => ({ title: t, count: counts[t] }));
  }

  // ②b 周期共享概览（读过/读完/字数/笔记），来自 /readdata/detail 的 shareInfo
  function buildShare(share) {
    if (!share || typeof share !== 'object') return null;
    return {
      readCount: Number(share.hadReadingCount) || 0,
      finishCount: Number(share.finishReadingCount) || 0,
      wordCount: Number(share.readingWordCount) || 0,
      wordText: fmtWords(share.readingWordCount),
      finishWordCount: Number(share.finishReadingWordCount) || 0,
      finishWordText: fmtWords(share.finishReadingWordCount),
      notesCount: Number(share.notesCount) || 0
    };
  }

  // 年度读完书单：该年 shareInfo.finishReadingBookIds × 书籍信息 map
  function buildYearBooksVM(share, infos, year) {
    const s = share || {};
    const map = infos || {};
    const ids = Array.isArray(s.finishReadingBookIds) ? s.finishReadingBookIds.map(String) : [];
    const seen = {};
    const books = [];
    for (const id of ids) {
      if (!id || seen[id]) continue;
      seen[id] = true;
      const info = map[id] || map[Number(id)] || {};
      books.push({
        bookId: id,
        title: info.title || '',
        author: info.author || '',
        cover: info.cover || ''
      });
    }
    return {
      year: Number(year) || new Date().getFullYear(),
      total: Number(s.finishReadingCount) || books.length,
      readCount: Number(s.hadReadingCount) || 0,
      wordText: fmtWords(s.finishReadingWordCount),
      books
    };
  }

  // 总装：StatsBundle + 可选 shelfVM + 维度 → 看板视图模型
  // metricByDim/cellsByDim 全量带出，切维度时 withDim 本地派生，不重新请求
  function buildStatsViewModel(bundle, shelfVM, year, dim) {
    const b = bundle || {};
    const y = Number(year) || new Date().getFullYear();
    const now = new Date();
    const curMonth = (y === now.getFullYear()) ? (now.getMonth() + 1) : 1;
    const connected = !!(b.ok && b.source === 'agent');
    const d0 = normDim(dim);
    const cellsByDim = connected ? {
      week: buildWeekDays(hasKeys(b.weekDaily) ? b.weekDaily : b.daily),
      month: buildDayHeat(b.daily, y, curMonth),
      year: buildMonthHeat(b.monthBuckets)
    } : { week: [], month: [], year: [] };
    const metricByDim = {
      week: buildMetric(b.totals, 'week'),
      month: buildMetric(b.totals, 'month'),
      year: buildMetric(b.totals, 'year')
    };
    const shareByDim = {
      week: buildShare(b.share && b.share.week),
      month: buildShare(b.share && b.share.month),
      year: buildShare(b.share && b.share.year)
    };
    return {
      connected: connected,
      fetchedAt: b.fetchedAt || null,
      year: y,
      dim: d0,
      metricByDim: metricByDim, metric: metricByDim[d0],
      shareByDim: shareByDim, share: shareByDim[d0],
      cellsByDim: cellsByDim, cells: cellsByDim[d0],
      heatMonth: curMonth,
      preference: buildPreference(b.preference, shelfVM),   // 退化仍可用
      topBooks: buildTopBooks(b.topBooks, shelfVM),          // 退化仍可用
      streak: connected ? buildStreak(b.daily, b.readDays) : { current: 0, longest: 0, readDays: 0 },
      medals: dedupeMedals(b.medals)
    };
  }

  // ⑦ 侧栏阅读时长：从看板 VM 派生 今日/本周/本月，不额外请求
  // 今日按日期 key 匹配（缓存里的 isCurrent 可能指向旧日期）；月格没覆盖到就查周格，都没有计 0
  function buildSideReadTime(vm, todayStr) {
    if (!vm || !vm.connected) return null;
    const today = todayStr || localDay(new Date());
    const byDim = vm.cellsByDim || {};
    const cell = (byDim.month || []).find(c => c.key === today) || (byDim.week || []).find(c => c.key === today);
    const m = vm.metricByDim || {};
    return {
      todayText: cell ? cell.text : '0m',
      todaySeconds: cell ? (Number(cell.seconds) || 0) : 0,
      weekText: (m.week && m.week.totalText) || '0m',
      monthText: (m.month && m.month.totalText) || '0m',
      fetchedAt: vm.fetchedAt || null
    };
  }

  // ⑦b 每日目标进度：goal<=0 视为关闭返回 null；percent 封顶 100，done=今日分钟≥目标
  function buildGoalProgress(todaySeconds, goalMinutes) {
    const goal = Number(goalMinutes) || 0;
    if (goal <= 0) return null;
    const todayMinutes = Math.round((Number(todaySeconds) || 0) / 60);
    return {
      goalMinutes: goal,
      todayMinutes: todayMinutes,
      percent: Math.min(100, Math.round(todayMinutes / goal * 100)),
      done: todayMinutes >= goal,
      remaining: Math.max(0, goal - todayMinutes)
    };
  }

  // 切维度：浅拷贝换 dim/metric/cells/share（缓存 vm 也适用）
  function withDim(vm, dim) {
    const d = normDim(dim);
    const v = Object.assign({}, vm || {}, { dim: d });
    if (v.metricByDim) v.metric = v.metricByDim[d];
    if (v.cellsByDim) v.cells = v.cellsByDim[d];
    if (v.shareByDim) v.share = v.shareByDim[d];
    return v;
  }

  const api = {
    levelOf, levelOfMonth, secToHours, secToHours1, fmtDur, fmtWords, localDay, dayBefore,
    buildMonthHeat, buildDayHeat, buildWeekDays, buildYearCalendar, buildMetric, buildShare, buildYearBooksVM,
    buildPreference, buildTopBooks, buildStreak, dedupeMedals, buildStatsViewModel, withDim, buildSideReadTime, buildGoalProgress
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StatsData = api;
})(typeof window !== 'undefined' ? window : globalThis);
