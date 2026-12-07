const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('incruste', {
  saveProject: (json, currentPath) => ipcRenderer.invoke('project:save', json, currentPath),
  openProject: () => ipcRenderer.invoke('project:open'),
  openProjectPath: (p) => ipcRenderer.invoke('project:open-path', p),
  platform: process.platform,
  // Chemin sur le disque d'un fichier glissé ou choisi (vidéos et sons restent à leur place).
  pathForFile: (file) => webUtils.getPathForFile(file),
  output: {
    sendProject: (p) => ipcRenderer.send('output:project', p),
    sendLive: (l) => ipcRenderer.send('output:live', l),
    allowMedia: (p) => ipcRenderer.send('output:allow-media', p),
    info: () => ipcRenderer.invoke('output:info'),
    openScreen: (opts) => ipcRenderer.invoke('output:screen', opts),
    onClients: (cb) => ipcRenderer.on('output:clients', (_e, n) => cb(n)),
    onScreenClosed: (cb) => ipcRenderer.on('output:screen-closed', () => cb()),
  },
});
