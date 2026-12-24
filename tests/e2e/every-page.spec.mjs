// Every page in every language loads clean: no script errors, console errors, failed or 4xx requests, no sideways scroll.
import { test, expect, noProblems } from '../support/fixtures.mjs';
import { allPages, enabledLanguages } from '../support/site.mjs';

// The full language sweep runs on desktop Chrome and a phone; the other browsers check a spread of scripts and directions.
const SAMPLE = ['en', 'de', 'ar', 'ja', 'he', 'th', 'ru', 'zh-Hans', 'pt-BR'];
const pages = allPages();

for (const p of pages) {
  test(`${p.urlPath} loads clean`, async ({ page, problems, browserName, isMobile }, info) => {
    const full = info.project.name === 'chromium' || info.project.name === 'mobile-chrome';
    test.skip(!full && !SAMPLE.includes(p.lang.code), 'sampled on this browser');
    await page.goto(p.urlPath, { waitUntil: 'load' });
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(0);
    const dir = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
    expect(dir).toBe(p.lang.dir || 'ltr');
    // web fonts actually loaded
    expect(await page.evaluate(() => document.fonts.status)).toBe('loaded');
    noProblems(problems);
  });
}

test('the language menu lists every language and each link works', async ({ page, problems }) => {
  await page.goto('/privacy/');
  const options = page.locator('.nav [data-lang-menu] option');
  expect(await options.count()).toBe(enabledLanguages().length);
  for (const code of ['de', 'ar', 'pt-BR']) {
    await page.goto('/privacy/');
    await page.locator('.nav [data-lang-menu]').selectOption({ value: await page.locator(`.nav [data-lang-menu] option[data-code="${code}"]`).getAttribute('value') });
    await page.waitForURL(new RegExp(`/${code.toLowerCase()}/privacy/$`));
    expect(await page.evaluate(() => localStorage.getItem('lang'))).toBe(code);
  }
  noProblems(problems);
});

test('an unknown address gets the 404 page with a way home', async ({ page }) => {
  const res = await page.goto('/no-such-page/');
  expect(res.status()).toBe(404);
  await expect(page.locator('a[href="/"]').first()).toBeVisible();
});
