const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('incruste', {
  saveProject: (json, currentPath) => ipcRenderer.invoke('project:save', json, currentPath),
  openProject: () => ipcRenderer.invoke('project:open'),
  platform: process.platform,
  output: {
    sendProject: (p) => ipcRenderer.send('output:project', p),
    sendLive: (l) => ipcRenderer.send('output:live', l),
    info: () => ipcRenderer.invoke('output:info'),
    openScreen: (opts) => ipcRenderer.invoke('output:screen', opts),
    onClients: (cb) => ipcRenderer.on('output:clients', (_e, n) => cb(n)),
    onScreenClosed: (cb) => ipcRenderer.on('output:screen-closed', () => cb()),
  },
});
