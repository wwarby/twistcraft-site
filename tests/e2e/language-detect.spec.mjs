// First visits are sent to the visitor's language once; a chosen language, crawlers and English speakers are left alone.
import { test, expect, noProblems } from '../support/fixtures.mjs';

const cases = [
  ['de-DE', '/de/'], ['fr-CA', '/fr-ca/'], ['fr-FR', '/fr/'], ['pt-PT', '/pt-pt/'], ['pt-BR', '/pt-br/'], ['es-MX', '/es-419/'], ['es-ES', '/es/'],
  ['zh-CN', '/zh-hans/'], ['zh-TW', '/zh-hant/'], ['zh-HK', '/zh-hk/'], ['nb-NO', '/no/'], ['ja-JP', '/ja/'], ['ar-EG', '/ar/'], ['he-IL', '/he/'],
];
for (const [locale, path] of cases) {
  test(`${locale} lands on ${path}`, async ({ browser, problems }) => {
    const ctx = await browser.newContext({ locale });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push(e.message));
    await page.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 204, body: '' }));
    await page.goto('/');
    await page.waitForURL((u) => u.pathname.startsWith(path), { timeout: 5000 });
    expect(new URL(page.url()).pathname).toBe(path);
    noProblems(problems);
    await ctx.close();
  });
}

test('English and unsupported languages stay put', async ({ browser }) => {
  for (const locale of ['en-GB', 'en-US', 'xx-YY']) {
    const ctx = await browser.newContext({ locale });
    const page = await ctx.newPage();
    await page.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 204, body: '' }));
    await page.goto('/privacy/');
    await page.waitForTimeout(300);
    expect(new URL(page.url()).pathname, locale).toBe('/privacy/');
    await ctx.close();
  }
});

test('a language picked in the menu beats the browser language, and the path (privacy) is kept', async ({ browser }) => {
  const ctx = await browser.newContext({ locale: 'de-DE' });
  const page = await ctx.newPage();
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.goto('/privacy/');
  await page.waitForURL('**/de/privacy/');
  await page.locator('.nav [data-lang-menu]').selectOption({ label: 'English' });
  await page.waitForURL((u) => u.pathname === '/privacy/');
  await page.waitForTimeout(400);
  expect(new URL(page.url()).pathname).toBe('/privacy/');
  await page.goto('/');
  await page.waitForTimeout(400);
  expect(new URL(page.url()).pathname).toBe('/');
  await ctx.close();
});

test('crawlers are never redirected', async ({ browser }) => {
  const ctx = await browser.newContext({ locale: 'de-DE', userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' });
  const page = await ctx.newPage();
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.goto('/');
  await page.waitForTimeout(400);
  expect(new URL(page.url()).pathname).toBe('/');
  await ctx.close();
});

test('storage being blocked does not break the page', async ({ browser, problems }) => {
  const ctx = await browser.newContext({ locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }); });
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await page.locator('.nav [data-lang-menu]').selectOption({ label: 'Deutsch' });
  await page.waitForURL('**/de/');
  noProblems(problems);
  await ctx.close();
});
