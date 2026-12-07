const { app, BrowserWindow, ipcMain, dialog, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { startOutputServer } = require('./output-server.cjs');
const { savePackage, openPackage } = require('./package.cjs');
const exporter = require('./export.cjs');
const social = require('./social.cjs');

const DEV_URL = process.env.INCRUSTE_DEV_URL;
const OUTPUT_PORT = Number(process.env.INCRUSTE_OUTPUT_PORT || 5250);

let mainWin = null;
let screenWin = null;
let output = null;

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1200,
    minHeight: 720,
    backgroundColor: '#16171a',
    title: 'Incruste',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      // Le direct doit continuer quand la fenêtre est réduite ou masquée.
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  if (DEV_URL) mainWin.loadURL(DEV_URL);
  else mainWin.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  mainWin.on('closed', () => {
    mainWin = null;
    if (screenWin) screenWin.close();
  });
}

const FILTERS = [{ name: 'Projet Incruste', extensions: ['incruste'] }];

ipcMain.handle('project:save', async (_e, json, currentPath) => {
  let target = currentPath;
  if (!target) {
    const r = await dialog.showSaveDialog({ filters: FILTERS, defaultPath: 'Sans titre.incruste' });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  if (!/\.incruste$/i.test(target)) target += '.incruste';
  try {
    const r = await savePackage(target, json, app.getVersion());
    return { path: target, missing: r.missing, files: r.files };
  } catch (e) {
    return { path: null, error: String((e && e.message) || e) };
  }
});

// Les paquets ouverts sont extraits ici (un dossier par paquet, remplacé à chaque ouverture).
const cacheRoot = () => path.join(app.getPath('userData'), 'paquets');

async function openFile(file) {
  try {
    const r = await openPackage(file, cacheRoot());
    return { path: file, json: r.json, missing: r.missing, packaged: r.packaged };
  } catch (e) {
    return { path: file, json: null, error: String((e && e.message) || e) };
  }
}

ipcMain.handle('project:open', async () => {
  const r = await dialog.showOpenDialog({ filters: FILTERS, properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return openFile(r.filePaths[0]);
});

// Ouverture directe (glisser-déposer d'un .incruste sur la fenêtre).
ipcMain.handle('project:open-path', (_e, file) => (file && /\.incruste$/i.test(file) ? openFile(file) : null));

// ---- Exports ----
const EXPORT_FILTERS = {
  png: { name: 'Image PNG', extensions: ['png'] },
  jpeg: { name: 'Image JPEG', extensions: ['jpg'] },
  webm: { name: 'Vidéo WebM', extensions: ['webm'] },
  mp4: { name: 'Vidéo MP4', extensions: ['mp4'] },
  prores: { name: 'Vidéo ProRes 4444', extensions: ['mov'] },
  gif: { name: 'Image animée GIF', extensions: ['gif'] },
  mov: { name: 'Vidéo QuickTime H.264', extensions: ['mov'] },
  qtrle: { name: 'Vidéo QuickTime Animation', extensions: ['mov'] },
  avi: { name: 'Vidéo AVI UT Video', extensions: ['avi'] },
};
let lastExportDir = null;

ipcMain.handle('export:check', () => exporter.checkFfmpeg());

/** Choix de la destination. Séquence PNG : un dossier portant le nom choisi est créé. */
ipcMain.handle('export:choose', async (_e, format, name) => {
  const base = path.join(lastExportDir || app.getPath('videos'), name);
  if (format === 'pngseq') {
    const r = await dialog.showSaveDialog({ title: 'Dossier de la séquence PNG', defaultPath: base, buttonLabel: 'Créer le dossier' });
    if (r.canceled || !r.filePath) return null;
    const dir = r.filePath.replace(/\.png$/i, '');
    await require('fs/promises').mkdir(dir, { recursive: true });
    lastExportDir = path.dirname(dir);
    return { dir, prefix: path.basename(dir) };
  }
  const f = EXPORT_FILTERS[format];
  const r = await dialog.showSaveDialog({ defaultPath: `${base}.${f.extensions[0]}`, filters: [f] });
  if (r.canceled || !r.filePath) return null;
  let file = r.filePath;
  if (!file.toLowerCase().endsWith(`.${f.extensions[0]}`)) file += `.${f.extensions[0]}`;
  lastExportDir = path.dirname(file);
  return { file };
});
ipcMain.handle('export:start', (_e, opts) => exporter.startVideo(opts).catch((e) => ({ error: String(e.message || e) })));
ipcMain.handle('export:frame', (_e, id, buf) => exporter.writeFrame(id, buf));
ipcMain.handle('export:finish', (_e, id) => exporter.finishVideo(id));
ipcMain.handle('export:cancel', (_e, id) => exporter.cancelVideo(id));
ipcMain.handle('export:write', (_e, file, buf) => exporter.writeFile(file, buf));
ipcMain.handle('media:convert', (e, src) =>
  exporter
    .convertMedia(src, path.join(app.getPath('userData'), 'conversions'), (p) => e.sender.send('media:convert-progress', src, p))
    .catch((err) => ({ error: String(err.message || err) })),
);
ipcMain.handle('export:reveal', (_e, p) => shell.showItemInFolder(p));
app.on('before-quit', () => exporter.cancelAll());

// ---- Logique visuelle ----
ipcMain.handle('social:test', (_e, opts) => social.test(opts).then((r) => ({ ok: true, ...r }), (e) => ({ ok: false, error: String(e.message || e) })));
ipcMain.on('social:start', (e, id, opts) => social.start(id, opts, (ev) => !e.sender.isDestroyed() && e.sender.send('social:event', id, ev)));
ipcMain.on('social:stop', (_e, id) => social.stop(id));
app.on('before-quit', () => social.stopAll());

/** Fichier surveillé : renvoie le contenu seulement s'il a changé depuis `since`. */
ipcMain.handle('logic:read-file', async (_e, file, since) => {
  try {
    const st = await require('fs/promises').stat(file);
    if (since && st.mtimeMs === since) return { unchanged: true, mtime: st.mtimeMs };
    const text = await require('fs/promises').readFile(file, 'utf8');
    return { text, mtime: st.mtimeMs };
  } catch (e) {
    return { error: String(e.message || e) };
  }
});
ipcMain.handle('logic:choose-file', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Données', extensions: ['csv', 'json', 'txt', 'tsv'] }, { name: 'Tous les fichiers', extensions: ['*'] }] });
  return r.canceled ? null : r.filePaths[0];
});

// ---- Sorties ----
ipcMain.on('output:project', (_e, p) => output && output.setProject && output.setProject(p));
ipcMain.on('output:live', (_e, l) => output && output.setLive && output.setLive(l));
ipcMain.on('output:vars', (_e, v) => output && output.setVars && output.setVars(v));
ipcMain.on('output:allow-media', (_e, p) => output && output.allowMedia && output.allowMedia(p));

function displaysInfo() {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    label: `Écran ${i + 1} · ${d.size.width}×${d.size.height}${d.id === primary ? ' (principal)' : ''}`,
    primary: d.id === primary,
  }));
}

