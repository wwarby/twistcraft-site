// Every page in every language: the markup search engines, screen readers and social previews rely on.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { allPages, load, enabledLanguages, languages, resolveLocal, siteDir, SITE_URL, PAGES } from '../support/site.mjs';

const pages = allPages();

test('the language list is complete and every enabled language was built', () => {
  assert.ok(enabledLanguages().length >= 55);
  for (const p of pages) assert.ok(fs.existsSync(p.file), `${p.urlPath} was not built`);
  const codes = languages().map((l) => l.code);
  assert.equal(new Set(codes).size, codes.length, 'duplicate language codes');
});

for (const p of pages) {
  test(`${p.urlPath} markup`, () => {
    const { document, html } = load(p.file);
    const root = document.documentElement;
    assert.equal(root.getAttribute('lang'), p.lang.hreflang, 'html lang');
    assert.equal(root.getAttribute('dir'), p.lang.dir || 'ltr', 'html dir');

    const title = document.querySelector('title')?.textContent.trim();
    assert.ok(title && title.length >= 5 && title.length <= 90, `title length: "${title}"`);
    const desc = document.querySelector('meta[name=description]')?.getAttribute('content') || '';
    assert.ok(desc.length >= 20 && desc.length <= 300, `description length ${desc.length}`);

    assert.equal(document.querySelectorAll('h1').length, 1, 'exactly one h1');
    assert.equal(document.querySelectorAll('main').length, 1, 'one main landmark');
    assert.ok(document.querySelector('a.skip[href="#main"]'), 'skip link');
    assert.ok(document.querySelector('meta[name=viewport]'), 'viewport');

    const canonical = document.querySelector('link[rel=canonical]')?.getAttribute('href');
    assert.equal(canonical, SITE_URL + p.urlPath, 'canonical points at itself');

    // hreflang: one per enabled language plus x-default, every target built, self included
    const alts = [...document.querySelectorAll('link[rel=alternate][hreflang]')];
    const want = enabledLanguages().length + 1;
    assert.equal(alts.length, want, 'hreflang count');
    assert.equal(new Set(alts.map((a) => a.getAttribute('hreflang'))).size, want, 'hreflang values unique');
    for (const a of alts) {
      const href = a.getAttribute('href');
      assert.ok(href.startsWith(SITE_URL + '/'), href);
      assert.ok(resolveLocal(href.slice(SITE_URL.length)), `hreflang target missing: ${href}`);
    }
    assert.ok(alts.some((a) => a.getAttribute('href') === SITE_URL + p.urlPath && a.getAttribute('hreflang') === p.lang.hreflang), 'self hreflang');

    for (const prop of ['og:title', 'og:description', 'og:url', 'og:image', 'og:locale', 'og:type']) {
      assert.ok(document.querySelector(`meta[property="${prop}"]`)?.getAttribute('content'), `missing ${prop}`);
    }
    assert.equal(document.querySelector('meta[property="og:url"]').getAttribute('content'), canonical);

    // text the build must have filled in
    assert.ok(!/\{(app|pro_price|pro_price_later|pro_free|free|year|dev|support)\}/.test(html), 'unreplaced placeholder');
    assert.ok(!/\{\{|\{%|translation missing/i.test(html), 'template leftovers');
    assert.ok(!/rubik/i.test(html), 'trademark: never "Rubik"');
    assert.ok(!/\bclaude\b|anthropic/i.test(html), 'the site never mentions Claude');
    assert.ok(!/free forever/i.test(html), 'never "free forever"');
    assert.ok(!/(undefined|\[object Object\]|NaN)/.test(document.body.textContent), 'undefined in visible text');

    // ids unique, same-page anchors exist
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], 'duplicate ids');
    for (const a of document.querySelectorAll('a[href^="#"]')) {
      const id = a.getAttribute('href').slice(1);
      if (id) assert.ok(ids.includes(id), `anchor #${id} has no target`);
    }

    // images
    for (const img of document.querySelectorAll('img')) {
      assert.ok(img.hasAttribute('alt'), `img without alt: ${img.getAttribute('src')}`);
      const src = img.getAttribute('src');
      if (src && !/^https?:|^data:/.test(src)) assert.ok(resolveLocal(src), `missing image ${src}`);
    }
    // every control has a name
    for (const b of document.querySelectorAll('button, [role=tab]')) {
      assert.ok((b.textContent.trim() || b.getAttribute('aria-label')), 'unnamed button');
    }
    for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea')) {
      const named = el.getAttribute('aria-label') || el.id && document.querySelector(`label[for="${el.id}"]`) || el.closest('label');
      assert.ok(named, `unlabelled field ${el.outerHTML.slice(0, 80)}`);
    }
    for (const a of document.querySelectorAll('a[href]')) {
      assert.ok(a.textContent.trim() || a.getAttribute('aria-label') || a.querySelector('img[alt]:not([alt=""])'), `unnamed link ${a.getAttribute('href')}`);
    }
    // external links that open elsewhere must not leak the opener
    for (const a of document.querySelectorAll('a[target=_blank]')) {
      assert.match(a.getAttribute('rel') || '', /noopener/, `target=_blank without noopener: ${a.href}`);
    }
  });

  test(`${p.urlPath} links and assets resolve`, () => {
    const { document } = load(p.file);
    const targets = [];
    for (const a of document.querySelectorAll('a[href]')) targets.push(a.getAttribute('href'));
    for (const l of document.querySelectorAll('link[href]:not([rel=alternate]):not([rel=canonical])')) targets.push(l.getAttribute('href'));
    for (const s of document.querySelectorAll('script[src], source[src], source[srcset]')) targets.push(s.getAttribute('src') || s.getAttribute('srcset').split(/\s+/)[0]);
    for (const href of targets) {
      if (!href || /^(https?:|mailto:|tel:|data:|#)/.test(href)) continue;
      assert.ok(resolveLocal(href.startsWith('/') ? href : p.urlPath + href), `broken link ${href}`);
    }
    // only https externally
    for (const a of document.querySelectorAll('a[href^="http:"]')) assert.fail(`insecure link ${a.href}`);
  });
}

test('home pages carry valid JSON-LD', () => {
  for (const p of pages.filter((x) => x.suffix === '')) {
    const { document } = load(p.file);
    const blocks = [...document.querySelectorAll('script[type="application/ld+json"]')];
    assert.ok(blocks.length >= 1, `${p.urlPath} has no structured data`);
    for (const b of blocks) {
      const data = JSON.parse(b.textContent);
      assert.ok(data['@context'] || data['@graph'], 'JSON-LD has a context');
    }
  }
});

test('descriptions are translated: only English carries the English text', () => {
  for (const suffix of PAGES) {
    const en = load(pages.find((x) => x.suffix === suffix && x.lang.code === 'en').file).document.querySelector('meta[name=description]').getAttribute('content');
    for (const p of pages.filter((x) => x.suffix === suffix && x.lang.code !== 'en')) {
      const d = load(p.file).document.querySelector('meta[name=description]').getAttribute('content');
      assert.notEqual(d, en, `${p.urlPath} description is still English`);
    }
  }
});
