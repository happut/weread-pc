const test = require('node:test');
const assert = require('node:assert');
const RL = require('../reader-layout.js');

test('isSingleColumn: 阅读区 1059 及以下单栏，1060 起双栏', () => {
  assert.strictEqual(RL.isSingleColumn(1059), true);
  assert.strictEqual(RL.isSingleColumn(1060), false);
  assert.strictEqual(RL.isSingleColumn(1061), false);
  assert.strictEqual(RL.isSingleColumn(800), true);
  assert.strictEqual(RL.isSingleColumn(0), true);
  assert.strictEqual(RL.isSingleColumn(NaN), false);
});

test('singleColumnWindowWidth: 窗口宽 = 侧栏宽 + 阅读区单栏极限 1059', () => {
  assert.strictEqual(RL.singleColumnWindowWidth(200), 1259);
  assert.strictEqual(RL.singleColumnWindowWidth(60), 1119);
  assert.strictEqual(RL.singleColumnWindowWidth(undefined), 1259); // 缺省按展开侧栏
  assert.strictEqual(RL.singleColumnWindowWidth(0), 1259);
});

test('doubleColumnWindowWidth: 窗口宽 = 侧栏宽 + 阅读区双栏起点 1060', () => {
  assert.strictEqual(RL.doubleColumnWindowWidth(200), 1260);
  assert.strictEqual(RL.doubleColumnWindowWidth(60), 1120);
});

test('边界自洽：单栏窗口宽落在单栏，双栏窗口宽落在双栏', () => {
  for (const side of [RL.SIDE_WIDTH, RL.SIDE_COLLAPSED_WIDTH]) {
    const singleWin = RL.singleColumnWindowWidth(side);
    const doubleWin = RL.doubleColumnWindowWidth(side);
    assert.strictEqual(RL.isSingleColumn(singleWin - side), true);
    assert.strictEqual(RL.isSingleColumn(doubleWin - side), false);
    assert.strictEqual(doubleWin - singleWin, 1);
  }
});
