import { test, expect, noProblems } from '../support/fixtures.mjs';

test.describe('home page behaviour', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/'); });

  test('hero cube scrambles then plays its solution', async ({ page, problems }) => {
    const hero = page.locator('[data-hero]');
    await expect(hero.locator('[data-strip] li').first()).toBeAttached();
    const total = await hero.locator('[data-strip] li').count();
    expect(total).toBeGreaterThan(5);
    await expect(hero.locator('[data-status]')).toHaveText(/\S/);
    await expect(hero).toHaveClass(/is-solving/, { timeout: 15_000 });
    await expect(hero.locator('[data-strip] li.is-now')).toHaveCount(1);
    await expect(hero).toHaveClass(/is-done/, { timeout: 40_000 });
    await expect(hero.locator('[data-strip] li.is-done')).toHaveCount(total);
    noProblems(problems);
  });

  test('every nav link lands on its section and highlights', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the section links are hidden on phones');
    for (const id of ['scan', 'solve', 'learn', 'train', 'puzzles', 'pricing', 'faq']) {
      await page.locator(`.nav__links a[href="#${id}"]`).click();
      await expect(page.locator(`#${id}`)).toBeInViewport({ ratio: 0.05 });
      await expect(page.locator(`.nav__links a[href="#${id}"]`)).toHaveClass(/is-active/);
      await expect(page.locator('.nav__links a.is-active')).toHaveCount(1);
    }
  });

  test('the nav gains its shadow once scrolled', async ({ page }) => {
    await expect(page.locator('[data-nav]')).not.toHaveClass(/is-scrolled/);
    await page.mouse.wheel(0, 600);
    await expect(page.locator('[data-nav]')).toHaveClass(/is-scrolled/);
  });

  test('sections reveal when scrolled to and nothing stays invisible', async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(300);
    for (const y of [800, 1800, 2800, 4000, 5200, 6400, 8000]) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(80); }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('.reveal:not(.is-in)').and(page.locator('.plan, .qa'))).toHaveCount(0, { timeout: 5000 });
  });

  test('learn tabs: click and keyboard switch the panel', async ({ page, problems }) => {
    const tabs = page.locator('[data-tab]');
    await tabs.first().scrollIntoViewIfNeeded();
    for (const key of ['cfop', 'roux', 'zz', 'beginner']) {
      await page.locator(`[data-tab="${key}"]`).click();
      await expect(page.locator(`[data-tab="${key}"]`)).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator(`[data-panel="${key}"]`)).toBeVisible();
      await expect(page.locator('[data-panel]:not([hidden])')).toHaveCount(1);
    }
    await tabs.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-tab="cfop"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-tab="cfop"]')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-tab="zz"]')).toBeFocused();
    noProblems(problems);
  });

  test('every method plays through and the cube ends solved', async ({ page, problems }) => {
    test.setTimeout(180_000);
    await page.locator('[data-learn]').scrollIntoViewIfNeeded();
    for (const key of ['beginner', 'cfop', 'roux', 'zz']) {
      await page.locator(`[data-tab="${key}"]`).click();
      await page.evaluate(() => { document.querySelector('[data-learn] [data-cube]').cube3d.speed = 40; });
      const play = page.locator(`#panel-${key} [data-play]`);
      await play.click();
      await expect(play).toBeDisabled();
      await expect(play).toBeEnabled({ timeout: 120_000 });
      await expect(page.locator(`#panel-${key} .stage-row.is-done`)).toHaveCount(await page.locator(`#panel-${key} .stage-row`).count());
      const solved = await page.evaluate(() => {
        const cube = document.querySelector('[data-learn] [data-cube]').cube3d; const faces = {};
        for (const c of cube.cubies) for (const k of Object.keys(c.tiles)) {
          const cls = c.tiles[k].className; if (!cls) continue;
          const n = k.split(',').map(Number); const w = [0, 1, 2].map((i) => c.rot[i][0] * n[0] + c.rot[i][1] * n[1] + c.rot[i][2] * n[2]).join(',');
          (faces[w] = faces[w] || new Set()).add(cls);
        }
        return Object.keys(faces).length === 6 && Object.values(faces).every((s) => s.size === 1);
      });
      expect(solved, `${key} ends solved`).toBe(true);
    }
    noProblems(problems);
  });

  test('switching tab mid-play stops the old run cleanly', async ({ page, problems }) => {
    await page.locator('[data-learn]').scrollIntoViewIfNeeded();
    await page.locator('#panel-beginner [data-play]').click();
    await page.waitForTimeout(500);
    await page.locator('[data-tab="roux"]').click();
    await expect(page.locator('#panel-beginner [data-play]')).toBeEnabled();
    await expect(page.locator('.stage-row.is-now')).toHaveCount(0);
    await page.waitForTimeout(800);
    await expect(page.locator('.stage-row.is-now')).toHaveCount(0);
    noProblems(problems);
  });

  test('the timer flourish counts while visible', async ({ page }) => {
    const timer = page.locator('[data-timer]');
    await timer.scrollIntoViewIfNeeded();
    const a = await timer.textContent();
    await page.waitForTimeout(400);
    expect(await timer.textContent()).not.toBe(a);
  });

  test('App Store links are well formed and tagged', async ({ page }) => {
    const links = page.locator('a[href*="apps.apple.com"]');
    expect(await links.count()).toBeGreaterThan(0);
    for (const href of await links.evaluateAll((els) => els.map((e) => e.href))) {
      const u = new URL(href);
      expect(u.pathname).toBe('/app/id6845022178');
      expect(u.searchParams.get('pt')).toBe('16016');
      expect(u.searchParams.get('ct')).toMatch(/^twistcraft-site/);
    }
  });

  test('FAQ answers open and close', async ({ page }) => {
    const details = page.locator('#faq details');
    const n = await details.count();
    test.skip(n === 0, 'FAQ is not a details list');
    await details.nth(1).locator('summary').click();
    await expect(details.nth(1)).toHaveAttribute('open', '');
    await details.nth(1).locator('summary').click();
    await expect(details.nth(1)).not.toHaveAttribute('open', '');
  });
});

test('with reduced motion nothing animates and the cube shows the scramble', async ({ browser, problems }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.goto('/');
  const hero = page.locator('[data-hero]');
  await expect(hero.locator('[data-status]')).toHaveText(/\S/);
  const before = await hero.locator('[data-status]').textContent();
  await page.waitForTimeout(2500);
  expect(await hero.locator('[data-status]').textContent()).toBe(before);
  await expect(hero).not.toHaveClass(/is-solving/);
  noProblems(problems);
  await ctx.close();
});

test('with JavaScript off the page is readable and complete', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, locale: 'en-US' });
  const page = await ctx.newPage();
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('#pricing')).toBeAttached();
  await expect(page.locator('.reveal')).toHaveCount(0);
  await ctx.close();
});

test('right-to-left home works with the tabs', async ({ page, problems }) => {
  await page.goto('/ar/');
  await page.locator('[data-learn]').scrollIntoViewIfNeeded();
  await page.locator('[data-tab="beginner"]').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-tab="cfop"]')).toHaveAttribute('aria-selected', 'true');
  noProblems(problems);
});
