const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wereadPC', {
  setPowerSave: (on) => ipcRenderer.invoke('power-save', on),
  forceRerender: () => ipcRenderer.invoke('force-rerender'),
  setWindowWidth: (width) => ipcRenderer.invoke('set-window-width', width),
  setSideWidth: (width) => ipcRenderer.invoke('set-side-width', width),
  setTheme: (v) => ipcRenderer.invoke('set-theme', v),
  readShelfCache: () => ipcRenderer.invoke('shelf-cache-read'),
  writeShelfCache: (vm) => ipcRenderer.invoke('shelf-cache-write', vm),
  readAuth: () => ipcRenderer.invoke('auth-read'),
  writeAuth: (a) => ipcRenderer.invoke('auth-write', a),
  logout: () => ipcRenderer.invoke('logout'),
  clearCache: () => ipcRenderer.invoke('clear-cache'),
  readStatsCache: () => ipcRenderer.invoke('stats-cache-read'),
  writeStatsCache: (vm) => ipcRenderer.invoke('stats-cache-write', vm),
  readBookCache: (id) => ipcRenderer.invoke('book-cache-read', id),
  writeBookCache: (id, vm) => ipcRenderer.invoke('book-cache-write', id, vm),
  fetchStats: () => ipcRenderer.invoke('weread-fetch-stats'),
  fetchBook: (id) => ipcRenderer.invoke('weread-fetch-book', id),
  fetchIdentity: () => ipcRenderer.invoke('weread-fetch-identity'),
  fetchBestBookmarks: (id, chapterUid) => ipcRenderer.invoke('weread-fetch-bestbookmarks', id, chapterUid),
  fetchNotebooks: (opts) => ipcRenderer.invoke('weread-fetch-notebooks', opts),
  fetchMyNotes: (id) => ipcRenderer.invoke('weread-fetch-my-notes', id),
  fetchYearBooks: (year) => ipcRenderer.invoke('weread-fetch-year-books', year),
  fetchBookInfos: (ids) => ipcRenderer.invoke('weread-fetch-book-infos', ids),
  discoverFriends: (opts) => ipcRenderer.invoke('weread-discover-friends', opts),
  discoverRecommend: (opts) => ipcRenderer.invoke('weread-discover-recommend', opts),
  discoverSimilar: (opts) => ipcRenderer.invoke('weread-discover-similar', opts),
  discoverSearch: (opts) => ipcRenderer.invoke('weread-discover-search', opts),
  saveTextFile: (opts) => ipcRenderer.invoke('save-text-file', opts),
  readIdentityCache: () => ipcRenderer.invoke('identity-cache-read'),
  writeIdentityCache: (vm) => ipcRenderer.invoke('identity-cache-write', vm),
  clickGuest: (webContentsId, x, y) => ipcRenderer.invoke('guest-click', webContentsId, x, y),
  moveGuest: (webContentsId, x, y) => ipcRenderer.invoke('guest-move', webContentsId, x, y),
  writeProbe: (t) => ipcRenderer.invoke('probe-write', t),
  checkUpdate: () => ipcRenderer.invoke('update-check'),
  getVersion: () => ipcRenderer.invoke('app-version'),
  applyUpdate: (info) => ipcRenderer.invoke('update-apply', info),
  openUpdatePage: (url) => ipcRenderer.invoke('update-open-page', url),
  onUpdateProgress: (cb) => {
    const listener = (_, p) => cb(p);
    ipcRenderer.on('update-progress', listener);
    return () => ipcRenderer.removeListener('update-progress', listener);
  }
});
