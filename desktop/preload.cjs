const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kadrDesktop', {
  isElectron: true,
  listCaptureSources: () => ipcRenderer.invoke('kadr:list-capture-sources'),
  prepareCaptureTarget: (target) => ipcRenderer.invoke('kadr:prepare-capture-target', target),
  getWindowCrop: () => ipcRenderer.invoke('kadr:get-window-crop'),
  getCursorNormalized: () => ipcRenderer.invoke('kadr:get-cursor'),
  startCursorTracker: (cursorConfig) => ipcRenderer.invoke('kadr:start-cursor-tracker', cursorConfig),
  setCursorTrackerPaused: (paused) => ipcRenderer.invoke('kadr:set-cursor-paused', paused),
  stopCursorTracker: () => ipcRenderer.invoke('kadr:stop-cursor-tracker'),
  updateOverlayConfig: (cursorConfig) => ipcRenderer.invoke('kadr:update-overlay-config', cursorConfig),
  onBeforeClose: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('kadr:app-before-close', handler);
    return () => ipcRenderer.removeListener('kadr:app-before-close', handler);
  },
  notifyCloseReady: () => ipcRenderer.send('kadr:app-close-ready'),
});
