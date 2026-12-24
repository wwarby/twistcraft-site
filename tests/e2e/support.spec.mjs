import { test, expect, noProblems } from '../support/fixtures.mjs';

const fill = async (page, { email = 'cuber@example.com', message = 'Hello there' } = {}) => {
  await page.locator('#contact-email').fill(email);
  await page.locator('#contact-message').fill(message);
};
const answer = (page, body, status = 200) => page.route('https://twistcraft-api.wwarby.com/contact', (r) =>
  r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) }));

test.describe('support form', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/support/'); });

  test('empty submit marks the required fields and focuses the first', async ({ page, problems }) => {
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-error')).toBeVisible();
    await expect(page.locator('#contact-email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#contact-message')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#contact-email')).toBeFocused();
    await page.locator('#contact-email').fill('a@b.co');
    await expect(page.locator('#contact-email')).not.toHaveAttribute('aria-invalid');
    noProblems(problems);
  });

  test('a malformed email is refused', async ({ page }) => {
    await fill(page, { email: 'not-an-email' });
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-error')).toBeVisible();
    await expect(page.locator('#contact-email')).toHaveAttribute('aria-invalid', 'true');
  });

  test('whitespace-only message counts as empty', async ({ page }) => {
    await fill(page, { message: '   ' });
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-message')).toHaveAttribute('aria-invalid', 'true');
  });

  test('a good message is sent with its fields and token, then confirmed', async ({ page, problems }) => {
    let posted;
    await page.route('https://twistcraft-api.wwarby.com/contact', async (r) => {
      posted = r.request().postData();
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' });
    });
    await page.locator('input[name=kind][value=bug]').check();
    await page.locator('#contact-name').fill('Ada');
    await fill(page);
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-sent')).toBeVisible();
    await expect(page.locator('#contact-sent')).toBeFocused();
    await expect(page.locator('#contact-form')).toBeHidden();
    expect(posted).toContain('name="kind"\r\n\r\nbug');
    expect(posted).toContain('cuber@example.com');
    expect(posted).toContain('test-token-1');
    expect(posted).toContain('name="page"');
    await page.locator('#contact-again').click();
    await expect(page.locator('#contact-form')).toBeVisible();
    await expect(page.locator('#contact-message')).toBeFocused();
    await expect(page.locator('#contact-message')).toHaveValue('');
    noProblems(problems);
  });

  for (const [error, status] of [['captcha', 400], ['rate', 429], ['too_big', 413], ['invalid', 400], ['mystery', 500]]) {
    test(`server error "${error}" shows a message and keeps the text`, async ({ page }) => {
      await answer(page, { ok: false, error }, status);
      await fill(page);
      await page.locator('#contact-send').click();
      await expect(page.locator('#contact-error')).toBeVisible();
      await expect(page.locator('#contact-message')).toHaveValue('Hello there');
      await expect(page.locator('#contact-send')).toBeEnabled();
    });
  }

  test('a non-JSON reply is handled', async ({ page }) => {
    await page.route('https://twistcraft-api.wwarby.com/contact', (r) => r.fulfill({ status: 502, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html>bad gateway</html>' }));
    await fill(page);
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-error')).toBeVisible();
  });

  test('being offline shows the offline message and the button recovers', async ({ page }) => {
    await page.route('https://twistcraft-api.wwarby.com/contact', (r) => r.abort('internetdisconnected'));
    await fill(page);
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-error')).toHaveText(/\S/);
    await expect(page.locator('#contact-send')).toBeEnabled();
    await expect(page.locator('#contact-sent')).toBeHidden();
  });

  test('a failed captcha is reported', async ({ page }) => {
    await page.evaluate(() => { window.__turnstileFail = true; });
    await fill(page);
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-error')).toBeVisible();
    await expect(page.locator('#contact-send')).toBeEnabled();
  });

  test('the send button is disabled while sending so it cannot double-post', async ({ page }) => {
    let calls = 0;
    await page.route('https://twistcraft-api.wwarby.com/contact', async (r) => {
      calls++;
      await new Promise((res) => setTimeout(res, 600));
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' });
    });
    await fill(page);
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-send')).toBeDisabled();
    await page.locator('#contact-form').evaluate((f) => f.requestSubmit());
    await expect(page.locator('#contact-sent')).toBeVisible();
    expect(calls).toBe(1);
  });

  test('attachments: add, list, remove, and refuse bad types and too many or too big', async ({ page }) => {
    const input = page.locator('#contact-files');
    const file = (name, size = 100) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.alloc(size, 1) });
    await input.setInputFiles([file('a.png'), file('b.pdf')]);
    await expect(page.locator('#contact-file-list li')).toHaveCount(2);
    await page.locator('#contact-file-list li').first().locator('.files__remove').click();
    await expect(page.locator('#contact-file-list li')).toHaveCount(1);
    await input.setInputFiles([file('malware.exe')]);
    await expect(page.locator('#contact-error')).toBeVisible();
    await expect(page.locator('#contact-file-list li')).toHaveCount(1);
    await input.setInputFiles([file('b.pdf')]); // duplicate is ignored
    await expect(page.locator('#contact-file-list li')).toHaveCount(1);
    await input.setInputFiles([1, 2, 3, 4, 5].map((i) => file(`n${i}.txt`)));
    await expect(page.locator('#contact-error')).toBeVisible(); // 6 in all
    await input.setInputFiles([file('huge.zip', 11 * 1024 * 1024)]);
    await expect(page.locator('#contact-error')).toBeVisible();
    await expect(page.locator('#contact-file-list li')).toHaveCount(1);
  });

  test('attachments are sent with the message', async ({ page }) => {
    let body = '';
    await page.route('https://twistcraft-api.wwarby.com/contact', async (r) => { body = r.request().postDataBuffer().toString('latin1'); await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }); });
    await page.locator('#contact-files').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from('PNGDATA') });
    await fill(page);
    await page.locator('#contact-send').click();
    await expect(page.locator('#contact-sent')).toBeVisible();
    expect(body).toContain('filename="shot.png"');
  });

  test('the honeypot is invisible and out of the tab order', async ({ page }) => {
    const box = await page.locator('.honeypot').boundingBox();
    expect(box.width).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThanOrEqual(1);
    await expect(page.locator('#contact-website')).toHaveAttribute('tabindex', '-1');
  });

  test('the whole form can be used with the keyboard', async ({ page }) => {
    await page.locator('#contact-form input[name=kind]').first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('input[name=kind][value=bug]')).toBeChecked();
  });
});

test('the form works in a right-to-left language', async ({ page, problems }) => {
  await page.goto('/ar/support/');
  await fill(page);
  await page.locator('#contact-send').click();
  await expect(page.locator('#contact-sent')).toBeVisible();
  noProblems(problems);
});

test('turnstile failing to load shows the captcha message, not a crash', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (r) => r.abort());
  await page.goto('/support/');
  await fill(page);
  await page.locator('#contact-send').click();
  await expect(page.locator('#contact-error')).toBeVisible();
  await expect(page.locator('#contact-send')).toBeEnabled();
});
