// Sitemap, robots, 404, CNAME, icons: the files around the pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { siteDir, SITE_URL, allPages, resolveLocal, enabledLanguages, PAGES } from '../support/site.mjs';

const read = (f) => fs.readFileSync(path.join(siteDir, f), 'utf8');

test('sitemap lists every page once, each built', () => {
  const xml = read('sitemap.xml');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(locs).size, locs.length, 'duplicate sitemap entries');
  for (const p of allPages()) assert.ok(locs.includes(SITE_URL + p.urlPath), `${p.urlPath} missing from sitemap`);
  for (const loc of locs) {
    assert.ok(loc.startsWith(SITE_URL + '/'), loc);
    assert.ok(resolveLocal(loc.slice(SITE_URL.length)), `sitemap URL not built: ${loc}`);
  }
  assert.ok(!/noindex/.test(xml));
});

test('robots.txt allows crawling and names the sitemap', () => {
  const r = read('robots.txt');
  assert.match(r, /User-agent: \*/);
  assert.doesNotMatch(r, /Disallow:\s*\/\s*$/m);
  assert.match(r, new RegExp(`Sitemap: ${SITE_URL}/sitemap.xml`));
});

test('CNAME matches the site url', () => {
  assert.equal(read('CNAME').trim(), new URL(SITE_URL).host);
});

test('404 page exists, is noindex and links home', () => {
  const html = read('404.html');
  assert.match(html, /noindex/);
  assert.match(html, /href="\/?"/);
});

test('icons and share image exist with the right sizes', () => {
  for (const f of ['favicon.ico', 'favicon.png', 'favicon-32.png', 'apple-touch-icon.png', 'assets/img/og.png', 'assets/img/mark-64.png']) {
    assert.ok(fs.existsSync(path.join(siteDir, f)), f);
  }
  const og = fs.readFileSync(path.join(siteDir, 'assets/img/og.png'));
  assert.equal(og.readUInt32BE(16), 1200);
  assert.equal(og.readUInt32BE(20), 630);
});

test('privacy and support exist for every language', () => {
  for (const l of enabledLanguages()) for (const s of PAGES) assert.ok(resolveLocal(`/${l.slug ? l.slug + '/' : ''}${s}`), `${l.code} ${s}`);
});

test('no stray build leftovers are published', () => {
  for (const f of ['Gemfile', 'README.md', 'scripts', 'contact-worker', 'tests', 'node_modules', 'package.json']) {
    assert.ok(!fs.existsSync(path.join(siteDir, f)), `${f} must not be published`);
  }
});
