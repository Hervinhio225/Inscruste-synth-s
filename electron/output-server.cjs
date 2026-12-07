// Serveur local de sortie : sert la page « Antenne » (fond transparent) à OBS, vMix
// ou à la fenêtre du second écran, et lui pousse l'état du direct en WebSocket.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

/** Chemins des fichiers vidéo, son et police utilisés par le projet : seuls ceux-là sont servis. */
function mediaPaths(project) {
  const set = new Set();
  for (const sc of (project && project.scenes) || []) for (const l of sc.layers || []) if (l.mediaPath) set.add(path.normalize(l.mediaPath));
  for (const f of (project && project.fonts) || []) if (f.mediaPath) set.add(path.normalize(f.mediaPath));
  return set;
}

/** Sert un fichier média avec prise en charge des plages (nécessaire pour se déplacer dans une vidéo). */
function serveMedia(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404);
      return res.end();
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' };
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (range) {
      const start = range[1] ? parseInt(range[1], 10) : 0;
      const end = range[2] ? Math.min(parseInt(range[2], 10), st.size - 1) : st.size - 1;
      if (start >= st.size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      fs.createReadStream(file, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { ...headers, 'Content-Length': st.size });
      fs.createReadStream(file).pipe(res);
    }
  });
}

function startOutputServer({ port = 5250, distDir, devUrl, onClients }) {
  let project = null;
  let live = [];
  let vars = {};
  const allowed = new Set();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let p = decodeURIComponent(url.pathname);
    if (p === '/media') {
      const file = path.normalize(url.searchParams.get('p') || '');
      // On ne sert que les fichiers que le projet ouvert utilise réellement.
      if (!mediaPaths(project).has(file) && !allowed.has(file)) {
        res.writeHead(403, { 'Access-Control-Allow-Origin': '*' });
        return res.end('Fichier non utilisé par le projet');
      }
      return serveMedia(req, res, file);
    }
    if (p === '/' || p === '/antenne') p = '/output.html';
    if (devUrl) {
      // En développement, la page est servie par Vite.
      res.writeHead(302, { Location: `${devUrl}${p}${url.search}` });
      return res.end();
    }
    const file = path.normalize(path.join(distDir, p));
    if (!file.startsWith(path.normalize(distDir))) {
      res.writeHead(403);
      return res.end();
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        return res.end('Introuvable');
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  });

  const wss = new WebSocketServer({ server, path: '/ws' });
  const count = () => onClients && onClients(wss.clients.size);
  wss.on('connection', (ws) => {
    if (project) ws.send(JSON.stringify({ type: 'project', project }));
    ws.send(JSON.stringify({ type: 'live', live }));
    ws.send(JSON.stringify({ type: 'vars', vars }));
    count();
    ws.on('close', count);
  });

  const broadcast = (msg) => {
    const data = JSON.stringify(msg);
    for (const c of wss.clients) if (c.readyState === 1) c.send(data);
  };

  return new Promise((resolve) => {
    server.once('error', (e) => resolve({ error: e.message }));
    server.listen(port, '0.0.0.0', () =>
      resolve({
        port,
        setProject(p) {
          project = p;
          broadcast({ type: 'project', project });
        },
        setVars(v) {
          vars = v || {};
          broadcast({ type: 'vars', vars });
        },
        setLive(l) {
          live = l;
          broadcast({ type: 'live', live });
        },
        clients: () => wss.clients.size,
        allowMedia(p) {
          allowed.add(path.normalize(p));
        },
      }),
    );
  });
}

module.exports = { startOutputServer };
