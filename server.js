// Servidor local de desarrollo: estáticos + /disco/:id vía api/disco.js
// Uso: node server.js [puerto]  →  http://localhost:4173
const http = require('http');
const fs = require('fs');
const path = require('path');
const discoHandler = require('./api/disco.js');

const PORT = Number(process.argv[2]) || process.env.PORT || 4173;
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff'
};

function sendStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('404');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => {
  if (/^\/disco(\/|$|\?)/.test(req.url)) {
    const url = new URL(req.url, 'http://localhost');
    const fakeReq = Object.create(req);
    fakeReq.headers = req.headers;
    fakeReq.query = Object.fromEntries(url.searchParams);
    return discoHandler(fakeReq, {
      status: (c) => ({ send: (b) => { res.writeHead(c, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); } }),
      setHeader: (k, v) => res.setHeader(k, v)
    });
  }
  sendStatic(req, res);
}).listen(PORT, () => console.log(`Local: http://localhost:${PORT}`));
