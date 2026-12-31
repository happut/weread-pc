const test = require('node:test');
const assert = require('node:assert/strict');
const { standardChromeUA } = require('../chrome-ua.js');

test('macOS 生成标准桌面 Chrome UA', () => {
  assert.strictEqual(
    standardChromeUA('darwin', '130.0.6723.191'),
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
  );
});

test('Windows 生成标准桌面 Chrome UA', () => {
  assert.strictEqual(
    standardChromeUA('win32', '130.0.6723.191'),
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
  );
});

test('Linux 生成标准桌面 Chrome UA', () => {
  assert.strictEqual(
    standardChromeUA('linux', '130.0.6723.191'),
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
  );
});

test('UA 不包含 Electron 或应用标识，且缺版本号时报错', () => {
  const ua = standardChromeUA('darwin', '130.0.6723.191');
  assert.ok(!/Electron|weread-pc/i.test(ua));
  assert.throws(() => standardChromeUA('darwin', ''));
});
