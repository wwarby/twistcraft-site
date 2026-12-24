// Every test gets a page that records problems and never touches the real internet.
import { test as base, expect } from '@playwright/test';

const TURNSTILE_STUB = `
window.turnstile = {
  _n: 0, _cb: null,
  render(sel, opts) { this._cb = opts.callback; this._opts = opts; return 'w1'; },
  execute() { if (window.__turnstileFail) { this._opts['error-callback'](); return; } setTimeout(() => this._cb('test-token-' + (++this._n)), 10); },
  getResponse() { return undefined; }, isExpired() { return false; }, reset() {},
};
setTimeout(() => window.onTwistcraftTurnstile && window.onTwistcraftTurnstile(), 0);`;

export const test = base.extend({
  problems: [async ({}, use) => { await use([]); }, { scope: 'test' }],
  external: [async ({}, use) => { await use({ requests: [] }); }, { scope: 'test' }],
  page: async ({ page, problems, external }, use) => {
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/bounce tracker/i.test(m.text())) problems.push(`console.${m.type()}: ${m.text()}`); });
    // WebKit reports requests it cancels itself (navigating away, resizing mid-load) as failures; they are not site errors.
    page.on('requestfailed', (r) => { const e = r.failure()?.errorText || ''; if (!/cancel|abort/i.test(e)) problems.push(`requestfailed: ${r.url()} ${e}`); });
    page.on('response', (r) => { if (r.status() >= 400 && new URL(r.url()).hostname === 'localhost') problems.push(`HTTP ${r.status()}: ${r.url()}`); });
    // Anything off-site is answered locally: analytics script is empty, Turnstile is a stub, the contact endpoint is set per test.
    await page.route(/^https?:\/\/(?!localhost)/, (route) => {
      const url = route.request().url();
      external.requests.push({ url, method: route.request().method() });
      if (url.includes('challenges.cloudflare.com')) return route.fulfill({ contentType: 'text/javascript', body: TURNSTILE_STUB });
      if (url.includes('twistcraft-api.wwarby.com')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' });
      if (url.includes('i.wwarby.com')) return route.fulfill({ contentType: 'text/javascript', body: '' });
      return route.fulfill({ status: 204, body: '' });
    });
    await use(page);
  },
});
export { expect };
export const noProblems = (problems) => expect(problems, problems.join('\n')).toEqual([]);
