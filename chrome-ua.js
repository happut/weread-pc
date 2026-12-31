// chrome-ua.js — 按当前平台与内置 Chromium 主版本生成标准桌面 Chrome UA（纯函数）
(function (root) {
  'use strict';

  // Chrome 桌面版 UA 自 101 起做版本缩减：主版本号 + .0.0.0，平台串固定
  function standardChromeUA(platform, chromeVersion) {
    const major = String(chromeVersion || '').split('.')[0];
    if (!/^\d+$/.test(major)) throw new Error('chromeVersion required');
    const os = platform === 'win32'
      ? 'Windows NT 10.0; Win64; x64'
      : platform === 'darwin'
        ? 'Macintosh; Intel Mac OS X 10_15_7'
        : 'X11; Linux x86_64';
    return 'Mozilla/5.0 (' + os + ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + major + '.0.0.0 Safari/537.36';
  }

  const out = { standardChromeUA };
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
  else root.ChromeUA = out;
})(typeof window !== 'undefined' ? window : globalThis);
