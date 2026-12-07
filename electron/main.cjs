const { app, BrowserWindow, ipcMain, dialog, screen } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { startOutputServer } = require('./output-server.cjs');
const { savePackage, openPackage } = require('./package.cjs');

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

// ---- Sorties ----
ipcMain.on('output:project', (_e, p) => output && output.setProject && output.setProject(p));
ipcMain.on('output:live', (_e, l) => output && output.setLive && output.setLive(l));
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
