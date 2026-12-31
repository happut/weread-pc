// reader-layout.js — 微信读书阅读区单栏/双栏宽度边界（纯函数，可单测）
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReaderLayout = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  // 官方阅读器判定 isSinglePage = clientWidth < 0x424(1060)；真机扫宽 1059 单栏 / 1060 双栏
  const SINGLE_MAX = 1059;
  const DOUBLE_MIN = 1060;
  const SIDE_WIDTH = 200;
  const SIDE_COLLAPSED_WIDTH = 60;

  function isSingleColumn(readerWidth) {
    const w = Number(readerWidth);
    return Number.isFinite(w) && w < DOUBLE_MIN;
  }

  function sideWidth(sideWidthPx) {
    const s = Number(sideWidthPx);
    return Number.isFinite(s) && s > 0 ? s : SIDE_WIDTH;
  }

  function singleColumnWindowWidth(sideWidthPx) {
    return Math.round(sideWidth(sideWidthPx)) + SINGLE_MAX;
  }

  function doubleColumnWindowWidth(sideWidthPx) {
    return Math.round(sideWidth(sideWidthPx)) + DOUBLE_MIN;
  }

  return {
    SINGLE_MAX,
    DOUBLE_MIN,
    SIDE_WIDTH,
    SIDE_COLLAPSED_WIDTH,
    isSingleColumn,
    singleColumnWindowWidth,
    doubleColumnWindowWidth
  };
});
