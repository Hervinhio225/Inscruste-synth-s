const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('incruste', {
  saveProject: (json, currentPath) => ipcRenderer.invoke('project:save', json, currentPath),
  openProject: () => ipcRenderer.invoke('project:open'),
  openProjectPath: (p) => ipcRenderer.invoke('project:open-path', p),
  platform: process.platform,
  // Chemin sur le disque d'un fichier glissé ou choisi (vidéos et sons restent à leur place).
  pathForFile: (file) => webUtils.getPathForFile(file),
  logic: {
    socialTest: (opts) => ipcRenderer.invoke('social:test', opts),
    socialStart: (id, opts) => ipcRenderer.send('social:start', id, opts),
    socialStop: (id) => ipcRenderer.send('social:stop', id),
    onSocialEvent: (cb) => ipcRenderer.on('social:event', (_e, id, ev) => cb(id, ev)),
    readFile: (p, since) => ipcRenderer.invoke('logic:read-file', p, since),
    chooseFile: () => ipcRenderer.invoke('logic:choose-file'),
  },
  media: {
    convert: (p) => ipcRenderer.invoke('media:convert', p),
    onConvertProgress: (cb) => ipcRenderer.on('media:convert-progress', (_e, p, v) => cb(p, v)),
  },
  exporter: {
    check: () => ipcRenderer.invoke('export:check'),
    choose: (format, name) => ipcRenderer.invoke('export:choose', format, name),
    start: (opts) => ipcRenderer.invoke('export:start', opts),
    frame: (id, buf) => ipcRenderer.invoke('export:frame', id, buf),
    finish: (id) => ipcRenderer.invoke('export:finish', id),
    cancel: (id) => ipcRenderer.invoke('export:cancel', id),
    write: (file, buf) => ipcRenderer.invoke('export:write', file, buf),
    reveal: (p) => ipcRenderer.invoke('export:reveal', p),
  },
  output: {
    sendProject: (p) => ipcRenderer.send('output:project', p),
    sendLive: (l) => ipcRenderer.send('output:live', l),
    sendVars: (v) => ipcRenderer.send('output:vars', v),
    allowMedia: (p) => ipcRenderer.send('output:allow-media', p),
    info: () => ipcRenderer.invoke('output:info'),
    openScreen: (opts) => ipcRenderer.invoke('output:screen', opts),
    onClients: (cb) => ipcRenderer.on('output:clients', (_e, n) => cb(n)),
    onScreenClosed: (cb) => ipcRenderer.on('output:screen-closed', () => cb()),
  },
});