ipcMain.handle('output:info', () => ({
  port: output && output.port,
  error: output && output.error,
  url: output && output.port ? `http://localhost:${output.port}/output.html` : null,
  clients: output && output.clients ? output.clients() : 0,
  displays: displaysInfo(),
  screenOpen: !!screenWin,
}));

ipcMain.handle('output:screen', (_e, opts) => {
  if (!opts) {
    if (screenWin) screenWin.close();
    return false;
  }
  if (!output || !output.port) return false;
  const d = screen.getAllDisplays().find((x) => x.id === opts.displayId) || screen.getPrimaryDisplay();
  // Le son est déjà joué par l'écoute antenne de l'application : la fenêtre plein écran reste muette.
  const url = `http://localhost:${output.port}/output.html?audio=0&bg=${encodeURIComponent(opts.bg || 'black')}`;
  if (screenWin) screenWin.close();
  screenWin = new BrowserWindow({
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    frame: false,
    fullscreen: !d.primary || !!opts.fullscreen,
    backgroundColor: '#000000',
    title: 'Incruste · Antenne',
    autoHideMenuBar: true,
    webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  // Échap ferme la fenêtre d'antenne.
  screenWin.webContents.on('before-input-event', (_ev, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape' && screenWin) screenWin.close();
  });
  screenWin.loadURL(url);
  screenWin.on('closed', () => {
    screenWin = null;
    if (mainWin) mainWin.webContents.send('output:screen-closed');
  });
  return true;
});

app.whenReady().then(async () => {
  output = await startOutputServer({
    port: OUTPUT_PORT,
    distDir: path.join(__dirname, '..', 'dist'),
    devUrl: DEV_URL,
    onClients: (n) => mainWin && mainWin.webContents.send('output:clients', n),
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
