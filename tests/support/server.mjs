// A static server that behaves like GitHub Pages: folders serve their index.html, a miss serves 404.html with status 404.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { siteDir } from './site.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.ico': 'image/x-icon' };

export function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    let file = path.join(siteDir, p);
    if (!file.startsWith(siteDir)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      if (!p.endsWith('/')) { res.writeHead(301, { location: p + '/' + url.search }); return res.end(); }
      file = path.join(file, 'index.html');
    }
    const found = fs.existsSync(file);
    const out = found ? file : path.join(siteDir, '404.html');
    res.writeHead(found ? 200 : 404, { 'content-type': TYPES[path.extname(out)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(out).pipe(res);
  });
}
if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(Number(process.env.PORT || 4173), () => console.log('serving _site'));
}
