const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kadrOverlay', {
  onStateUpdate: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('kadr:overlay-state', listener);
    return () => ipcRenderer.removeListener('kadr:overlay-state', listener);
  },
  onConfigUpdate: (handler) => {
    const listener = (_event, cfg) => handler(cfg);
    ipcRenderer.on('kadr:overlay-config', listener);
    return () => ipcRenderer.removeListener('kadr:overlay-config', listener);
  },
});
