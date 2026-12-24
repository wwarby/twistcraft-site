// CSS and JS sanity without a browser: syntax, sizes, no leftovers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { siteDir, root } from '../support/site.mjs';

test('browser scripts parse', () => {
  for (const f of ['site.js', 'cube3d.js']) {
    new vm.Script(fs.readFileSync(path.join(root, 'assets/js', f), 'utf8'), { filename: f });
  }


});

test('scripts have no debugging leftovers', () => {
  for (const f of ['site.js', 'cube3d.js', 'contact.js']) {
    const src = fs.readFileSync(path.join(root, 'assets/js', f), 'utf8');
    assert.doesNotMatch(src, /console\.(log|debug)|debugger/, f);
  }
});

test('css compiled and sized reasonably', () => {
  const css = fs.readFileSync(path.join(siteDir, 'assets/css/site.css'), 'utf8');
  assert.ok(css.length > 1000);
  assert.ok(css.length < 120_000, `css is ${css.length} bytes`);
  assert.ok(!/\bnull\b\s*;/.test(css));
});

test('fonts referenced by the CSS exist', () => {
  const css = fs.readFileSync(path.join(siteDir, 'assets/css/site.css'), 'utf8');
  for (const m of css.matchAll(/url\(["']?([^)"']+)["']?\)/g)) {
    if (/^(data:|https?:)/.test(m[1])) continue;
    const p = m[1].startsWith('/') ? m[1] : '/assets/css/' + m[1];
    assert.ok(fs.existsSync(path.join(siteDir, p.split('?')[0])), `css refers to missing ${m[1]}`);
  }
});

test('images stay light', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk(path.join(siteDir, 'assets/img'))) {
    const kb = fs.statSync(f).size / 1024;
    assert.ok(kb < 600, `${path.relative(siteDir, f)} is ${Math.round(kb)} KB`);
  }
});
