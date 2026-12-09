// Plays each method's stages on the Learn cube and checks the cube ends solved.
// Usage: jekyll build && node scripts/test-methods.cjs   (needs Playwright)
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..', '_site');
const srv = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' }[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); }).listen(4125);
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  await p.goto('http://localhost:4125/'); await p.waitForTimeout(500);
  for (const key of ['beginner', 'cfop', 'roux', 'zz']) {
    await p.click(`[data-tab="${key}"]`);
    await p.evaluate(() => { document.querySelector('[data-learn] [data-cube]').cube3d.speed = 40; });
    await p.click(`#panel-${key} [data-play]`);
    await p.waitForFunction(k => !document.querySelector(`#panel-${k} [data-play]`).disabled, key, { timeout: 120000 });
    const ok = await p.evaluate(() => {
      const cube = document.querySelector('[data-learn] [data-cube]').cube3d; const faces = {};
      for (const c of cube.cubies) for (const k of Object.keys(c.tiles)) {
        const cls = c.tiles[k].className; if (!cls) continue;
        const n = k.split(',').map(Number); const w = [0,1,2].map(i => c.rot[i][0]*n[0] + c.rot[i][1]*n[1] + c.rot[i][2]*n[2]).join(',');
        (faces[w] = faces[w] || new Set()).add(cls);
      }
      return Object.values(faces).every(s => s.size === 1) && Object.keys(faces).length === 6;
    });
    console.log(key, ok ? 'solved' : 'NOT SOLVED');
  }
  await b.close(); srv.close(); })();
