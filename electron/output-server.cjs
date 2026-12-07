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
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

function startOutputServer({ port = 5250, distDir, devUrl, onClients }) {
  let project = null;
  let live = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let p = decodeURIComponent(url.pathname);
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
        setLive(l) {
          live = l;
          broadcast({ type: 'live', live });
        },
        clients: () => wss.clients.size,
      }),
    );
  });
}

module.exports = { startOutputServer };
