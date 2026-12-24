// Shared helpers: the built site in _site/ and the language list.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const siteDir = path.join(root, '_site');
export const SITE_URL = 'https://twistcraft.wwarby.com';

if (!fs.existsSync(path.join(siteDir, 'index.html'))) {
  throw new Error('_site/ is missing: run `bundle exec jekyll build` first.');
}

// languages.yml is a flat list of one-line maps, so a small reader is enough (no YAML dependency).
export function languages() {
  const text = fs.readFileSync(path.join(root, '_data', 'languages.yml'), 'utf8');
  return text.split('\n').filter((l) => l.startsWith('- {')).map((line) => {
    const out = {};
    const body = line.slice(3, line.lastIndexOf('}'));
    for (const m of body.matchAll(/(\w+):\s*("[^"]*"|[^,]+?)(?=,\s*\w+:|\s*$)/g)) {
      let v = m[2].trim().replace(/^"|"$/g, '');
      if (v === 'true') v = true; else if (v === 'false') v = false;
      out[m[1]] = v;
    }
    return out;
  });
}
export const enabledLanguages = () => languages().filter((l) => l.enabled);

export const PAGES = ['', 'privacy/', 'support/'];

export function pageFile(lang, suffix) {
  return path.join(siteDir, lang.slug, suffix, 'index.html');
}
export function pageUrlPath(lang, suffix) {
  return `${lang.slug ? '/' + lang.slug : ''}/${suffix}`;
}
export function allPages() {
  const list = [];
  for (const lang of enabledLanguages()) for (const suffix of PAGES) {
    list.push({ lang, suffix, file: pageFile(lang, suffix), urlPath: pageUrlPath(lang, suffix) });
  }
  return list;
}
const cache = new Map();
export function load(file) {
  if (!cache.has(file)) {
    const html = fs.readFileSync(file, 'utf8');
    cache.set(file, { html, document: parseHTML(html).document });
  }
  return cache.get(file);
}
// Maps a URL path on the site to the file GitHub Pages would serve.
export function resolveLocal(urlPath) {
  const p = decodeURIComponent(urlPath.split('#')[0].split('?')[0]);
  const direct = path.join(siteDir, p);
  if (p.endsWith('/')) return fs.existsSync(path.join(direct, 'index.html')) ? path.join(direct, 'index.html') : null;
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  if (fs.existsSync(path.join(direct, 'index.html'))) return path.join(direct, 'index.html');
  return null;
}
