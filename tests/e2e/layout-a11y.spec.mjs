import AxeBuilder from '@axe-core/playwright';
import { test, expect, noProblems } from '../support/fixtures.mjs';

const WIDTHS = [320, 375, 768, 925, 1024, 1180, 1440, 1920];
for (const path of ['/', '/privacy/', '/support/', '/ar/', '/de/', '/ru/', '/fi/', '/el/']) {
  test(`${path}: no sideways scroll or clipped content from 320 to 1920 px`, async ({ page, problems }) => {
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.goto(path);
      await page.waitForTimeout(150);
      const o = await page.evaluate(() => {
        const de = document.documentElement; const bad = [];
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect();
          if (r.width && (r.right > de.clientWidth + 1 || r.left < -1) && !el.closest('[data-strip], .tour, .tabs, [aria-hidden=true], svg') && getComputedStyle(el).position !== 'fixed') bad.push(el.tagName + '.' + el.className);
        }
        return { over: de.scrollWidth - de.clientWidth, bad: bad.slice(0, 5) };
      });
      expect(o.over, `${path} @${w}`).toBeLessThanOrEqual(0);
      expect(o.bad, `${path} @${w} sticks out`).toEqual([]);
    }
    noProblems(problems);
  });
}

for (const path of ['/', '/privacy/', '/support/', '/ja/', '/ar/support/']) {
  test(`${path}: no accessibility violations`, async ({ page }) => {
    // the hero cube's moving glow changes the colours behind the text from frame to frame
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    // let every scroll-reveal finish its fade, or mid-fade colours read as low contrast
    await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => { e.classList.add('is-in'); e.style.transition = 'none'; }));
    await page.waitForTimeout(300);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });
}

test('tapping targets are comfortably large on phones', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  await page.goto('/');
  const small = await page.evaluate(() => [...document.querySelectorAll('a.btn, button, .tab, .store-badge')].filter((e) => e.offsetParent).map((e) => ({ t: e.className, h: e.getBoundingClientRect().height })).filter((x) => x.h < 36));
  expect(small).toEqual([]);
});

test('focus is always visible on interactive controls', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboard only');
  await page.goto('/support/');
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const ok = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return true; const s = getComputedStyle(e); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' || e.matches('input[type=file], input[type=radio]'); });
    expect(ok, 'a focus indicator').toBe(true);
  }
});
